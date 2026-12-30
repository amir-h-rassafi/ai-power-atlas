#!/usr/bin/env python3
"""Entry point for AI Power Atlas data scrapers and static bundle builder."""

from __future__ import annotations

import argparse
import json
import os
import sys
import tempfile
from collections.abc import Callable
from datetime import datetime, timezone
from pathlib import Path

import periods
from build_atlas import build_atlas
from scrape_adoption import scrape_adoption
from scrape_epoch import scrape_epoch
from scrape_events import scrape_events

ROOT = Path(__file__).resolve().parent.parent
MIN_EVENTS = 10
SEEN_DAYS = 120  # daily snapshots searched for the first sight of a story


def adoption_problem(new: dict, old: dict | None) -> str | None:
    """Why a fresh AI-use table should not be published, or None if it looks right."""
    # Many rows have no country code yet; build_atlas matches those by name, so do not count codes here.
    last = lambda d: d["quarters"][-1]["key"]  # noqa: E731
    filled = lambda d: sum(1 for r in d["records"] if r[last(d)] is not None)  # noqa: E731
    if old and periods.end(last(new)) < periods.end(last(old)):
        return f"the newest survey is {periods.label(last(new))}, but we already have {periods.label(last(old))}"
    floor = max(100, int(0.9 * filled(old))) if old else 100
    return None if filled(new) >= floor else f"only {filled(new)} economies have a figure, expected at least {floor}"


def epoch_problem(new: dict, old: dict | None) -> str | None:
    """Why a fresh campus list should not be published, or None if it looks right."""
    count = max(50, int(0.8 * old["count"])) if old else 50
    if new["count"] < count:
        return f"only {new['count']} campuses, expected at least {count}"
    power = 0.6 * old["totalPowerMw"] if old else 1
    return None if new["totalPowerMw"] >= power else f"total power fell to {new['totalPowerMw']} MW"


def refresh(name: str, cache: Path, fetch: Callable[[Path], dict], problem: Callable[[dict, dict | None], str | None], warnings: list[str]) -> dict:
    """Fetch a dataset and keep it if it passes its check; otherwise carry on with the last good copy."""
    old = json.loads(cache.read_text(encoding="utf-8")) if cache.exists() else None
    try:
        with tempfile.TemporaryDirectory() as tmp:
            new = fetch(Path(tmp) / "new.json")
        why = problem(new, old)
    except Exception as exc:  # noqa: BLE001  any failure of one source must not stop the others
        new, why = None, f"{type(exc).__name__}: {exc}"
    now = datetime.now(timezone.utc).isoformat(timespec="seconds")
    if why is None:
        new = {**new, "fetchedAt": now, "lastError": None}
        cache.parent.mkdir(parents=True, exist_ok=True)
        cache.write_text(json.dumps(new, indent=1), encoding="utf-8")
        return new
    if old is None:
        raise RuntimeError(f"{name}: {why}, and there is no earlier copy to use")
    warnings.append(f"{name}: {why}; using the last good copy")
    old = {**old, "lastError": why[:200]}
    cache.write_text(json.dumps(old, indent=1), encoding="utf-8")
    return old


def keep_events(events: dict, published: Path, warnings: list[str]) -> dict:
    """If almost every feed failed, keep the stories already on the site instead of emptying the page."""
    if events["count"] >= MIN_EVENTS or not published.exists():
        return events
    old = json.loads(published.read_text(encoding="utf-8")).get("events", [])
    if len(old) <= events["count"]:
        return events
    warnings.append(f"News: only {events['count']} stories fetched; keeping the {len(old)} already published")
    return {**events, "count": len(old), "events": old}


