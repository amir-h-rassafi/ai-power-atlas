# Tests

Run all checks locally using Python 3.12 standard library only (zero extra packages needed):

```bash
python3 -m unittest discover tests -v
```

Currently **67 tests** across three suites run before every data commit and every GitHub Pages deployment:

| File | Tests | What It Verifies |
| :--- | ---: | :--- |
| [`test_pipeline.py`](test_pipeline.py) | 19 | Feed date parsing (`event_ts` vs. scrape clock), first-seen timestamp retention across runs, whole-word place matching, table shrinkage/empty-cache refusal, published artifact completeness, automatic survey-period detection |
| [`test_stack.py`](test_stack.py) | 28 | Compound growth math, uncounted designer overlap checks against Epoch AI, fallback-cache handling, design-kit CSS token/hex enforcement, regional splits, forecast-clock invariants (`+3` to `+1500` days), `#how` source explanations |
| [`test_guards.py`](test_guards.py) | 20 | HTTP retry vs. 4xx/large-file behavior (`net.py`), weekly baseline recovery via daily jobs, campus geocoding precision & street-name traps, claim-vs-chart scope alignment, plausibility ranges (`watched` / `concerns`), table drop guards (`kept >= 80%`) |
