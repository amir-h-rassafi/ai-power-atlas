<h1 align="center">AI Power Atlas</h1>

<p align="center">
  Open-data world atlas of the AI build-out — who leads, what bottlenecks growth, who owns the chips, and where it is being built.
</p>

<p align="center">
  <a href="https://github.com/amir-h-rassafi/ai-power-atlas/actions/workflows/deploy-pages.yml"><img alt="Deploy to GitHub Pages" src="https://github.com/amir-h-rassafi/ai-power-atlas/actions/workflows/deploy-pages.yml/badge.svg"></a>
  <a href="https://amir-h-rassafi.github.io/ai-power-atlas/"><img alt="Live Atlas" src="https://img.shields.io/badge/Live%20Atlas-GitHub%20Pages-0f4650?style=flat-square"></a>
  <a href="https://amir-h-rassafi.github.io/ai-power-atlas/atlas.html"><img alt="News Map" src="https://img.shields.io/badge/News%20Map-147%20Economies-d0401f?style=flat-square"></a>
  <a href="https://amir-h-rassafi.github.io/ai-power-atlas/feed.xml"><img alt="RSS 2.0" src="https://img.shields.io/badge/RSS%202.0-Feed-c78500?style=flat-square"></a>
  <img alt="Open Sources: 23" src="https://img.shields.io/badge/Open%20Sources-23-1f454d?style=flat-square">
  <img alt="Backend: None" src="https://img.shields.io/badge/Backend-None-334155?style=flat-square">
</p>

## Goal

Track the physical, economic, and geopolitical reality of the AI build-out from primary open data — without hype, guessed numbers, or a backend. **AI Power Atlas** pairs an engraved world map (`index.html`) across eight stack layers (`Models` → `Demand` → `Chips` → `Memory` → `Storage` → `Network` → `AI campuses` → `Energy`), robotics, and a gigawatt campus simulator with a timeline-driven **Site & News Explorer** (`atlas.html`) covering 147 economies, every AI campus Epoch AI tracks, strategic chokepoints, and cited daily shifts. Automated pipelines check bounds, isolate unconfirmed campus forecasts, snapshot state daily, and fall back to last-good caches before publishing.

## Preview

| World map | News map |
| :---: | :---: |
| <img src="docs/preview-map.png" alt="Overview page: an engraved world map with AI campuses and key figures" width="100%"> | <img src="docs/preview-news.png" alt="News map: a globe of AI use by country with campuses, supply routes and daily news" width="100%"> |

Browse the **[Live Atlas](https://amir-h-rassafi.github.io/ai-power-atlas/)** (`index.html`), **[Site & News Explorer](https://amir-h-rassafi.github.io/ai-power-atlas/atlas.html)** (`atlas.html`), **[RSS 2.0 Feed](https://amir-h-rassafi.github.io/ai-power-atlas/feed.xml)**, or **[Machine Index (`llms.txt`)](https://amir-h-rassafi.github.io/ai-power-atlas/llms.txt)**.

Find it useful? A star on this repository helps other people find it.

## Architecture

```mermaid
flowchart LR
    S["23 Open Sources + News & Policy"] --> P["Python Pipelines & Guardrails"]
    C["Hand-Reviewed Facts (curated.json)"] --> P
    P --> D["Daily PIT Snapshots & Public JSON / RSS"]
    D --> W["Static Atlas & News Explorer (GitHub Pages)"]
```

For bitemporal schemas, forecast isolation, and known source limits, see [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## Quick Start

```bash
git clone https://github.com/amir-h-rassafi/ai-power-atlas.git
cd ai-power-atlas
npm install && npm run dev   # run local Vite preview
npm run build                # type-check & build dist/
```

See [`scripts/README.md`](scripts/README.md) to run live scrapers locally (`--offline` supported) or export self-contained HTML copies.

## Explore the Repository

| Directory / File | What's inside |
| :--- | :--- |
| [`docs/`](docs/) | [Architecture](docs/ARCHITECTURE.md) and preview screenshots |
| [`scripts/`](scripts/) | [Python 3.12 stdlib scrapers, stack builder, forecast ledger, and exporter](scripts/README.md) |
| [`.github/workflows/`](.github/workflows/) | [6-hour news, daily stack, weekly baseline syncs, and GitHub Pages deploy](.github/workflows/README.md) |
| [`data/`](data/) | [Last-good caches, `curated.json`, `forecasts.json`, and daily PIT snapshots](data/README.md) |
| [`public/`](public/) | Published datasets (`stack.json`, `atlas.json`, GeoJSONs), [`feed.xml`](public/feed.xml), and [`llms.txt`](public/llms.txt) |
| [`src/`](src/) | TypeScript UI, engraved world map engine (`src/map.ts`), analytics (`src/analytics.ts`), and shared design kit |
| [`tests/`](tests/) | [Automated pipeline, forecast-clock, math, guard, and kit tests (`67` tests)](tests/README.md) |
| [`CONTRIBUTING.md`](CONTRIBUTING.md) | Pull request workflow, source additions, and primary-source curation rules |
| [`CHANGELOG.md`](CHANGELOG.md) | Milestone history for continuous GitHub Pages releases |
| [`DESIGN.md`](DESIGN.md) | Visual tokens, engraved map conventions, and WCAG 2.2 AA quality bar |
| [`AGENTS.md`](AGENTS.md) | Metric definitions, source blind spots, and pre-release claim checks |

## License

- **Code:** [MIT License](LICENSE).
- **Aggregated Data:** Each upstream dataset in `public/data/` and `data/` retains its original license and attribution terms (see [Data Sources & Licensing Attribution](docs/ARCHITECTURE.md#data-sources--licensing-attribution)).
