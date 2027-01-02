# Contributing to AI Power Atlas

Contributions that add verified open sources, fix data edge cases, or improve accessibility and clarity are welcome.

> Note: `AGENTS.md`'s `"Ask the owner before pushing"` rule applies only to direct commits to `main`. External contributors should always fork the repository and open a pull request.

## Pull Request Workflow

1. Fork `amir-h-rassafi/ai-power-atlas` and create a feature branch from `main`.
2. Read [AGENTS.md](AGENTS.md) (metric rules, source blind spots, and pre-release claim checks) and [DESIGN.md](DESIGN.md) before editing numbers, headlines, or visual components.
3. Keep changes focused and verify locally before opening a PR:

```bash
python3 -m unittest discover tests -v
npm run build
```

*(Note: `package.json` is marked `"private": true` intentionally — this repository is a static web application and automated open-data pipeline rather than a published npm library.)*

## Adding a New Open Source

1. Add a minimal-column fetcher to `scripts/stack_sources.py` and register it in both `SOURCES` (display name, primary URL, upstream license) and `ABOUT` (description, update cadence, target pages rendered on `#how`).
2. Derive the series or headline in `scripts/build_stack.py` or `scripts/market.py`, add any new key metrics to `watched()`, and document coverage/blind spots in `AGENTS.md`.
3. Render the metric in `src/stack/` and add unit tests in `tests/`.

## Updating Hand-Reviewed Facts (`data/stack/curated.json`)

- Open the primary publisher URL directly to verify every number, unit, and date — never rely on search snippets.
- Every block must carry `asOf`, `reviewBy`, `source`, and `url`.
- Run the 4-question claim check in [AGENTS.md](AGENTS.md) so chart labels, scopes, and caveats match the headline.
