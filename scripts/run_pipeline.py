#!/usr/bin/env python3
"""Entry point for AI Power Atlas data scrapers and static bundle builder."""

from __future__ import annotations

import argparse
import json
from datetime import datetime, timezone
from pathlib import Path

from build_atlas import build_atlas
from scrape_adoption import scrape_adoption
from scrape_epoch import scrape_epoch
from scrape_events import scrape_events

ROOT = Path(__file__).resolve().parent.parent


def main() -> None:
    parser = argparse.ArgumentParser(description="Run AI Power Atlas scrapers and build public bundle.")
    parser.add_argument(
        "--mode",
        choices=("daily", "full"),
        default="full",
        help="'daily' refreshes live RSS + policy events using cached baseline datasets if present; 'full' re-fetches everything.",
    )
    args = parser.parse_args()

    as_of_ts = datetime.now(timezone.utc).isoformat()
    raw_dir = ROOT / "data" / "raw"
    adoption_path = raw_dir / "adoption.json"
    epoch_path = raw_dir / "epoch_datacenters.json"
    events_path = raw_dir / "events.json"

    if args.mode == "full" or not adoption_path.exists():
        print("-> Fetching Microsoft AI Diffusion CSV (147 economies)...")
        adoption_data = scrape_adoption(adoption_path)
    else:
        adoption_data = json.loads(adoption_path.read_text(encoding="utf-8"))

    if args.mode == "full" or not epoch_path.exists():
        print("-> Fetching Epoch AI Data Centers ZIP...")
        epoch_data = scrape_epoch(epoch_path, ROOT / "data" / "geocode_cache.json")
    else:
        epoch_data = json.loads(epoch_path.read_text(encoding="utf-8"))

    print("-> Scraping live AI, Energy & DC RSS feeds + Federal Register API...")
    events_data = scrape_events(events_path, as_of_ts)

    print("-> Building public GeoJSON/JSON, PIT ledger, RSS feed.xml, and llms.txt...")
    summary = build_atlas(ROOT, adoption_data, epoch_data, events_data)

    stats = summary["stats"]
    print(
        f"OK: built atlas ({stats['adoptionEconomies']} economies matched w/ AI adoption %, "
        f"{stats['epochCampuses']} Epoch campuses [{stats['totalTrackedMw']} MW], "
        f"{stats['strategicNodes']} strategic nodes, {stats['recentEvents']} live events)"
    )
    if summary.get("warnings"):
        print("Warnings:", "; ".join(summary["warnings"]))


if __name__ == "__main__":
    main()
