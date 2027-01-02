# Architecture — AI Power Atlas

**AI Power Atlas** is a standalone, zero-backend open-data world atlas and point-in-time (PIT) intelligence pipeline tracking how global AI power shifts across **population AI adoption**, **hyperscale compute**, **energy infrastructure**, **model research**, and **sovereign policy**.

It is completely separate from [`frontier-rss-reader`](https://github.com/amir-h-rassafi/frontier-rss-reader). Its only downstream integration point is publishing a clean public RSS 2.0 feed (`public/feed.xml`) that Chrome RSS readers can subscribe to.

## How it fits together

There is no backend database and no external hosting secrets. GitHub Actions fetches data on a schedule and commits daily snapshots to `main`; every commit to `main` or finished data job builds `dist/` and deploys it to GitHub Pages (`https://amir-h-rassafi.github.io/ai-power-atlas/`) as the single source of truth.

In total, **23 structured open sources** appear in `public/data/stack.json` and `#how`: **22** fetched directly by `scripts/build_stack.py` (`SOURCES` in `scripts/stack_sources.py`) plus **1** (`microsoft`, Microsoft AI Economy Institute AI Diffusion) fetched by `scripts/run_pipeline.py` and merged into the stack bundle. Separately, `scripts/run_pipeline.py` ingests **19 curated RSS/Atom feeds**, the **US Federal Register API**, and **Natural Earth 110m** country polygons, while `data/stack/curated.json` holds hand-reviewed facts with no open feed.

```mermaid
flowchart LR
    subgraph Sources
      MS["Microsoft AI use CSV"]
      EP["Epoch AI data centres"]
      RSS["News feeds + Federal Register"]
      OPEN["22 open sources: Epoch, OWID, BLS, npm, PyPI, YC, Hugging Face, PeeringDB..."]
      CUR["data/stack/curated.json, edited by hand"]
    end
    P1["scripts/run_pipeline.py"]
    P2["scripts/build_stack.py"]
    C1["data/cache: last good copies"]
    C2["data/stack/cache: last good copies"]
    D1["atlas.json, countries.geojson, assets.geojson, feed.xml, llms.txt"]
    D2["stack.json"]
    H["data/history, data/stack/history: one snapshot a day"]
    I["index.html: the atlas"]
    G["atlas.html: the globe"]

    MS --> P1
    EP --> P1
    RSS --> P1
    P1 <--> C1
    P1 --> D1
    P1 --> H
    OPEN --> P2
    CUR --> P2
    P2 <--> C2
    D1 --> P2
    P2 --> D2
    P2 --> H
    D1 --> I
    D2 --> I
    D1 --> G
```

### Where things live

| Path | What it is | Who writes it |
| :--- | :--- | :--- |
| `scripts/` | Fetching, checking and deriving (Python standard library only) | people |
| `data/cache/`, `data/stack/cache/` | Last good copy of every source | data jobs |
| `data/stack/curated.json` | Facts with no open feed, each with a source and review date | people |
| `data/stack/forecasts.json` | Campus steps seen while still in the future, so a passed date is not mistaken for running capacity (`scripts/forecasts.py`) | data jobs |
| `data/history/`, `data/stack/history/` | Daily snapshots | data jobs |
| `public/data/`, `public/feed.xml`, `public/llms.txt` | What the site and other programs read | data jobs |
| `src/`, `*.html` | The site; shared design kit in `src/kit.css` and `src/kit.ts` | people |
| `tests/` | Pipeline checks, run before each data commit and each deploy | people |

### When a source breaks & Exact Guard Thresholds

- **Down, or its format changed:** that source falls back to its last good copy (`data/cache/`, `data/stack/cache/`) and the run logs a warning. The others still update.
- **Short outage (`scripts/net.py`):** downloads try up to 3 times (`PAUSES = (3, 15)` seconds) on `5xx` errors or `OSError` when `timeout <= 120s`. `4xx` responses (except rate-limited paced calls via `get_paced`) and very large downloads (`timeout > 120s`, such as CAIDA PeeringDB at `600s`) do not retry. If a weekly baseline fails, the next 6-hourly daily run retries it instead of waiting a week.
- **Row-loss / shrinkage guards:** `shrunk(..., keep=0.8)` rejects any table losing more than **20%** of its rows compared to the cached copy; Epoch campus runs refuse counts below `max(50, int(0.8 * previous))`.
- **Plausibility bounds (`watched` in `scripts/build_stack.py`):** publishes nothing if an unsigned layer headline moves outside `0.8×–1.6×`, US/China regional shares move more than `±15` percentage points (`SHARE_POINTS = 15`), lab revenues move outside `0.5×–4×`, or developer installs move outside `0.3×–4×` in one build. After verifying a genuine jump, run `scrape-stack.yml` with `force: true`.
- **Staleness warnings:** `concerns()` warns without failing the build when any source's last good copy is older than `14` days (`MAX_AGE_DAYS = 14`).
- **New campus in an unknown town:** it is drawn at the middle of its state or country, with that `precision`, and the run asks for an entry in `EPOCH_PLACE_OVERRIDES`.
- **A new quarter of AI use:** it is found and shown without a code change (`scripts/periods.py`). An older survey never replaces a newer one.
- **Most news feeds fail:** if fewer than `10` events (`MIN_EVENTS = 10`) return, previously published stories stay.
- **A test fails:** nothing is committed or deployed, and GitHub marks the run as failed.

### Adding a source

1. Add a fetcher to `scripts/stack_sources.py` that keeps only the columns used, and register it in `SOURCES` (name, link, licence) and `ABOUT` (what it gives, how often, which pages), which draws the `#how` page.
2. Derive the figure in `scripts/build_stack.py` or `scripts/market.py`, and add a check to `validate`.
3. Run `python3 scripts/build_stack.py` and the tests, then draw it in `src/stack/`.

## Bitemporal PIT Contract

Every scraped event separates:
- **`event_ts`**: When the real-world shift, filing, or quarterly survey occurred.
- **`as_of_ts`**: when we first saw it, in UTC. Later runs keep it, also if the story drops out for a while: `first_seen` in `scripts/run_pipeline.py` looks it up in the published file and the last 120 snapshots.
- **`last_seen_ts`**: the last run in which the feed still listed it.

Each day has one snapshot, `data/history/YYYY-MM-DD.json`. Later runs on the same day replace it; earlier days are never changed, so past states can be replayed without look-ahead bias.

## Automated Scraping Cadence (GitHub Actions)

| Workflow | Schedule | Script | What Updates |
| :--- | :--- | :--- | :--- |
| `.github/workflows/scrape-daily.yml` | Every 6 hours (`0 */6 * * *`) | `python3 scripts/run_pipeline.py --mode daily` | Curated AI/Infra/Energy RSS feeds, Federal Register policy docs, `public/data/atlas.json`, `public/feed.xml`, `data/history/YYYY-MM-DD.json` |
| `.github/workflows/scrape-weekly.yml` | Sundays `03:00 UTC` (`0 3 * * 0`) | `python3 scripts/run_pipeline.py --mode full` | Full re-sync of Microsoft AI Diffusion CSV, Epoch AI `data_centers.zip`, baseline assets, GeoJSON join, and events |
| `.github/workflows/scrape-stack.yml` | Daily `04:30 UTC` (`30 4 * * *`) | `python3 scripts/build_stack.py` | 22 stack sources (`SOURCES`) + joined `microsoft` adoption summary → `public/data/stack.json`, `data/stack/cache/`, `data/stack/history/YYYY-MM-DD.json` |
| `.github/workflows/deploy-pages.yml` | On push to `main` & after scrape workflows | `npm ci && npm run build` | Builds `dist/` via TypeScript + Vite and publishes to GitHub Pages |

## Public Data Contract & Schema Stability

- **`package.json` is intentionally `"private": true`:** AI Power Atlas is a static web application and open-data repository deployed continuously from `main`, not a versioned npm library.
- **`public/data/stack.json`:** Carries integer `"schema": 1`. Additive fields may appear without bumping `"schema"`; breaking renames or removals increment `"schema"`.
- **`public/data/atlas.json`, `countries.geojson`, `assets.geojson`, `feed.xml`, `llms.txt`:** Best-effort static data snapshots for downstream readers (additive-friendly, no formal SLA; inspect `generatedAt` / `as_of_ts` and treat optional keys defensively).

## Data Sources & Licensing Attribution

### Code vs. Aggregated Data Redistribution

- **Source code (`src/`, `scripts/`, `tests/`, HTML/CSS):** Licensed under the [MIT License](../LICENSE).
- **Aggregated data (`public/data/*`, `data/*`, CSV exports):** Upstream datasets are **not** relicensed under MIT. Each series retains its original license or terms below; downstream redistributors of the combined bundles or CSVs must preserve upstream attribution and comply with all applicable upstream terms (for example, `CC BY 4.0` attribution for Epoch AI, OWID, Anthropic, and Microsoft AI Economy Institute, plus non-commercial/API AUP terms where specified).

### All 23 Structured Open Sources & Supplementary Feeds

| Dataset / Source | License / Terms | Usage in Atlas |
| :--- | :--- | :--- |
| **Epoch AI (11 datasets: Data Centers, Chip Sales, ML Hardware, AI Models, Benchmarking Hub incl. METR/ARC Prize, AI Companies, Chip Owners, Chip Users, Chip Components, Chip Imports, GPU Clusters)** | `CC BY 4.0` | Campuses, compute/memory growth, top models, frontier companies, chip flows & ownership, cluster geography (`stack.json`, `assets.geojson`) |
| **Microsoft AI Economy Institute (`ai-diffusion-report`)** | `CC BY 4.0 / Research Open Data` | Working-age GenAI adoption (`%`) across 147 economies (`H1 2025` onward; fetched via `run_pipeline.py` and joined into `stack.json`) |
| **Anthropic Economic Index (`aei`)** | `CC BY` | Frontier model task usage breakdown (`#use`, Claude only) |
| **Our World in Data (3 datasets: Private AI Investment / Quid, World Energy / Ember-IRENA-EI, Historical Storage Cost / McCallum)** | `CC BY 4.0` | Global AI investment, national electricity output, long-run storage cost (`$/TB`) |
| **US Bureau of Labor Statistics (`bls_ppi`)** | `US Public Domain` | US Producer Price Index for storage prices (`#blockers`, `#storage`) |
| **PeeringDB archived by CAIDA (`peeringdb`)** | `CAIDA Public Data / PeeringDB AUP` | Public internet exchange capacity (`#network`) |
| **Hugging Face Hub (`hf_open`, `hf_robots`)** | `Hugging Face Public API` | Open-weight model downloads & LeRobot dataset/model counts (`#build`, `#robots`) |
| **npm & PyPI Stats (`npm`, `pypi`)** | `npm open data` / `PyPI public data` | Developer SDK & tool install counts (`#build`) |
| **Y Combinator Directory via `yc-oss` (`yc`)** | `See source` | Y Combinator startup domain breakdown (`#build`) |
| **Federal Register API** | `US Public Domain` | US AI, semiconductor, energy, and export-control notices (`#news`, `atlas.json`) |
| **19 Curated AI, DC & Energy RSS/Atom Feeds** | `Public RSS / Atom` | Cited headlines & excerpts linked back to original publishers (`atlas.json`, `feed.xml`) |
| **Natural Earth (`ne_110m_admin_0_countries`)** | `Public Domain` | Simplified 110m country borders for the engraved map and explorer |
| **Hand-Reviewed Entries (`data/stack/curated.json`)** | `Cited per entry (source + URL)` | Supplier concentration shares (ASML, TrendForce, Counterpoint, Dell'Oro), Menlo Ventures / Crunchbase market series, IFR robotics, and uncounted in-house chip designs |

## The Stack Page

`scripts/build_stack.py` combines 22 fetched sources from `scripts/stack_sources.py` with the `microsoft` adoption summary from `scripts/run_pipeline.py` (23 sources total) into `public/data/stack.json`, which `index.html` renders.

1. **Fetch** (`scripts/stack_sources.py`). Each source is independent and reduced to the columns used. A good response is saved to `data/stack/cache/`. If a source fails or renames a column, the last good copy is used and the page marks it "Last good copy".
2. **Derive**. Every layer's figures and headline are computed here, so the text cannot drift from the data. Growth is the average annual multiple since 31 March 2024, the first quarter in which chip estimates cover every tracked designer.
3. **Validate**. The build exits non-zero and publishes nothing if a series is empty, out of order or dated in the future, or if a watched figure leaves its believable range in one build. After checking a genuine jump, run the workflow with `force`.
4. **Snapshot**. `data/stack/history/YYYY-MM-DD.json` keeps each day's headline values. The page shows the change against the newest snapshot at least a week old.

`.github/workflows/scrape-stack.yml` runs this daily at 04:30 UTC, and `deploy-pages.yml` redeploys after any data job succeeds.

### Findings
`story()` in `scripts/market.py` writes the findings from the day's numbers, so the wording changes when the data does. Most cross two sources: chips against electricity, who builds AI against who uses it, campus growth against world electricity, price against spending, and buyers' spending against what founders start. The sixth is who owns the chips. Each appears on the page it belongs to; the overview table comes from the layers and the supplier shares.

### Pages
Each page is a hash on `index.html`, listed once in `MENU` (`src/kit.ts`). `#overview` opens first; a layer id such as `#memory` opens the page that holds it.

Every page except `#data`, `#how` and `#glossary` shares one map at the top. `#how` draws the path from source to page and `#glossary` explains the terms; both live in `src/stack/about.ts`.

On `#powers`, `src/stack/time.ts` steps the map through the dates each source really has: AI use by survey, electricity by year, campuses by quarter and then announced year ends. Chips received by country have one date only, and the control says so. Chip ownership on `#chips` steps by quarter from 2024.

The map is shared as follows. `src/stack/stage.ts` turns the data into a scene for each page and `src/map.ts` draws it. `#news` pins the stories from `atlas.json`; `atlas.html` remains as the detailed site explorer, and `kit.html` shows the design kit.


`scripts/market.py` derives these from the fetched sources. Headlines are written from the numbers, so they change with the data.

| Section | Question | Sources |
| :--- | :--- | :--- |
| `#powers` | Where do the US, China and the rest stand? | Epoch (campuses, models, chip imports), OWID (investment, electricity), curated HBM and EUV shares, Microsoft (AI use) |
| `#blockers` | What limits growth? | Epoch chip components, BLS prices, Epoch hardware, Ember |
| `#chips` | Who designs, owns and uses the chips? | Epoch chip owners (six designers only), users and components; in-house chips without a published size (curated `designers`) |
| `#use` | What are frontier models used for? | Anthropic Economic Index (Claude only) |
| `#build` | Which products and fields are growing? | Menlo Ventures and Crunchbase (curated), company statements (curated), Epoch AI companies, Hugging Face downloads, Y Combinator directory, npm, PyPI |
| `#robots` | Who installs and makes robots? | International Federation of Robotics (curated), Hugging Face LeRobot models |

### Facts that need a person

`data/stack/curated.json` holds supplier shares that have no open feed (foundry, HBM, enterprise SSD, AI switches, EUV). Each has a source, an `asOf` and a `reviewBy`; the build reports entries past review and the page flags them. TrendForce and Counterpoint publish quarterly.

The `market` block of the same file holds app spending, model share, venture funding and company revenue. These come from published reports and press statements, so they do **not** update on their own; the block has one `reviewBy` date.

### Known limits
- The electricity finding is arithmetic, not a forecast: tracked campuses at full power against current world output.
- The startup gap uses Y Combinator counts. Fields with fewer than 20 companies in the earlier year are faded and never make the headline.
- More than half of the running campus power is Epoch's own estimate. The label, the country table and the site explorer say so.

- "Open" and "contested" categories follow growth and who leads today. They are a reading of one report, not investment advice.
- Menlo Ventures invests in Anthropic and in several of the apps it measures. The page says so.
- Usage data covers Claude only. No other lab publishes a comparable open dataset.
- Chip ownership and imports are modelled estimates. China's range is wide and is shown on the page.
- Company revenue mixes definitions and dates, and the list is not complete.

- A new AI-use quarter appears by itself. If Microsoft renames its files or columns, the last good copy stays and the run warns.
- Campus figures are **facility power** on the stack page and **IT power** on the globe. Both come from Epoch.
- AMD, Amazon and Huawei chip counts start in 2024, so earlier totals are understated.
- No open feed measures AI storage shipped. The layer uses US producer prices; the $/TB series ends in 2023.
- Exchange capacity is self-reported to PeeringDB and excludes private peering.
