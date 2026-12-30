"""Run: python3 -m unittest discover tests"""
import json
import sys
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "scripts"))

import run_pipeline as p  # noqa: E402


def table(n, quarter="q2_2026"):
    return {"quarters": [{"key": quarter}], "records": [{"iso3": f"C{i:02}", quarter: 10.0} for i in range(n)]}


class Refresh(unittest.TestCase):
    def setUp(self):
        self.dir = tempfile.TemporaryDirectory()
        self.addCleanup(self.dir.cleanup)
        self.cache = Path(self.dir.name) / "a.json"

    def run_with(self, fetch):
        warnings = []
        return p.refresh("X", self.cache, fetch, p.adoption_problem, warnings), warnings

    def test_good_data_replaces_the_cache(self):
        self.cache.write_text(json.dumps(table(140)))
        got, warnings = self.run_with(lambda _: table(147))
        self.assertEqual((len(got["records"]), warnings), (147, []))
        self.assertEqual(len(json.loads(self.cache.read_text())["records"]), 147)

    def test_outage_and_empty_table_fall_back(self):
        self.cache.write_text(json.dumps(table(147)))

        def down(_):
            raise OSError("down")

        for fetch in (down, lambda _: table(0), lambda _: table(120), lambda _: {}):
            got, warnings = self.run_with(fetch)
            self.assertEqual((len(got["records"]), len(warnings)), (147, 1))
        self.assertEqual(len(json.loads(self.cache.read_text())["records"]), 147)

    def test_no_copy_to_fall_back_on_stops_the_run(self):
        with self.assertRaises(RuntimeError):
            self.run_with(lambda _: table(3))

    def test_campus_list_that_shrinks_is_refused(self):
        old = {"count": 101, "totalPowerMw": 16000}
        self.assertIsNone(p.epoch_problem({"count": 104, "totalPowerMw": 17000}, old))
        self.assertIsNotNone(p.epoch_problem({"count": 40, "totalPowerMw": 17000}, old))
        self.assertIsNotNone(p.epoch_problem({"count": 101, "totalPowerMw": 0}, old))

    def test_news_is_kept_when_feeds_fail(self):
        self.cache.write_text(json.dumps({"events": [{"id": i} for i in range(80)]}))
        warnings = []
        self.assertEqual(p.keep_events({"count": 0, "events": []}, self.cache, warnings)["count"], 80)
        self.assertEqual(len(warnings), 1)
        self.assertEqual(p.keep_events({"count": 60, "events": []}, self.cache, [])["count"], 60)


