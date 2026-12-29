# Data Layout

Working state, last-good caches, curated facts, forecast ledger, and immutable daily snapshots read by `scripts/`. Published site outputs live in [`../public/`](../public/).

| Path | What it holds | Updated by |
| :--- | :--- | :--- |
| `cache/` | Last good copy of adoption, Epoch campuses, events, and country boundaries (`run_pipeline.py`) | Automated scrapes |
| `stack/cache/` | Per-source JSON fallback caches for the 22 automated stack sources (`build_stack.py`) | Automated scrapes |
| `stack/curated.json` | Hand-verified supplier shares, market totals, and uncounted in-house chips, each with `asOf`, `reviewBy`, `source`, and `url` | Human review |
| `stack/forecasts.json` | Future campus expansion steps logged while still ahead of today, preventing passed target dates from counting as running power until confirmed upstream | `scripts/forecasts.py` |
| `history/`, `stack/history/` | Daily point-in-time snapshots (`YYYY-MM-DD.json`) used for week-over-week diffs without silent drift | Automated scrapes |
| `geocode_cache.json` | Cached coordinates resolved for tracked campuses and events | `scripts/scrape_epoch.py` |
