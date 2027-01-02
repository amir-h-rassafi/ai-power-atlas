# Data Layout

Working state, last-good caches, curated facts, forecast ledger, and immutable daily snapshots read by `scripts/`. Together `cache/` (Microsoft AI Diffusion) and `stack/cache/` (the 22 `SOURCES` in `scripts/stack_sources.py`) hold the 23 structured open sources backing `public/data/stack.json`. Published site outputs live in [`../public/`](../public/); see [`../docs/ARCHITECTURE.md`](../docs/ARCHITECTURE.md) for schema stability (`schema: 1`) and per-source redistribution licensing.

| Path | What it holds | Updated by |
| :--- | :--- | :--- |
| `cache/` | Last good copy of adoption, Epoch campuses, and country boundaries (`run_pipeline.py`). The first two carry `fetchedAt` and `lastError` | Automated scrapes |
| `stack/cache/` | Per-source JSON fallback caches for the 22 automated stack sources (`build_stack.py`). A table that loses more than 20% of its rows is not saved | Automated scrapes |
| `stack/curated.json` | Hand-verified supplier shares, market totals, and uncounted in-house chips, each with `asOf`, `reviewBy`, `source`, and `url` | Human review |
| `stack/forecasts.json` | Future campus expansion steps logged while still ahead of today, preventing passed target dates from counting as running power until confirmed upstream | `scripts/forecasts.py` |
| `history/`, `stack/history/` | Daily point-in-time snapshots (`YYYY-MM-DD.json`) used for week-over-week diffs without silent drift | Automated scrapes |
| `geocode_cache.json` | Coordinates and `precision` (`city`, `state` or `country`) last resolved for each campus. Output only: correct a place in `scripts/config.py` | `scripts/scrape_epoch.py` |
