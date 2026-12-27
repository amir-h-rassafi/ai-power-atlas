# Design System v2.0: Obsidian & Paper Editorial Atlas

A calm, editorial geospatial instrument designed around the **5-Second Rule**: any reader immediately sees *where* AI power sits or shifted, *why* (physical compute, energy, policy, model leaps, or population adoption), and *which primary source proves it* — with **zero color collisions** between demographic adoption and physical hardware clusters.

## 1. Dual Theme Architecture

### Orbital Obsidian (`[data-theme="dark"]` — Default)
| Role | Hex / Value | Usage |
| :--- | :--- | :--- |
| Deep Space / Ocean | `#060a10` / `#0a1524` | Orbital canvas with subtle indigo horizon glow |
| Landmass Base | `#0f1a2b` | Polygons without GenAI diffusion data |
| Frosted Chrome | `rgba(11, 17, 26, 0.86)` | Top command bar, telemetry ribbon, insight drawer, timeline bar |
| Elevated Card | `#121c2a` | Shift cards, watchlist theses, asset nodes |
| Hairline Border | `rgba(148, 163, 184, 0.14)` | Subtle 1px dividers |
| Text Primary / Muted | `#f1f5f9` / `#94a3b8` | Editorial serif & sans ink vs secondary telemetry |

### Editorial Paper (`[data-theme="light"]` — Financial Times Palette)
| Role | Hex / Value | Usage |
| :--- | :--- | :--- |
| Ocean / Backdrop | `#dce4ef` | Soft cartographic sea |
| Unshaded Land | `#edeae2` | Warm archival paper landmass |
| Frosted Chrome | `rgba(245, 242, 235, 0.92)` | Warm ivory header, ribbon, drawer & timeline |
| Surface Card | `#ffffff` | Crisp editorial cards |
| Hairline Border | `#e6e1d6` | Warm paper hairlines |
| Text Primary / Muted | `#111827` / `#4b5563` | Editorial black ink & slate |

## 2. Zero-Collision Semantic Color System

- **Country Population Adoption Choropleth (Cool Cobalt → Ice-Cyan ramp):**
  - Obsidian: `#0f1a2b` → `#162944` → `#1d4ed8` → `#0284c7` → `#38bdf8` → `#7dd3fc`
  - Paper: `#edeae2` → `#dbeafe` → `#93c5fd` → `#3b82f6` → `#1d4ed8` → `#1e3a8a`
- **Compute Night-Lights (MW-scaled):** Warm **Amber-Gold** (`#f59e0b` outer glow halo + `#fef3c7` bright core) so 101 data centers shine unmistakably over blue country fills.
- **Nuclear & Grid Anchors:** Emerald (`#10b981`).
- **Foundries, EUV & Sovereign Chokepoints:** Soft Violet (`#c084fc`).
- **Supply-Chain Corridors:** Curved great-circle arcs (`rgba(251, 191, 36, 0.45)` dark / `rgba(14, 116, 144, 0.42)` light).
- **Live 7d Shifts:** Coral-Rose pulse rings (`#fb7185`).

## 3. Typography & Telemetry Rules
- **Display Serif (`Instrument Serif`):** Editorial headlines, Divergence thesis, and selected Country/Asset titles.
- **UI Sans (`Inter`):** Navigation, descriptions, controls (`tabular-nums` everywhere).
- **Telemetry Mono (`JetBrains Mono`):** Horizon-culled globe hub callouts, `%`, `GW`, `H100e`, stock tickers, ISO codes, and PIT timestamps.
