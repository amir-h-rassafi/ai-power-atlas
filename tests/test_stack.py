"""Run: python3 -m unittest discover tests"""
import copy
import json
import sys
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "scripts"))

import build_stack as b  # noqa: E402
import forecasts as fc  # noqa: E402
import market as mk  # noqa: E402
import stack_sources as src  # noqa: E402


class Maths(unittest.TestCase):
    def test_doubling_every_year(self):
        pts = [["2024-01-01", 1.0], ["2026-01-01", 4.0]]
        self.assertAlmostEqual(b.annual_multiple(pts, "2024-01-01"), 2.0, places=2)
        self.assertEqual(b.doubling_months(2.0), 12.0)

    def test_value_at_is_none_outside_range(self):
        pts = [["2024-01-01", 1.0], ["2025-01-01", 2.0]]
        self.assertIsNone(b.value_at(pts, "2023-01-01"))
        self.assertIsNone(b.value_at(pts, "2026-01-01"))

    def test_record_keeps_only_new_bests(self):
        pts = [["2024-01-01", 3], ["2024-02-01", 2], ["2024-03-01", 5], ["2024-03-01", 7]]
        self.assertEqual(b.record(pts), [["2024-01-01", 3], ["2024-03-01", 7]])
        self.assertEqual(b.record(pts, better=min), [["2024-01-01", 3], ["2024-02-01", 2]])

    def test_campus_power_splits_running_from_announced(self):
        tl = [{"dc": "A", "date": "2025-01-10", "mw": "1000"}, {"dc": "A", "date": "2027-01-01", "mw": "3000"},
              {"dc": "B", "date": "2025-02-01", "mw": "500"}]
        actual, planned, now = b.campus_power(tl, "2026-06-15")
        self.assertEqual(now, {"A": 1000.0, "B": 500.0})
        self.assertEqual(actual[-1], ["2026-06-15", 1.5])
        self.assertEqual(planned[-1], ["2027-01-01", 3.5])

    def test_fleet_stops_at_last_quarter_all_makers_reported(self):
        row = lambda q, m, inc="": {"end": q, "maker": m, "chip": "X", "units": "10", "h100e": "20", "incomplete": inc}  # noqa: E731
        chips = {"chips": [{"name": "X", "memory": "100"}],
                 "cumulative": [row("2026-03-31", "N"), row("2026-03-31", "G"), row("2026-06-30", "N"), row("2026-06-30", "G", "True")]}
        f = b.fleet(chips)
        self.assertEqual(f["end"], "2026-03-31")
        self.assertEqual(f["total"], [["2026-03-31", 40.0]])

    def test_renamed_upstream_column_raises(self):
        with self.assertRaises(ValueError):
            src.pick([{"Renamed": "1"}], x="Original")


class Fallback(unittest.TestCase):
    def test_failed_source_serves_last_good_copy(self):
        def broken(_):
            raise OSError("down")
        original = src.FETCHERS.copy()
        try:
            src.FETCHERS.clear()
            src.FETCHERS["bls_ppi"] = broken
            with tempfile.TemporaryDirectory() as tmp:
                with self.assertRaises(RuntimeError):
                    src.load_all(Path(tmp))
                (Path(tmp) / "bls_ppi.json").write_text(json.dumps({"fetchedAt": "2026-01-01T00:00:00+00:00", "data": [1]}))
                data, status = src.load_all(Path(tmp))
            self.assertEqual(data["bls_ppi"], [1])
            self.assertEqual(status["bls_ppi"]["status"], "cached")
            self.assertEqual(status["bls_ppi"]["fetchedAt"], "2026-01-01T00:00:00+00:00")
        finally:
            src.FETCHERS.clear()
            src.FETCHERS.update(original)


class Designers(unittest.TestCase):
    def test_uncounted_designers_are_cited_and_not_counted_twice(self):
        bundle = json.loads((ROOT / "public/data/stack.json").read_text())
        counted = {m for q in bundle["market"]["flows"]["history"] for m in q["makers"]}
        for r in bundle["designers"]["rows"]:
            self.assertIn(r["stage"], ("running", "planned", "design"))
            self.assertTrue(r["url"].startswith("https://") and r["asOf"], r["who"])
            self.assertNotIn(r["who"], counted, "Epoch now covers this designer: remove it from curated.json")


