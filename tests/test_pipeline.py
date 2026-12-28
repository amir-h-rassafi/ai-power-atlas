"""Run: python3 -m unittest discover tests"""
import json
import sys
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "scripts"))

import run_pipeline as p  # noqa: E402


def table(n):
    return {"records": [{"iso3": f"C{i:02}", "q2_2026": 10.0} for i in range(n)]}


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

    def test_general_publications_need_a_topic_and_a_place(self):
        import scrape_events as ev
        feed = {"default_driver": "COMPUTE_INFRA", "placed_only": True}
        self.assertIsNone(ev._classify("New AI chip", "", feed))
        self.assertIsNone(ev._classify("Football in Brazil", "", feed))
        self.assertEqual(ev._classify("Brazil opens an AI data center", "", feed)[2], "BRA")


class Published(unittest.TestCase):
    """The files the site reads."""

    def test_site_files_are_complete(self):
        data = ROOT / "public" / "data"
        atlas = json.loads((data / "atlas.json").read_text(encoding="utf-8"))
        self.assertGreaterEqual(atlas["stats"]["adoptionEconomies"], 100)
        self.assertGreaterEqual(len(atlas["events"]), p.MIN_EVENTS)
        self.assertGreaterEqual(len(json.loads((data / "countries.geojson").read_text(encoding="utf-8"))["features"]), 170)
        self.assertGreaterEqual(len(json.loads((data / "assets.geojson").read_text(encoding="utf-8"))["features"]), 60)

    def test_committed_baselines_pass_their_own_checks(self):
        read = lambda n: json.loads((ROOT / "data" / "cache" / n).read_text(encoding="utf-8"))  # noqa: E731
        self.assertIsNone(p.adoption_problem(read("adoption.json"), read("adoption.json")))
        self.assertIsNone(p.epoch_problem(read("epoch_datacenters.json"), read("epoch_datacenters.json")))

    def test_committed_baselines_exist(self):
        for name in ("adoption.json", "epoch_datacenters.json", "countries_110m.json"):
            self.assertTrue((ROOT / "data" / "cache" / name).exists(), name)


if __name__ == "__main__":
    unittest.main()
