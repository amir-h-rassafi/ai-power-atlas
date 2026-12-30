# Notes for AI maintainers

Read this first. It holds what the code cannot tell you: what the numbers mean, where they mislead, and the rules for changing them. Then read [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) (data flow, sources, pages) and [DESIGN.md](DESIGN.md) (visual rules).

## Commands

```bash
python3 scripts/build_stack.py            # rebuild public/data/stack.json from live sources (--offline uses the cache)
python3 scripts/run_pipeline.py --mode full   # rebuild the map, campuses and news
python3 -m unittest discover tests        # must pass before any commit
npm run build                             # type check and build
python3 scripts/export_html.py            # self-contained copies in local/ (after the build)
```

A push to `main` deploys the public site. Ask the owner before pushing. Commit messages and files carry no AI attribution lines.

## Rules for numbers

1. **Never fill a gap with a guess.** Show "Not in the source", or list the item in words with its status.
2. **Name what a share is a share of.** "66% of AI compute" is wrong if only six designers are counted.
3. **Every hand-entered fact** lives in `data/stack/curated.json` with `asOf`, `reviewBy`, `source` and `url`. Open the page and check it before adding it; search summaries are not a source.
4. **Separate running, planned and in design.** A press release is not a deployment.
5. **Headlines are computed** in `scripts/market.py` and `scripts/build_stack.py`. Change the rule there, never the text in the page.
6. **Do not mix units:** IT power with facility power, revenue with run rate, downloads with users, shares by units with shares by compute.
7. When a source starts or stops covering something, update the chart note, the glossary and this file together.

## Dates and forecasts

Epoch AI dates campus steps that have not happened yet, and its own "current power" follows those dates. So a date that has passed is **not** proof that anything is running.

- `scripts/forecasts.py` keeps every step we saw while it was still ahead in `data/stack/forecasts.json`. When its date passes it becomes "due, not confirmed" and is not counted, until Epoch changes that step or records a later one. Never delete that file or edit it by hand.
- Limit: the record starts on 2026-12-28. Steps dated before then count as running because the source says so, and some of those were estimates too.
- A test moves the clock 3, 30, 365 and 1,500 days ahead with the same data. Running capacity must not change. Apply the same test to any new series that contains future dates.

## Claim check, before each release

Tests cover code and totals. They cannot tell whether a sentence is true. Read every headline with its chart and ask:

1. Does the chart show the same measure, from the same source and period, as the sentence?
2. Is it an estimate, a plan or a single company's view? Then the sentence must say so.
3. Would it still be true if the data stayed the same and the date moved on?
4. Open at least one campus, one country and one company profile, and read all the text, not only the numbers.

## What each source leaves out

| Chart | What it counts | What it misses |
| :--- | :--- | :--- |
| Designer to owner (`#chips`) | Nvidia, Google, AMD, Amazon, Huawei, Cambricon (Epoch AI) | Microsoft Maia, Meta MTIA, OpenAI, Alibaba, Baidu, Hygon and others. They are in the `designers` section of `curated.json`, by status and without a size. A test fails if one is also counted by Epoch: then remove it from `designers`. |
| Compute each lab can use | Five labs (Epoch AI) | Every other lab |
| Chips by country | One running total since 2022 | History, Taiwan, and a split of the European Union |
| What developers install (`#build`) | npm and PyPI installs, listed in `TOOLS` in `scripts/stack_sources.py` | Go, Java, direct web calls, cloud kits. OpenAI's kit also calls other companies' models. Installs include automated builds. |
| AI use by country | Microsoft's estimate from its own usage data | Weak in China, Russia and Iran. It is not a survey. |
| What a frontier model is used for (`#use`) | Claude only | Every other model |
| Enterprise model spending | A survey by Menlo Ventures | Menlo invests in Anthropic; the page says so |
| News | Named feeds and US rules | Other languages and most local press. A feed that covers more than AI must name an AI topic. |
| AI campuses | The largest sites Epoch tracks | Smaller sites. Plans beyond two years are incomplete, so later years look flat. |
| Startup fields | Y Combinator only | The wider market |