class Sources(unittest.TestCase):
    def test_developer_tools_count_both_languages(self):
        js = {p: [["d", 10]] * 6 for a, _ in src.TOOLS.values() for p in a}
        py = {p: [["d", 5]] * 6 for _, b in src.TOOLS.values() for p in b}
        got = {r["name"]: r for r in mk.developers(js, py)["models"]}
        self.assertEqual((got["OpenAI"]["js"], got["OpenAI"]["py"]), (10, 5))
        self.assertEqual((got["Google"]["js"], got["Google"]["py"]), (20, 10))

    def test_missing_download_days_are_refused(self):
        with self.assertRaises(ValueError):
            src.blocks({"2026-12-01": 5}, src.date(2026, 12, 1), 1)

    def test_every_source_is_explained(self):
        self.assertEqual(set(src.SOURCES), set(src.FETCHERS))
        self.assertEqual(set(src.SOURCES) - set(src.ABOUT), set())


class PublishedBundle(unittest.TestCase):
    def setUp(self):
        self.bundle = json.loads((ROOT / "public/data/stack.json").read_text(encoding="utf-8"))
        self.day = self.bundle["generatedAt"][:10]

    def test_current_bundle_is_valid(self):
        self.assertEqual(b.validate(self.bundle, None, self.day), [])

    def test_implausible_jump_is_refused(self):
        moved = copy.deepcopy(self.bundle)
        next(x for x in moved["layers"] if x["id"] == "compute")["value"] *= 3
        self.assertTrue(any("headline moved" in p for p in b.validate(moved, self.bundle, self.day)))

    def test_future_observation_is_refused(self):
        bad = copy.deepcopy(self.bundle)
        bad["layers"][0]["charts"][0]["series"][0]["points"].append(["2099-01-01", 1.0])
        self.assertTrue(any("future" in p for p in b.validate(bad, None, self.day)))


class Kit(unittest.TestCase):
    def test_colours_are_defined_only_in_the_kit(self):
        import re
        allowed = {"#fff", "#000"}  # text on filled bars
        for f in [ROOT / "src/style.css", ROOT / "src/stack/style.css", ROOT / "src/kit-page.css", *(ROOT / "src").glob("*.ts"), *(ROOT / "src/stack").glob("*.ts")]:
            found = set(re.findall(r"(?<![\w&])#(?:[0-9a-f]{6}|[0-9a-f]{3})\b(?![\w-])", f.read_text())) - allowed
            self.assertFalse(found, f"{f.name} defines its own colours: {found}")

    def test_every_token_used_exists(self):
        import re
        kit = set(re.findall(r"(--[\w-]+):", (ROOT / "src/kit.css").read_text()))
        for f in (ROOT / "src/style.css", ROOT / "src/stack/style.css", ROOT / "src/kit-page.css"):
            css = f.read_text()
            missing = set(re.findall(r"var\((--[\w-]+)", css)) - kit - set(re.findall(r"(--[\w-]+):", css))
            self.assertFalse(missing, f"{f} uses unknown tokens: {missing}")


