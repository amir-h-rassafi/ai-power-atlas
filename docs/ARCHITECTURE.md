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

## The Stack Page

`scripts/build_stack.py` turns 18 open sources into `public/data/stack.json`, which `index.html` renders.

1. **Fetch** (`scripts/stack_sources.py`). Each source is independent and reduced to the columns used. A good response is saved to `data/stack/cache/`. If a source fails or renames a column, the last good copy is used and the page marks it "Last good copy".
2. **Derive**. Every layer's figures and headline are computed here, so the text cannot drift from the data. Growth is the average annual multiple since 31 March 2024, the first quarter in which chip estimates cover every tracked designer.
3. **Validate**. The build exits non-zero and publishes nothing if a series is empty, out of order or dated in the future, or if a headline moves more than 60% in one build. After checking a genuine jump, run the workflow with `force`.
4. **Snapshot**. `data/stack/history/YYYY-MM-DD.json` keeps each day's headline values. The page shows the change against the newest snapshot at least a week old.

`.github/workflows/scrape-stack.yml` runs this daily at 04:30 UTC, and `deploy-pages.yml` redeploys after any data job succeeds.

### Findings
`story()` in `scripts/market.py` writes the findings from the day's numbers, so the wording changes when the data does. Most cross two sources: chips against electricity, who builds AI against who uses it, campus growth against world electricity, price against spending, and buyers' spending against what founders start. The sixth is who owns the chips. Each appears on the page it belongs to; the overview table comes from the layers and the supplier shares.

### Pages
Each page is a hash on `index.html`, listed once in `MENU` (`src/kit.ts`). `#overview` opens first; a layer id such as `#memory` opens the page that holds it.

Every page except `#data` shares one map at the top. `src/stack/stage.ts` turns the data into a scene for each page and `src/map.ts` draws it. `#news` pins the stories from `atlas.json`; `atlas.html` remains as the detailed site explorer, and `kit.html` shows the design kit.


`scripts/market.py` derives these from the fetched sources. Headlines are written from the numbers, so they change with the data.

| Section | Question | Sources |
| :--- | :--- | :--- |
| `#powers` | Where do the US, China and the rest stand? | Epoch (campuses, models, chip imports), OWID (investment, electricity), curated HBM and EUV shares, Microsoft (AI use) |
| `#blockers` | What limits growth? | Epoch chip components, BLS prices, Epoch hardware, Ember |
| `#chips` | Who designs, owns and uses the chips? | Epoch chip owners, users and components |
| `#use` | What are frontier models used for? | Anthropic Economic Index (Claude only) |
| `#build` | Which products and fields are growing? | Menlo Ventures and Crunchbase (curated), company statements (curated), Y Combinator directory, npm |

### Facts that need a person

`data/stack/curated.json` holds supplier shares that have no open feed (foundry, HBM, enterprise SSD, AI switches, EUV). Each has a source, an `asOf` and a `reviewBy`; the build reports entries past review and the page flags them. TrendForce and Counterpoint publish quarterly.

The `market` block of the same file holds app spending, model share, venture funding and company revenue. These come from published reports and press statements, so they do **not** update on their own; the block has one `reviewBy` date.

### Known limits
- The electricity finding is arithmetic, not a forecast: tracked campuses at full power against current world output.
- The startup gap uses Y Combinator counts, which are small for single fields (8 sales companies in 2026).

- "Open" and "contested" categories follow growth and who leads today. They are a reading of one report, not investment advice.
- Menlo Ventures invests in Anthropic and in several of the apps it measures. The page says so.
- Usage data covers Claude only. No other lab publishes a comparable open dataset.
- Chip ownership and imports are modelled estimates. China's range is wide and is shown on the page.
- Company revenue mixes definitions and dates, and the list is not complete.

- Campus figures are **facility power** on the stack page and **IT power** on the globe. Both come from Epoch.
- AMD, Amazon and Huawei chip counts start in 2024, so earlier totals are understated.
- No open feed measures AI storage shipped. The layer uses US producer prices; the $/TB series ends in 2023.
- Exchange capacity is self-reported to PeeringDB and excludes private peering.
