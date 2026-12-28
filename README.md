# AI Power Atlas

Two views of the AI build-out, rebuilt from open data:

- **The atlas** (`index.html`): who is ahead (US, China, everyone else), what blocks growth, who designs and owns the chips, what frontier models are used for, and where AI products are growing. Below that: eight layers from models to energy, a gigawatt simulator, and every series as CSV.
- **Offline copy**: after a build, `python3 scripts/export_html.py` writes self-contained pages to `local/`.
- **The news map** (`atlas.html`): an interactive 3D Earth observatory tracking **where global AI power is shifting right now and why** — combining **country-level population AI adoption (%)** across 147 economies, **hyperscale compute campuses (MW & H100e)**, **energy & nuclear baseload nodes**, **sovereign policy**, and **cited daily events**.

## Live Observatory

- **Cloudflare Worker (auto-updating edge mirror):** <https://ai-power-atlas.amir-rassafi.workers.dev/>
- **Worker Health & Freshness API:** <https://ai-power-atlas.amir-rassafi.workers.dev/api/health>
- **The atlas, every finding on one map (GitHub Pages):** <https://amir-h-rassafi.github.io/ai-power-atlas/>
- **Site explorer, with timeline and country profiles:** <https://amir-h-rassafi.github.io/ai-power-atlas/atlas.html>
- **RSS 2.0 Feed:** <https://ai-power-atlas.amir-rassafi.workers.dev/feed.xml> (also at <https://amir-h-rassafi.github.io/ai-power-atlas/feed.xml>)

## Features

- **Population AI Adoption Choropleth (`H1 2025` → `Q2 2026`):** Quarterly GenAI adoption rates across 147 countries powered by the Microsoft AI Economy Institute dataset, with an interactive timeline player watching global adoption spread over time.
- **Physical Compute & Energy Infrastructure:** 101 real tracked AI data centers from Epoch AI (`CC BY 4.0`) + curated nuclear, foundry, HBM/EUV lithography, and sovereign mega-cluster anchors sized by power capacity.
- **Time on the map:** On Countries, play AI use, electricity and AI campuses through the dates their sources really have, including announced campuses to 2030.
- **How it works and Glossary:** Follow each source to the pages it feeds, and look up any term in plain words.
- **5 Power Drivers × Cited Briefings:** Filter the globe across `Compute & Infra`, `Energy & Grid`, `Model & Research`, `Strategic Policy`, and `Trending Use Cases` with primary-source links.
- **Machine-Readable Outputs (`~/feed.xml`, `~/llms.txt`, GeoJSON/JSON):** Publishes `public/feed.xml` (RSS 2.0) for downstream readers like *Frontier AI Feed Reader*, alongside `public/data/atlas.json`, `countries.geojson`, and `assets.geojson`.
- **Automated Updates:** Scheduled GitHub Actions pipelines scrape RSS + Federal Register every 6 hours, rebuild the stack bundle daily, and re-sync Microsoft Diffusion + Epoch AI datasets weekly into immutable point-in-time (`data/history/YYYY-MM-DD.json`) snapshots.
- **Cloudflare Worker Edge Proxy:** `worker/index.ts` serves static UI assets at the Cloudflare edge while fetching live `/data/*`, `/feed.xml`, and `/llms.txt` directly from `main` (10-minute edge cache with automatic fallback to bundled assets). Add `CLOUDFLARE_API_TOKEN` in GitHub Secrets to also auto-redeploy Worker code & bundled assets via `.github/workflows/deploy-worker.yml`.

## Quick Start

```bash
# 1. Run live scrapers & generate public GeoJSON/JSON/RSS bundle (Python 3.12 stdlib only)
python3 scripts/run_pipeline.py --mode full

# Rebuild the stack bundle (add --offline to use the committed cache)
python3 scripts/build_stack.py
python3 -m unittest discover tests

# 2. Install frontend deps & run locally
npm install
npm run dev

# 3. Build static production bundle into dist/
npm run build
```

AI agents: start with [AGENTS.md](AGENTS.md), which lists what each source leaves out and the rules for changing numbers.

See [DESIGN.md](DESIGN.md) for visual tokens & UX rules and [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for the bitemporal PIT schema and automation workflows.
