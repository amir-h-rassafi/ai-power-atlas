# Design kit: an engraved atlas

One idea runs through every page: **ink on a map. Colour says who; the thickness of the engraved line says how much.** See it live in `kit.html`, which imports the same files as the site and so cannot drift from it.

| File | What it gives you |
| :--- | :--- |
| `src/kit.css` | Colours, type, side menu, controls, hover card, callouts, key, and the texture as `.weave-1` to `.weave-5`. **The only file that defines a colour.** |
| `src/engrave.ts` | The texture for canvas and SVG: engraved lines, coast ripples, and SVG fills (`url(#weave-us)`) |
| `src/map.ts` | `createMap()`: the world map with zoom, hover, marks, threads and callouts. Give it a `Scene`; it knows nothing about the data |
| `src/kit.ts` | Side menu, theme switch, and `token()` to read a colour from code |

## Inks
The map is a dark stage in both themes, and every part of the world has its own vivid ink. The page around it stays quiet, so the map is seen first.

| Part of the world | Token | On the map |
| :--- | :--- | :--- |
| United States | `--us` | coral |
| China | `--china` | gold |
| Europe | `--europe` | sky |
| Asia-Pacific | `--asia` | mint |
| Middle East | `--mideast` | pink |
| Rest of the Americas | `--americas` | lilac |
| Africa | `--africa` | sand |

`src/regions.ts` says which country belongs where. Seven inks are too many to tell apart by colour alone for colour-blind readers, so place, the country card and labels always carry the name too. Charts below the map use only coral, gold and neutral teal.

Put anything that belongs on the map inside `.stage`: it swaps the page tokens for the stage's own. Page tokens are `--bg`, `--surface`, `--raised`, `--text`, `--muted`, `--line`; pace is `--ahead` and `--behind`; rankings are `--lead` and `--n1` to `--n4`.

After changing a colour, check text at 4.5:1 and shapes at 3:1 in both themes.

## Guide
First-time visitors are offered a one-minute tour (`src/stack/tour.ts`). It flies the map to six places, shows one number at each, then asks what brings them here and links to the matching page. On phones the invitation is the button at the top, not a card. It never starts by itself, can be skipped at any stop, is offered once, and stays available from "Take the tour". Every number is read from the data; a stop whose figure is missing is left out. People who ask their system for less motion get no flight.

## Theme and GitHub icon
Pages open in dark mode; a reader's own choice is remembered. The GitHub icon sits beside the theme switch on every page (`repoLink()` in `src/kit.ts`). A small coral star on its corner invites a star; it turns once after loading and never loops.

## Texture
- **Solid means counted. Engraved means the remainder, a projection, or an amount on the map.**
- Words never sit on the texture.
- Lines run unbroken across borders; only their thickness changes. Bare land means no data.
- No gradients and no shadows. The texture is the only ornament.

## Page
- **The map comes first on every page** except the data tables: the answer as the title, the map that shows it, a key, then the evidence in cards.
- Each page has its own scene in `src/stack/stage.ts`. Changing page re-inks the same map.
- Up to five callouts, placed on open sea where they fit, each linking to its evidence.
- Marks differ by shape as well as colour: disc for a campus, diamond for a chip supply site, ring for a power site, brass disc for news.
- A triangle is a known cluster that is not a tracked campus. A dashed ring is an announced size. A diamond on `#robots` is a robot maker.
- The time control (`src/stack/time.ts`) stops only on dates the source has. Its rail is solid for dates that have happened and engraved for announced ones. It never invents values between dates.
- `#how` shows the path from source to page and `#glossary` explains the terms. A new source or term goes there too.
- Anything on the map can also be reached without it: country search, a country card, and the cards below.

## Type and controls
Bricolage Grotesque for headings (20 to 40px), Inter for everything else (15px, nothing under 12px). Sentence case, tabular figures. Corners are 6px. Fields and zoom buttons are at least 40px high. Motion lasts half a second and switches off when the reader asks for reduced motion.

## Quality bar
Check these before a release, on every page, in both themes:
- WCAG 2.2 AA: no violations in axe-core, and the whole page usable by keyboard with a visible focus ring.
- Lighthouse on the built site: accessibility and best practices at 100, layout shift under 0.1, largest paint under 2.5 s.
- Touch targets on phones at least 44px high. Changing page moves focus to the new heading, so screen readers hear it.
- Broken data: with any one part of the data missing, the page and map still open and only the affected section says its figures are missing.
- Chrome, Firefox and Safari's engine; widths from 320px up with no sideways scroll.

## Charts
- Split bars for shares by country, a flow chart for who owns the chips, ring-to-dot rows for change, circles for two measures at once, indexed log lines for pace.
- Every chart names its source, says what it leaves out, and has labels or a table that replace colour.
- Never use two y-axes. Bars that show a percentage run to 100.
