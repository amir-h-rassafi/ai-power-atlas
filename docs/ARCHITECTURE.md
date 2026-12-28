# Architecture — AI Power Atlas

**AI Power Atlas** is a standalone, zero-backend static Earth observatory and point-in-time (PIT) intelligence pipeline tracking how global AI power shifts across **population AI adoption**, **hyperscale compute**, **energy infrastructure**, **model research**, and **sovereign policy**.

It is completely separate from [`frontier-rss-reader`](https://github.com/amir-h-rassafi/frontier-rss-reader). Its only downstream integration point is publishing a clean public RSS 2.0 feed (`public/feed.xml`) that Chrome RSS readers can subscribe to.

## End-to-End Pipeline & Bitemporal PIT Dataflow

```mermaid
flowchart LR
    MS["Microsoft AI Diffusion CSV (147 Economies)"]
    EP["Epoch AI Data Centers ZIP (101 Campuses + Timelines)"]
    RSS["Curated AI, Energy & DC RSS Feeds + Federal Register API"]
    NE["Natural Earth 110m Countries GeoJSON"]
    PIPE["Python Pipeline (scripts/run_pipeline.py)"]
    PIT["Immutable PIT Snapshot Ledger (data/history/YYYY-MM-DD.json)"]
    WEB["Static Bundle (public/data/countries.geojson, assets.geojson, atlas.json)"]
    OUT["Machine Endpoints (public/feed.xml, public/llms.txt)"]
    APP["MapLibre GL JS 3D Globe (TypeScript + Vite)"]

    MS --> PIPE
    EP --> PIPE
    RSS --> PIPE
    NE --> PIPE
    PIPE --> PIT
    PIPE --> WEB
    PIPE --> OUT
    WEB --> APP
```

## Bitemporal PIT Contract

Every scraped event and quarterly measurement separates:
- **`event_ts`**: When the real-world shift, filing, or quarterly survey occurred.
- **`as_of_ts`**: Exact UTC ISO-8601 timestamp when our pipeline ingested it.

Daily runs append immutable snapshots under `data/history/YYYY-MM-DD.json` rather than overwriting historical observations, preventing look-ahead bias for historical map replay or future downstream research.

## Automated Scraping Cadence (GitHub Actions)

| Workflow | Schedule | Script | What Updates |
| :--- | :--- | :--- | :--- |
| `.github/workflows/scrape-daily.yml` | Every 6 hours (`0 */6 * * *`) | `python3 scripts/run_pipeline.py --mode daily` | Curated AI/Infra/Energy RSS feeds, Federal Register policy docs, `public/data/atlas.json`, `public/feed.xml`, `data/history/YYYY-MM-DD.json` |
| `.github/workflows/scrape-weekly.yml` | Sundays `03:00 UTC` (`0 3 * * 0`) | `python3 scripts/run_pipeline.py --mode full` | Full re-sync of Microsoft AI Diffusion CSV, Epoch AI `data_centers.zip`, baseline assets, GeoJSON join, and events |
| `.github/workflows/deploy-pages.yml` | On push to `main` & after scrape workflows | `npm ci && npm run build` | Builds `dist/` via TypeScript + Vite and publishes to GitHub Pages |

## Data Sources & Licensing Attribution

| Dataset / Source | License / Terms | Usage in Atlas |
| :--- | :--- | :--- |
| **Microsoft AI Economy Institute (`ai-diffusion-report`)** | CC BY 4.0 / Research Open Data | Working-age population GenAI adoption (`%`) across 147 economies (`H1 2025` – `Q2 2026`) |
| **Epoch AI — Frontier Data Centers** | CC BY 4.0 | 101 global AI training campuses, MW/GW power, H100 equivalents, capex & construction timelines |
| **Federal Register API** | US Public Domain | Federal AI, semiconductor, energy, and export-control notices |
| **Curated AI, DC & Energy RSS Feeds** | Public RSS / Atom | Cited recent shifts (`MODEL_RESEARCH`, `COMPUTE_INFRA`, `ENERGY_GRID`, `TRENDING_USE_CASES`) |
| **Natural Earth (`ne_110m_admin_0_countries`)** | Public Domain | 110m simplified country geometries rendered via pure inline MapLibre style + projected DOM hub callouts (zero external tile API keys) |
