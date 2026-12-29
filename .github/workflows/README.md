# GitHub Actions Workflows

| Workflow | Schedule / Trigger | Purpose |
| :--- | :--- | :--- |
| [`scrape-daily.yml`](scrape-daily.yml) | Every 6 hours (`0 */6 * * *`) | Refreshes AI, compute, energy, and Federal Register feeds → `public/data/atlas.json`, `public/feed.xml`, daily snapshot. Also retries a weekly baseline whose last fetch failed. |
| [`scrape-stack.yml`](scrape-stack.yml) | Daily `04:30 UTC` (`force` accepts every large move and smaller table in that run; check the warnings first) | Rebuilds the 22 stack sources → `public/data/stack.json`, `data/stack/cache/`, and `data/stack/history/`. |
| [`scrape-weekly.yml`](scrape-weekly.yml) | Sundays `03:00 UTC` | Re-syncs Microsoft AI Diffusion (147 economies) and Epoch AI Frontier Data Centers (101 campuses) + GeoJSON join. |
| [`deploy-pages.yml`](deploy-pages.yml) | On push to `main` & after scrape runs | Runs `unittest` suite, builds `dist/` via TypeScript + Vite, and publishes to GitHub Pages. |

- All data jobs share `concurrency.group: data-sync` (`cancel-in-progress: false`) so automated commits never race.
- GitHub Pages is the single deployment target and requires no runtime or hosting secrets.