class Market(unittest.TestCase):
    def test_split_counts_unlisted_places_as_rest(self):
        self.assertEqual(mk.split([("United States", 20), ("China", 30)], 100), {"us": 20.0, "china": 30.0, "rest": 50.0})

    def test_flows_skip_incomplete_quarter_and_merge_smuggled(self):
        row = lambda owner, end, v, notes="": {"maker": "Nvidia", "owner": owner, "end": end, "h100e": v, "notes": notes}  # noqa: E731
        f = mk.flows([row("China", "2025-12-31", "10"), row("China (smuggled)", "2025-12-31", "5"), row("Google", "2025-12-31", "85"),
                      row("Google", "2026-03-31", "99", "Incomplete: early")])
        self.assertEqual((f["asOf"], f["total"]), ("2025-12-31", 100))
        self.assertIn(["Nvidia", "China", 15], f["links"])

    def test_squeeze_waits_for_nvidia(self):
        row = lambda d, end, v: {"designer": d, "end": end, "hbm": v, "packaging": v, "logic": v}  # noqa: E731
        s = mk.squeeze([row("NVIDIA", "2025-12-31", "60"), row("AMD", "2025-12-31", "10"), row("Other", "2025-12-31", "30"), row("AMD", "2026-03-31", "")])
        self.assertEqual((s["asOf"], s["series"][0]["points"]), ("2025-12-31", [["2025-12-31", 70.0]]))

    def test_story_matches_the_charts_it_links_to(self):
        d = json.loads((ROOT / "public/data/stack.json").read_text())
        s, rows = d["story"], {r["name"]: r for r in d["market"]["powers"]["rows"]}
        self.assertEqual(s["race"]["chips"]["us"], rows["AI chips received"]["us"])
        self.assertEqual(s["race"]["power"]["china"], rows["Electricity"]["china"])
        self.assertAlmostEqual(s["wall"]["series"][1]["points"][-1][1], s["wall"]["limit"], places=1)
        self.assertFalse(any(".." in f["body"] or not f["body"] for f in s.values()))

    def test_ordinals(self):
        self.assertEqual([mk.ordinal(n) for n in (1, 2, 3, 11, 21, 67, 112)], ["1st", "2nd", "3rd", "11th", "21st", "67th", "112th"])

    def test_electricity_agrees_across_charts(self):
        bundle = json.loads((ROOT / "public/data/stack.json").read_text())
        bar = next(r for r in bundle["market"]["powers"]["rows"] if r["name"] == "Electricity")
        shares = dict(next(c for c in bundle["control"] if c["id"] == "power")["shares"])
        self.assertAlmostEqual(bar["china"], shares["China"], places=1)

    def test_shares_never_pass_100_and_name_the_rest(self):
        bundle = json.loads((ROOT / "public/data/stack.json").read_text())
        for r in bundle["market"]["powers"]["rows"]:
            self.assertAlmostEqual(r["us"] + r["china"] + r["rest"], 100, delta=0.2, msg=r["name"])
            self.assertLessEqual(sum(v for _, v in r["others"]), r["rest"] + 0.2, r["name"])
        for c in bundle["control"]:
            self.assertLessEqual(sum(v for _, v in c["shares"]), 100.2, c["id"])

    def test_electricity_uses_each_countrys_latest_year(self):
        row = lambda code, year, v: {"code": code, "entity": code, "year": year, "value": v}  # noqa: E731
        got = mk.latest_power([row("ARE", "2023", "1"), row("ARE", "2024", "2"), row("OLD", "2022", "9"), row("USA", "2025", "3")])
        self.assertEqual({k: r["year"] for k, r in got.items()}, {"ARE": "2024", "USA": "2025"})
        twh = json.loads((ROOT / "public/data/stack.json").read_text())["electricity"]["twh"]
        for iso in ("ARE", "SAU", "IDN", "ISL", "BHR"):
            self.assertIn(iso, twh)

    def test_energy_headline_value_and_growth_are_one_series(self):
        bundle = json.loads((ROOT / "public/data/stack.json").read_text())
        energy = next(x for x in bundle["layers"] if x["id"] == "energy")
        self.assertEqual((energy["unit"], energy["growth"]), ("TWh", next(d for d in bundle["divergence"] if d["id"] == "grid")["growth"]))

    def test_moving_the_clock_never_creates_capacity(self):
        rows = json.loads((ROOT / "data/stack/cache/epoch_dc.json").read_text())["data"]["timeline"]
        day = json.loads((ROOT / "public/data/stack.json").read_text())["generatedAt"][:10]
        ledger = fc.remember(rows, day, fc.load())

        def running(when):
            return sum(b.campus_power(rows, when, fc.settle(rows, when, ledger)[0])[2].values())
        for days in (3, 30, 365, 1500):
            later = (src.date.fromisoformat(day) + src.timedelta(days=days)).isoformat()
            self.assertAlmostEqual(running(later), running(day), places=3, msg=later)

    def test_a_due_step_counts_once_the_source_changes_it(self):
        row = lambda d, it, mark: {"dc": "A", "date": d, "it": it, "mark": mark}  # noqa: E731
        plan = [row("2026-01-01", "10", "x"), row("2026-06-01", "50", "planned")]
        ledger = fc.remember(plan, "2026-05-01", {})
        ran, due = fc.settle(plan, "2026-07-01", ledger)
        self.assertEqual(([r["it"] for r in ran], [r["it"] for r in due]), (["10"], ["50"]))
        ledger = fc.remember(plan, "2026-07-01", ledger)
        self.assertEqual(len(fc.settle([plan[0], row("2026-06-01", "50", "seen")], "2026-07-01", ledger)[1]), 0)
        self.assertEqual(len(fc.settle([*plan, row("2026-06-20", "55", "seen")], "2026-07-01", ledger)[1]), 0)

    def test_no_campus_status_comes_from_the_future(self):
        atlas = json.loads((ROOT / "public/data/atlas.json").read_text())["as_of_ts"][:10]
        for f in json.loads((ROOT / "public/data/assets.geojson").read_text())["features"]:
            p = f["properties"]
            if p["id"].startswith("dc-"):
                self.assertLessEqual(p["statusDate"], atlas, p["name"])
                self.assertIn(p["stage"], ("Running", "Running, estimated", "Not running yet"))
                self.assertNotIn("cooling", p, "Epoch gives no cooling field: do not fill it in")
                self.assertEqual(p["stage"].startswith("Running"), float(p["powerMw"] or 0) > 0, p["name"])


if __name__ == "__main__":
    unittest.main()
