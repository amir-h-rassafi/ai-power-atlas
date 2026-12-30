# Scripts

All pipeline and build helpers use Python 3.12 standard library only (zero external `pip` dependencies).

## Common Commands

```bash
# Full baseline sync (Microsoft AI Diffusion + Epoch AI campuses + RSS/Federal Register + GeoJSON/RSS/llms.txt)
python3 scripts/run_pipeline.py --mode full

# Rebuild the 8-layer stack bundle (add --offline to read only from data/stack/cache/)
python3 scripts/build_stack.py

# Run pipeline, forecast-clock, math, and kit checks
python3 -m unittest discover tests

# Write self-contained offline HTML copies to local/ (run after `npm run build`)
python3 scripts/export_html.py
```

## Module Index

| Script | Role |
| :--- | :--- |
| `run_pipeline.py` | Orchestrates daily (`--mode daily`) and full (`--mode full`) scrapes, cache fallbacks, and bundle writes. Daily runs also retry a weekly baseline whose last fetch failed |
| `build_stack.py` | Fetches the 22 stack sources, derives growth rates and headlines, refuses unbelievable moves (`watched`), warns about old copies (`concerns`), and writes `public/data/stack.json` |
| `market.py` | Derives cross-source findings (`story()`), regional shares, supplier choke points, and market metrics |
| `stack_sources.py` | Independent fetchers, column minimizers, `SOURCES` licenses, and `ABOUT` lineage metadata |
| `forecasts.py` | Records future campus expansion steps in `data/stack/forecasts.json` so unconfirmed past target dates stay separated from running capacity |
| `build_atlas.py` | Joins adoption, campuses, assets, and events into `atlas.json`, GeoJSONs, `feed.xml`, and `llms.txt` |
| `scrape_adoption.py` | Finds the newest Microsoft AI Diffusion file and reads every survey period in it |
| `scrape_epoch.py` | Downloads Epoch AI `data_centers.zip`, separates running vs. planned MW/H100e, and keeps curated strategic anchors |
| `scrape_events.py` | Parses curated RSS/Atom feeds and Federal Register notices into `event_ts` (when it happened) and `as_of_ts` (when we first saw it); keeps AI topics and places each story by its title |
| `periods.py` | Reads survey periods such as `Q2 2026` from column names, so no quarter is named in code |
| `net.py` | Shared download helper: three tries for short outages, one for very large files |
| `config.py` | Feed definitions, keyword classifiers, geocode anchors, hand-set campus places (`EPOCH_PLACE_OVERRIDES`), US state centres, and region/country lookup tables |
| `export_html.py` | Bundles built `dist/` pages with local JSON data into self-contained files under `local/` |
