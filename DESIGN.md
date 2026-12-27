# Design System: AI Power Atlas

**Editorial Geospatial Intelligence** — calm, authoritative visual hierarchy designed around the 5-Second Rule: any reader can immediately see *where* AI power sits or shifted, *why* (compute, energy, policy, models, or population adoption), and *which primary source proves it*.

## 1. Visual Themes

### Orbital Obsidian (Default Dark Mode — `[data-theme="dark"]`)
| Role | Hex / Value | Usage |
| :--- | :--- | :--- |
| Space & Ocean | `#0b0f14` | Globe backdrop & deep ocean canvas |
| Landmass Base | `#131922` | Unselected country polygons |
| Glass Drawer / Bar | `rgba(17, 24, 34, 0.88)` | Top command bar, right insight drawer, bottom timeline |
| Elevated Card | `#17202c` | Asset rows, country cards, metric boxes |
| Hairline Border | `rgba(148, 163, 184, 0.16)` | 1px subtle panel & row dividers |
| Text Primary | `#f1f5f9` | Headlines, country names, numeric heroes |
| Text Muted | `#94a3b8` | Explanations, timestamps, units |

### Editorial Atlas (Light Mode — `[data-theme="light"]`)
| Role | Hex / Value | Usage |
| :--- | :--- | :--- |
| Canvas / Ocean | `#e9eff5` | Crisp cartographic ocean |
| Landmass Base | `#ffffff` | Neutral cartographic landmasses |
| Glass Drawer / Bar | `rgba(255, 255, 255, 0.92)` | Top bar, drawers, bottom timeline |
| Elevated Card | `#f8fafc` | Asset cards, metric boxes |
| Hairline Border | `#e2e8f0` | Crisp 1px panel dividers |
| Text Primary | `#0f172a` | Headlines, metric heroes |
| Text Muted | `#475569` | Body descriptions, metadata |

## 2. Disciplined Semantic Accents (Zero Rainbow Scales)

- **Population AI Adoption Choropleth (Sequential Deep-Teal → Electric Cyan ramp):**
  - `< 10%`: `#16222f` (dark) / `#dbeafe` (light)
  - `10–25%`: `#164e63` (dark) / `#93c5fd` (light)
  - `25–40%`: `#0e7490` (dark) / `#38bdf8` (light)
  - `40–55%`: `#06b6d4` (dark) / `#0284c7` (light)
  - `55%+`: `#22d3ee` (dark) / `#0369a1` (light)
- **5 AI Power Drivers (Pin & Pill Accents):**
  - `Compute & Infra`: `#38bdf8` (Sky Cyan)
  - `Energy & Grid`: `#34d399` (Emerald)
  - `Model & Research`: `#a78bfa` (Soft Violet)
  - `Strategic Policy`: `#fb923c` (Amber)
  - `Trending Use Cases` / Adoption: `#f472b6` (Rose)

## 3. Typography & Hierarchy
- **UI Sans:** `Inter, system-ui, -apple-system, sans-serif` (`font-variant-numeric: tabular-nums` on every metric, percentage, MW figure, and date).
- **Mono Telemetry:** `'JetBrains Mono', ui-monospace, monospace` for ISO codes, coordinates, H100e counts, and timestamps.

## 4. Spatial 4-Zone Instrument Layout (`100vh` Zero-Scroll Viewport)
1. **Top Command Bar (`56px`):** Brand mark, 5 Power Driver filter pills + Choropleth mode toggle (`AI Adoption %` vs `Tracked Compute`), `/` quick-jump search (`Ctrl/Cmd+K` or `/`), Light/Dark theme switch, and live sync timestamp.
2. **Full-Viewport 3D MapLibre Globe:** Smooth projection (`globe` view), `map.addLayer(..., beforeId)` strictly inserting choropleths and pins *below* cartographic city/country labels, floating bottom-left compact legend.
3. **Right Collapsible Insight Drawer (`410px` desktop):** Three clean views — `Brief` (cited daily shifts + adoption vs compute leaderboard), `Profile` (selected Country or Asset deep-dive with 4-quarter SVG adoption sparkline + 5-pillar power bars + local assets), and `Assets` (searchable strategic assets + structural market watchlist).
4. **Bottom-Docked NASA Worldview Timeline Bar (`64px`):** Isolated bottom row playing across quarterly AI Adoption snapshots (`H1 2025` → `H2 2025` → `Q1 2026` → `Q2 2026`) with Play/Pause and live globe choropleth transitions.