class News(unittest.TestCase):
    def test_dates_come_from_the_feed_and_never_from_the_clock(self):
        import scrape_events as ev
        self.assertEqual(ev._parse_ts("Wed, 23 Dec 2026 10:00:00 GMT"), "2026-12-23T10:00:00+00:00")
        self.assertIsNone(ev._parse_ts(""))

    def test_short_place_names_must_stand_alone(self):
        import scrape_events as ev
        self.assertFalse(ev._says("fukushima restart", ["uk"]))
        self.assertTrue(ev._says("a 10-year plan for uk ai", ["uk"]))

    def place(self, title, excerpt="", **feed):
        import scrape_events as ev
        got = ev._classify(title, excerpt, {"default_driver": "COMPUTE_INFRA", **feed})
        return got and [p[0] for p in got[2]]

    def test_general_publications_need_a_topic(self):
        self.assertIsNone(self.place("Football in Brazil", general=True))
        self.assertIsNone(self.place("Sponsored: AI in Brazil"))
        self.assertIsNone(self.place("A tool for pelicans", "Written with Claude", general=True, personal=True))
        self.assertEqual(self.place("Brazil opens an AI data center", general=True), ["BRA"])

    def test_a_story_without_a_place_is_global_unless_the_feed_has_a_home(self):
        self.assertEqual(self.place("New AI chip", general=True), [""])
        self.assertEqual(self.place("New model", default_iso3="GBR", default_city="London", lat=1.0, lon=1.0), ["GBR"])

    def test_the_title_decides_the_place_and_others_are_kept(self):
        self.assertEqual(self.place("Russia wants to protect its data centers", "Ukraine sent drones"), ["RUS", "UKR"])
        self.assertEqual(self.place("Megaspeed charged in Singapore", "Chips for China"), ["SGP", "CHN"])
        self.assertEqual(self.place("Data center in Ellisville, Mississippi"), ["USA"])
        self.assertEqual(self.place("Tell us about AI"), [""])
        self.assertEqual(self.place("A US rule on AI"), ["USA"])

    def test_first_sight_is_kept_even_after_a_story_was_away(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            (root / "data/history").mkdir(parents=True)
            (root / "public/data").mkdir(parents=True)
            (root / "data/history/2026-01-01.json").write_text(json.dumps({"events": [{"id": "a", "as_of_ts": "2026-01-01T06"}]}))
            (root / "public/data/atlas.json").write_text(json.dumps({"events": [{"id": "b", "as_of_ts": "2026-01-02T06"}]}))
            events = [{"id": i, "as_of_ts": "2026-01-03T06"} for i in "abc"]
            p.first_seen(events, root, "2026-01-03T06")
            self.assertEqual([e["as_of_ts"][:10] for e in events], ["2026-01-01", "2026-01-02", "2026-01-03"])
            self.assertEqual({e["last_seen_ts"] for e in events}, {"2026-01-03T06"})


class Surveys(unittest.TestCase):
    CSV = "Economy,H1 2025 AI Diffusion,H2 2025 AI Diffusion,Q1 2026 AI Diffusion,Q2 2026 AI Diffusion{0}\nFrance,40%,42%,45%,49%{1}\n"

    def test_a_new_quarter_needs_no_code_change(self):
        import scrape_adoption as ad
        keys, rows = ad.parse(self.CSV.format("", ""))
        self.assertEqual((keys[-1], rows[0]["delta_yoy"]), ("q2_2026", 9.0))
        keys, rows = ad.parse(self.CSV.format(",Q3 2026 AI Diffusion", ",52%"))
        self.assertEqual((keys[-1], rows[0]["q3_2026"], rows[0]["delta_yoy"]), ("q3_2026", 52.0, 12.0))
        with self.assertRaises(ValueError):
            ad.parse("Economy,Something\nFrance,1")

    def test_the_newest_file_wins(self):
        import scrape_adoption as ad
        self.assertEqual(ad.newest_file(["US", "AI_Diffusion_Q12026.csv", "AI_Diffusion_Q22026_Update.csv", "AI_Diffusion_Q22026.csv"]), "AI_Diffusion_Q22026_Update.csv")
        self.assertEqual(ad.newest_file(["AI_Diffusion_Q12027.csv", "AI_Diffusion_Q42026_Update.csv"]), "AI_Diffusion_Q12027.csv")
        self.assertIsNone(ad.newest_file(["US"]))

    def test_an_older_survey_never_replaces_a_newer_one(self):
        self.assertIsNotNone(p.adoption_problem(table(147), table(147, "q3_2026")))
        self.assertIsNone(p.adoption_problem(table(147, "q3_2026"), table(147)))


class Published(unittest.TestCase):
    """The files the site reads."""

    def test_site_files_are_complete(self):
        data = ROOT / "public" / "data"
        atlas = json.loads((data / "atlas.json").read_text(encoding="utf-8"))
        self.assertGreaterEqual(atlas["stats"]["adoptionEconomies"], 100)
        self.assertGreaterEqual(len(atlas["events"]), p.MIN_EVENTS)
        self.assertEqual({c["bottleneck"] for c in atlas["countries"]} & {"Developing"}, set())
        for e in atlas["events"]:
            self.assertEqual(bool(e["countryIso"]), e["lat"] is not None, e["title"])
        self.assertGreaterEqual(len(json.loads((data / "countries.geojson").read_text(encoding="utf-8"))["features"]), 170)
        self.assertGreaterEqual(len(json.loads((data / "assets.geojson").read_text(encoding="utf-8"))["features"]), 60)

    def test_places_chosen_by_hand_carry_no_unsourced_figures(self):
        for f in json.loads((ROOT / "public/data/assets.geojson").read_text(encoding="utf-8"))["features"]:
            if not f["properties"]["id"].startswith("dc-"):
                self.assertEqual({"powerMw", "capexUsdB", "powerSource", "cooling"} & set(f["properties"]), set(), f["properties"]["name"])

    def test_survey_figures_are_not_typed_into_code(self):
        import re
        code = [*(ROOT / "src").rglob("*.ts"), ROOT / "scripts/config.py", ROOT / "scripts/build_atlas.py", ROOT / "scripts/market.py", ROOT / "scripts/build_stack.py"]
        for f in code:
            text = re.sub(r"/\*.*?\*/|//[^\n]*", "", f.read_text(encoding="utf-8"), flags=re.S)
            self.assertEqual(re.findall(r"adoption_[hq]\d_\d{4}|(?:val|big): '[\d.]+ ?(?:%|GW)", text), [], f.name)

    def test_committed_baselines_pass_their_own_checks(self):
        read = lambda n: json.loads((ROOT / "data" / "cache" / n).read_text(encoding="utf-8"))  # noqa: E731
        self.assertIsNone(p.adoption_problem(read("adoption.json"), read("adoption.json")))
        self.assertIsNone(p.epoch_problem(read("epoch_datacenters.json"), read("epoch_datacenters.json")))

    def test_committed_baselines_exist(self):
        for name in ("adoption.json", "epoch_datacenters.json", "countries_110m.json"):
            self.assertTrue((ROOT / "data" / "cache" / name).exists(), name)


if __name__ == "__main__":
    unittest.main()
