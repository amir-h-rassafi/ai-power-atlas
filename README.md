# AI Power Atlas

**An open-data world atlas of the AI build-out — who leads, what bottlenecks growth, who owns the chips, and where it is being built.**

**[Live Atlas](https://amir-h-rassafi.github.io/ai-power-atlas/)** · **[Site & News Explorer](https://amir-h-rassafi.github.io/ai-power-atlas/atlas.html)** · **[RSS Feed](https://amir-h-rassafi.github.io/ai-power-atlas/feed.xml)** · **[Machine Index (`llms.txt`)](https://amir-h-rassafi.github.io/ai-power-atlas/llms.txt)**

## Two Static Views

- **The Atlas (`index.html`)** — Flat engraved world map paired with eight stack layers (models, demand, chips, memory, storage, network, AI campuses, energy), country comparisons, bottlenecks, developer and product adoption, robotics, a gigawatt campus simulator, and CSV exports.
- **Site & News Explorer (`atlas.html`)** — Country-level AI adoption timeline (`H1 2025`–`Q2 2026`, 147 economies), 101 tracked AI campuses plus strategic infrastructure nodes, supply routes, and cited daily briefings.

## What's Inside

| View | Focus |
| :--- | :--- |
| `#overview` | Four headline findings, eight-layer stack matrix, growth pace, and US / China / Rest comparison |
| `#powers` | AI use, electricity output, and tracked AI campuses played across real source dates (including announced sites to 2030) |
| `#blockers` | Where supply falls behind demand, indexed from March 2024 across chips, memory, campuses, and electricity |
| `#chips` | Designer-to-owner flows, in-house chip tracker, lab compute share, and single-supplier choke points |
| `#use`, `#build`, `#robots` | Frontier model usage (Anthropic Economic Index), enterprise spend, npm + PyPI developer installs, YC startup fields, and robotics |
| `#gigawatt`, `#data`, `#how`, `#glossary` | Gigawatt campus simulator, CSV exports, full source lineage, and plain-English glossary |

## Automated Updates & Data Guardrails

| Cadence | Workflow | What It Updates |
| :--- | :--- | :--- |
| Every 6 hours (`0 */6 * * *`) | `.github/workflows/scrape-daily.yml` | AI, compute, energy, and Federal Register feeds → `public/data/atlas.json`, `public/feed.xml`, daily snapshot |
| Daily at `04:30 UTC` | `.github/workflows/scrape-stack.yml` | 22 open sources (Epoch AI, OWID, BLS, Anthropic Economic Index, Hugging Face, npm, PyPI, YC, PeeringDB) + curated review checks → `public/data/stack.json` |
| Sundays at `03:00 UTC` | `.github/workflows/scrape-weekly.yml` | Full baseline re-sync of Microsoft AI Diffusion (147 economies) and Epoch AI Frontier Data Centers (101 campuses) |
| On push / after sync | `.github/workflows/deploy-pages.yml` | Runs `unittest` suite, compiles TypeScript/Vite, and publishes `dist/` to GitHub Pages |

- **Point-in-time history:** Daily immutable snapshots in `data/history/` and `data/stack/history/` enable week-over-week comparisons without silent drift.
- **Forecast isolation:** Future campus steps are logged in `data/stack/forecasts.json` so a passing target date is never counted as running capacity until confirmed upstream.
- **Fail-safe publishing:** Upstream outages fall back to last-good caches (`data/cache/`, `data/stack/cache/`); implausible jumps (>60%) or failing tests abort before publishing.

## Machine-Readable Outputs

- `public/data/stack.json` — Derived metrics, headline growth rates, supplier shares, and per-source freshness.
- `public/data/atlas.json` — Summary counts, adoption vs. compute rankings, watchlist, and cited recent shifts.
- `public/data/countries.geojson` — 147+ economies joined with quarterly GenAI adoption (%) and power profiles.
- `public/data/assets.geojson` — Tracked AI campuses, power plants, semiconductor fabs, and sovereign clusters.
- `public/feed.xml` — RSS 2.0 stream of recent cited shifts.
- `public/llms.txt` — Compact plaintext snapshot index for automated readers.

## Quick Start

```bash
# Rebuild data bundles locally (Python 3.12 stdlib only; add --offline on build_stack.py to use cache)
python3 scripts/run_pipeline.py --mode full
python3 scripts/build_stack.py
python3 -m unittest discover tests

# Run locally or build dist/
npm install
npm run dev
npm run build

# Optional: write self-contained offline HTML copies to local/
python3 scripts/export_html.py
```

## Documentation

- [AGENTS.md](AGENTS.md) — Metric definitions, source blind spots, and verification rules.
- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) — Bitemporal PIT schema, automated pipelines, and known limits.
- [DESIGN.md](DESIGN.md) — Visual tokens, map conventions, and accessibility rules.