## Mistakes already made here

- **One language stood for all developers.** The tools chart counted only npm, which put Anthropic ahead. With PyPI added, OpenAI leads. Always ask who a source cannot see.
- **Growth from noisy counts.** PyPI installs of nearly every package fell together in autumn 2026. That is automated traffic, so the chart shows size only.
- **A partial list looked complete.** The flow chart did not say it covered six designers.
- **An estimate read like a count.** Say "Microsoft estimates" for AI use.
- **IT and facility power were mixed.** The map uses IT power; the layers and share charts use facility power.
- **News carried the time of the scrape.** Feed tags are lowercased, so look up `pubdate`.
- **Bursts get refused.** npm answered 429 when asked for many packages at once, and the build quietly used its cached copy. Use `get_paced` for per-item calls, and read the `cached:` list the build prints.
- **Plans turned into facts.** 56 of 101 campus profiles took their status from a future entry, and capacity was about to jump 2 GW on 31 December 2026 because ten steps share that date.
- **A chart did not show its headline.** Company spending (Menlo) was drawn with OpenAI and Anthropic revenue.
- **Fixed text posed as data.** Every campus showed the same made-up power source and cooling type. A value that is identical everywhere is a warning sign.
- **Street names moved campuses.** "S Lincoln Ave, Vineland, New Jersey" was drawn in Lincoln, Nebraska. Places now match whole words and the US state. When a run lists "Campuses without a town", add them to `EPOCH_PLACE_OVERRIDES`.
- **A lost digit would have been published.** Only layer totals were compared between builds. Add any new key figure to `watched` in `scripts/build_stack.py`, with room for a normal new quarter (compute +25%, task length +45%).
- **A failed source was shown as live.** Microsoft's status was fixed text. Status and dates must come from the fetch itself.
- **Estimates counted as sightings.** Over half of the running campus power has a status that Epoch words as an expectation. `estimated()` in `scripts/forecasts.py` finds them and every total says so. Keep that share next to any new total.
- **Hand-picked sites had invented figures.** Power, cost and cooling of 14 plants and factories had no source and were removed. A test keeps them out.
- **A quarter was named in code.** Microsoft's file and columns are now found by pattern (`scripts/periods.py`, `src/quarters.ts`). Use `adoption_latest` for "now"; never name a quarter.
- **"Undisclosed" ranked as the third largest owner.** It is ten unrelated sites. Unknowns go in a note, never in a ranking.
- **Several sizes of one model filled the top 50.** Now one per lab and release day, and joint models are split.
- **Growth from tiny counts.** "Fewer startups build sales AI" rested on 14 companies becoming 8. A field needs `MIN_STARTUPS` in the earlier year to make a headline.
- **One growth rate looked like a fact.** The electricity finding gave one date; the pace of the last year and the longer average differ by about a year, so both are shown.
- **Compressed feeds vanished.** DeepMind's server sometimes sends gzip without being asked, and the feed then failed to parse.
- **Scores had no source.** Country scores were removed. Do not bring them back.

## Known problems, not fixed yet

- The text in `COUNTRY_PROFILES` (bottleneck, programmes, notes) and the notes and stages of `STRATEGIC_NON_DC_ASSETS` are written by hand without a source. They hold no figures; keep it that way.
- A story is placed by the first place in its title. "Company X of France buys Y in Texas" lands in France; the other places are in `countries`.
- First-seen times of stories begin on 2026-12-27, when daily snapshots started.
- Epoch gives no reason for a "likely" or "speculative" owner. We repeat the word and still count the power for that owner; the chart note says how much.

## Review by hand

The build prints `curated due for review`. In-house chips change fastest: check `designers` every quarter. Next check: has OpenAI's Jalapeño chip been confirmed in use, and does Epoch AI now estimate Microsoft or Meta chips?
