"""Bad data that once would have been published, and the rules that keep scheduled runs repeatable."""
import copy
import json
import sys
import tempfile
import unittest
from pathlib import Path
from unittest import mock

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "scripts"))

import build_stack as b  # noqa: E402
import forecasts as fc  # noqa: E402
import market as mk  # noqa: E402
import net  # noqa: E402
import run_pipeline as p  # noqa: E402
import scrape_epoch as e  # noqa: E402
import stack_sources as src  # noqa: E402

read = lambda path: json.loads((ROOT / path).read_text(encoding="utf-8"))  # noqa: E731
DAY = read("public/data/stack.json")["generatedAt"][:10]  # the caches are committed with this bundle, so the tests move on with the data


def make(change=lambda data: None):
    data = {f.stem: json.loads(f.read_text(encoding="utf-8"))["data"] for f in (ROOT / "data/stack/cache").glob("*.json")}
    change(data)
    status = {k: {"name": k, "url": "", "fetchedAt": DAY, "status": "live", "error": None} for k in data}
    return b.build(data, status, read("data/stack/curated.json"), None, DAY, read("public/data/atlas.json")["countries"], fc.load())


class Plausible(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.good = make()

    def refused(self, change):
        return b.moved(make(change), self.good)

    def test_same_data_gives_the_same_bundle(self):
        again = make()
        self.assertEqual({**again, "generatedAt": ""}, {**self.good, "generatedAt": ""})
        self.assertEqual(b.moved(again, self.good), [])

    def test_lost_digit_in_revenue(self):
        def change(d):
            last = max((r for r in d["epoch_companies"] if r["company"] == "Anthropic" and r["scope"] == "Full company"), key=lambda r: r["date"])
            last["revenue"] = str(float(last["revenue"]) / 10)
        self.assertTrue(self.refused(change))

    def test_half_the_campuses_missing(self):
        def change(d):
            names = sorted({r["dc"] for r in d["epoch_dc"]["timeline"]})[::2]
            d["epoch_dc"]["timeline"] = [r for r in d["epoch_dc"]["timeline"] if r["dc"] in names]
        self.assertTrue(self.refused(change))

    def test_one_country_multiplied(self):
        def change(d):
            row = next(r for r in d["epoch_imports"] if r["country"] == "China")
            row["h100e"] = str(float(row["h100e"]) * 5)
        self.assertTrue(self.refused(change))

    def test_installs_multiplied(self):
        def change(d):
            for blocks in d["npm"].values():
                blocks[-1][1] *= 10
        self.assertTrue(self.refused(change))

    def test_a_normal_new_quarter_or_record_is_published(self):
        for layer, growth in (("compute", 1.25), ("models", 1.45)):  # the largest real steps seen in 2026
            new = copy.deepcopy(self.good)
            next(x for x in new["layers"] if x["id"] == layer)["value"] *= growth
            self.assertEqual(b.moved(new, self.good), [])

    def test_an_old_source_warns_but_does_not_stop_the_site(self):
        old = copy.deepcopy(self.good)
        old["sources"][0]["fetchedAt"] = "2026-01-01"
        self.assertEqual(len(b.concerns(old, self.good, DAY)), 1)
        self.assertEqual(b.validate(old, self.good, DAY), [])


class Claims(unittest.TestCase):
    """Sentences that once said more than the data."""
    @classmethod
    def setUpClass(cls):
        cls.bundle = make()

    def test_estimated_power_is_counted_and_said(self):
        rows = [{"dc": "A", "date": "2026-01-01", "est": True}, {"dc": "A", "date": "2026-02-01", "est": None}, {"dc": "B", "date": "2026-01-01", "est": False}]
        self.assertEqual(b.estimated_share(rows, {"A": 30.0, "B": 70.0}), 30.0)
        self.assertIsNone(b.estimated_share([{"dc": "A", "date": "2026-01-01"}], {"A": 1.0}))
        layer = next(x for x in self.bundle["layers"] if x["id"] == "campuses")
        self.assertIn("estimated", layer["label"])

    def test_unnamed_owners_are_not_one_company(self):
        chart = next(c for x in self.bundle["layers"] for c in x["charts"] if c["id"] == "byowner")
        self.assertNotIn("Undisclosed", [r["name"] for r in chart["bars"]])
        self.assertIn("no named owner", chart["note"])

    def test_doubt_about_an_owner_is_kept(self):
        self.assertEqual([e.certainty(x) for x in ("Google #speculative", "Meta #confident", "QTS", "Oracle #likely, X #speculative")], ["speculative", None, None, "likely"])
        self.assertEqual(e._named("Google DeepMind #confident, Meta #speculative"), "Google DeepMind, Meta (speculative)")

    def test_one_release_and_joint_models_count_once(self):
        row = lambda name, org, day, score, land="United States of America": {"name": name, "org": org, "date": day, "eci": score, "country": land}  # noqa: E731
        got = mk.releases([row("Big", "A", "d1", "9"), row("Small", "A", "d1", "8"), row("Joint", "B,C", "d1", "7", "United States of America,France")], 5)
        self.assertEqual([r["name"] for r in got], ["Big", "Joint"])
        self.assertEqual(mk.split(mk.shared(got, "country")), {"us": 75.0, "china": 0.0, "rest": 25.0})

    def test_small_startup_fields_never_make_the_headline(self):
        gap = self.bundle["story"]["gap"]
        for r in gap["rows"]:
            self.assertEqual(r["few"], r["from"] < mk.MIN_STARTUPS)
            if r["few"]:
                self.assertNotRegex(gap["headline"], rf"(?i)\b{r['name']}\b")

    def test_every_source_says_how_far_its_figures_reach(self):
        for s in self.bundle["sources"]:
            self.assertTrue(s["dataTo"], s["id"])
            self.assertLessEqual(s["dataTo"][:4], DAY[:4])

    def test_the_wall_gives_a_range(self):
        wall = self.bundle["story"]["wall"]
        self.assertTrue(1 <= len(wall["range"]) <= 2 and wall["years"] in wall["range"])


class Tables(unittest.TestCase):
    def load(self, rows, force=False):
        with tempfile.TemporaryDirectory() as tmp, mock.patch.dict(src.FETCHERS, {"bls_ppi": lambda _: list(range(rows))}, clear=True):
            path = Path(tmp) / "bls_ppi.json"
            path.write_text(json.dumps({"fetchedAt": "2026-01-01T00:00:00+00:00", "data": list(range(100))}))
            data, status = src.load_all(Path(tmp), force=force)
            return len(data["bls_ppi"]), status["bls_ppi"]["status"], len(json.loads(path.read_text())["data"])

    def test_a_cut_table_never_reaches_the_cache(self):
        self.assertEqual(self.load(70), (100, "cached", 100))
        self.assertEqual(self.load(95), (95, "live", 95))
        self.assertEqual(self.load(70, force=True), (70, "live", 70))


class Baselines(unittest.TestCase):
    def test_a_failed_week_is_repaired_by_the_daily_job(self):
        def down(_):
            raise OSError("503")
        with tempfile.TemporaryDirectory() as tmp:
            cache = Path(tmp) / "a.json"
            self.assertTrue(p.wanted("daily", cache))
            p.refresh("X", cache, lambda _: {"n": 1}, lambda new, old: None, [])
            fetched = json.loads(cache.read_text())["fetchedAt"]
            self.assertFalse(p.wanted("daily", cache))
            self.assertEqual(b.microsoft_status(cache, "")["status"], "live")
            p.refresh("X", cache, down, lambda new, old: None, [])
            self.assertTrue(p.wanted("daily", cache))
            state = b.microsoft_status(cache, "")
            self.assertEqual((state["status"], state["fetchedAt"]), ("cached", fetched))
            p.refresh("X", cache, lambda _: {"n": 2}, lambda new, old: None, [])
            self.assertFalse(p.wanted("daily", cache))

    def test_short_outages_are_retried_and_client_errors_are_not(self):
        ok = mock.MagicMock()
        ok.__enter__.return_value.read.return_value = b"x"
        error = lambda code: net.urllib.error.HTTPError("u", code, "", {}, None)  # noqa: E731
        with mock.patch.object(net.time, "sleep"), mock.patch.object(net.urllib.request, "urlopen", side_effect=[error(503), OSError(), ok]) as calls:
            self.assertEqual((net.get("https://x"), calls.call_count), (b"x", 3))
        with mock.patch.object(net.urllib.request, "urlopen", side_effect=error(404)) as calls:
            with self.assertRaises(net.urllib.error.HTTPError):
                net.get("https://x")
            self.assertEqual(calls.call_count, 1)


class Places(unittest.TestCase):
    def place(self, name, address, country="United States"):
        got = e.geocode_campus(name, country, address, {})
        return got["city"], got["precision"]

    def test_street_names_and_namesakes_do_not_move_a_campus(self):
        self.assertEqual(self.place("Microsoft-Nebius New Jersey", "3963 S Lincoln Ave, Vineland, New Jersey"), ("Vineland, NJ", "city"))
        self.assertEqual(self.place("Other Lancaster", "1 Main St, Lancaster, PA 17601"), ("Lancaster, PA", "city"))
        self.assertEqual(self.place("Google Lancaster", "105 Whiley Rd, Lancaster, OH 43130"), ("Lancaster, OH", "city"))

    def test_an_unknown_town_falls_back_to_its_state(self):
        self.assertEqual(self.place("New", "1 Main St, Lancaster, SC 29720"), ("South Carolina, US", "state"))
        self.assertEqual(self.place("New", "Somewhere, West Virginia"), ("West Virginia, US", "state"))

    def test_places_repeat_exactly_whatever_the_cache_holds(self):
        for c in read("data/cache/epoch_datacenters.json")["campuses"]:
            first = e.geocode_campus(c["name"], c["country"], c["address"], {})
            self.assertEqual(first, e.geocode_campus(c["name"], c["country"], c["address"], {c["name"]: {"city": "old"}}))


if __name__ == "__main__":
    unittest.main()
