# AI Power Atlas

Interactive 3D Earth observatory tracking **where global AI power is shifting right now and why** — combining **country-level population AI adoption (%)** across 147 economies, **hyperscale compute campuses (MW & H100e)**, **energy & nuclear baseload nodes**, **sovereign policy**, and **cited daily events**.

## Live Observatory

- **Interactive Globe:** <https://amir-h-rassafi.github.io/ai-power-atlas/>
- **RSS 2.0 Feed:** <https://amir-h-rassafi.github.io/ai-power-atlas/feed.xml>

## Features

- **Population AI Adoption Choropleth (`H1 2025` → `Q2 2026`):** Quarterly GenAI adoption rates across 147 countries powered by the Microsoft AI Economy Institute dataset, with an interactive timeline player watching global adoption spread over time.
- **Physical Compute & Energy Infrastructure:** 101 real tracked AI data centers from Epoch AI (`CC BY 4.0`) + curated nuclear, foundry, HBM/EUV lithography, and sovereign mega-cluster anchors sized by power capacity.
- **5 Power Drivers × Cited Briefings:** Filter the globe across `Compute & Infra`, `Energy & Grid`, `Model & Research`, `Strategic Policy`, and `Trending Use Cases` with primary-source links.
- **Machine-Readable Outputs (`~/feed.xml`, `~/llms.txt`, GeoJSON/JSON):** Publishes `public/feed.xml` (RSS 2.0) for downstream readers like *Frontier AI Feed Reader*, alongside `public/data/atlas.json`, `countries.geojson`, and `assets.geojson`.
- **Automated Updates:** Scheduled GitHub Actions pipelines scrape RSS + Federal Register every 6 hours and re-sync Microsoft Diffusion + Epoch AI datasets weekly into immutable point-in-time (`data/history/YYYY-MM-DD.json`) snapshots.

## Quick Start

```bash
# 1. Run live scrapers & generate public GeoJSON/JSON/RSS bundle (Python 3.12 stdlib only)
python3 scripts/run_pipeline.py --mode full

# 2. Install frontend deps & run locally
npm install
npm run dev

# 3. Build static production bundle into dist/
npm run build
```

See [DESIGN.md](DESIGN.md) for visual tokens & UX rules and [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for the bitemporal PIT schema and automation workflows.
