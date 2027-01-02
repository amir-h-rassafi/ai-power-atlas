# Changelog

**AI Power Atlas** deploys continuously from `main` to GitHub Pages rather than cutting numbered npm releases (`package.json` is `"private": true`). Automated data workflows commit daily point-in-time snapshots directly to `main`.

## Highlights

- **2027-01-02 — Governance, Schema Contract & Dedicated Analytics:** Added `CONTRIBUTING.md`, GitHub issue/PR templates, `tests/README.md`, `CHANGELOG.md`, explicit `public/data/stack.json` schema (`schema: 1`) and code-vs-data licensing terms in [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md), plus isolated `GTM-NG694RJW` hash-section & event tracking.
- **2026-12-30 — Dark-Only Visual Refresh & Audit Hardening:** Unified the dark theme palette, MIT-licensed code (`LICENSE`), tightened claim-vs-chart consistency, fixed gzipped RSS feed parsing (`scrape_events.py`), and expanded `tests/test_guards.py`.
- **2026-12-29 — Single GitHub Pages Host & Forecast Isolation:** Standardized on GitHub Pages (`deploy-pages.yml`), isolated unconfirmed future campus steps in `data/stack/forecasts.json` (`scripts/forecasts.py`), upgraded all Actions workflows to Node 24 actions, and redesigned [README.md](README.md) with Light/Dark previews and path docs.
- **2026-12-28 — Stack Redesign, Time Slider, Robotics & Lineages:** Launched the eight-layer AI stack explorer (`index.html`), `#powers` historical/announced timeline (`src/stack/time.ts`), `#robots`, PyPI + npm developer installs, Hugging Face models, `#how` source lineage, `#glossary`, and `AGENTS.md`.
- **2026-12-27 — Initial Observatory Launch:** Shipped `atlas.html`, 147-economy adoption choropleth, Epoch AI data center map, bitemporal daily snapshots (`data/history/`), and RSS 2.0 (`public/feed.xml`).