def first_seen(events: list[dict], root: Path, run_ts: str) -> None:
    """Give each story the time we first saw it (`as_of_ts`) and the time of this run (`last_seen_ts`).

    Earlier times come from the published file and the daily snapshots, so a story that drops out and returns keeps its first date."""
    snapshots = sorted((root / "data" / "history").glob("*.json"))[-SEEN_DAYS:]
    seen: dict[str, str] = {}
    for path in [*snapshots, root / "public" / "data" / "atlas.json"]:
        if path.exists():
            for e in json.loads(path.read_text(encoding="utf-8")).get("events", []):
                if e.get("as_of_ts"):
                    seen[e["id"]] = min(seen.get(e["id"], e["as_of_ts"]), e["as_of_ts"])
    for e in events:
        fetched = e["as_of_ts"] == run_ts  # stories kept from an earlier run were not seen now
        e["last_seen_ts"] = run_ts if fetched else e.get("last_seen_ts", e["as_of_ts"])
        e["as_of_ts"] = min(seen.get(e["id"], e["as_of_ts"]), e["as_of_ts"])


def wanted(mode: str, cache: Path) -> bool:
    """Baselines are weekly. The daily job fetches one only when it is missing or its last fetch failed."""
    return mode == "full" or not cache.exists() or bool(json.loads(cache.read_text(encoding="utf-8")).get("lastError"))


def unplaced(epoch: dict) -> list[str]:
    """Campuses shown at the middle of a state or country, for a person to add to EPOCH_PLACE_OVERRIDES."""
    names = [c["name"] for c in epoch["campuses"] if c.get("precision", "city") != "city"]
    return [f"Campuses without a town, add them to EPOCH_PLACE_OVERRIDES in config.py: {', '.join(names)}"] if names else []


def main() -> int:
    parser = argparse.ArgumentParser(description="Run AI Power Atlas scrapers and build public bundle.")
    parser.add_argument(
        "--mode",
        choices=("daily", "full"),
        default="full",
        help="'daily' refreshes news and policy on top of the committed baseline datasets; 'full' also re-fetches the baselines.",
    )
    args = parser.parse_args()

    as_of_ts = datetime.now(timezone.utc).isoformat()
    cache = ROOT / "data" / "cache"
    adoption_path, epoch_path = cache / "adoption.json", cache / "epoch_datacenters.json"
    warnings: list[str] = []

    if wanted(args.mode, adoption_path):
        print("-> Fetching Microsoft AI Diffusion CSV...")
        adoption_data = refresh("Microsoft AI use", adoption_path, scrape_adoption, adoption_problem, warnings)
    else:
        adoption_data = json.loads(adoption_path.read_text(encoding="utf-8"))

    if wanted(args.mode, epoch_path):
        print("-> Fetching Epoch AI Data Centers ZIP...")
        epoch_data = refresh("Epoch campuses", epoch_path, lambda p: scrape_epoch(p, ROOT / "data" / "geocode_cache.json"), epoch_problem, warnings)
    else:
        epoch_data = json.loads(epoch_path.read_text(encoding="utf-8"))

    print("-> Scraping live AI, Energy & DC RSS feeds + Federal Register API...")
    with tempfile.TemporaryDirectory() as tmp:
        events_data = scrape_events(Path(tmp) / "events.json", as_of_ts)
    events_data = keep_events(events_data, ROOT / "public" / "data" / "atlas.json", warnings)
    first_seen(events_data["events"], ROOT, as_of_ts)
    events_data["warnings"] = [*warnings, *unplaced(epoch_data), *events_data.get("warnings", [])]

    print("-> Building public GeoJSON/JSON, daily snapshot, RSS feed.xml, and llms.txt...")
    summary = build_atlas(ROOT, adoption_data, epoch_data, events_data)

    stats = summary["stats"]
    print(
        f"OK: built atlas ({stats['adoptionEconomies']} economies matched w/ AI adoption %, "
        f"{stats['epochCampuses']} Epoch campuses [{stats['totalTrackedMw']} MW], "
        f"{stats['strategicNodes']} strategic nodes, {stats['recentEvents']} live events)"
    )
    # On GitHub these show up on the run's summary page.
    prefix = "::warning::" if os.environ.get("GITHUB_ACTIONS") else "Warning: "
    for w in summary.get("warnings", []):
        print(prefix + w)
    return 0


if __name__ == "__main__":
    sys.exit(main())
