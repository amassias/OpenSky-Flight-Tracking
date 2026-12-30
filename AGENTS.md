# Working on SkyTrace

Read [ARCHITECTURE.md](ARCHITECTURE.md) for how the parts fit, [CONTEXT.md](CONTEXT.md) for vocabulary, [PRODUCT.md](PRODUCT.md) and [DESIGN.md](DESIGN.md) for intent, [GitHub Issues](https://github.com/amassias/OpenSky-Flight-Tracking/issues) for open work and [docs/adr](docs/adr) for decisions already made.

Read [docs/REPOSITORY.md](docs/REPOSITORY.md) before moving files or changing entry points, imports, asset paths or catalogue generators.

Open work is tracked only in GitHub Issues. [docs/FEATURE_BACKLOG.md](docs/FEATURE_BACKLOG.md) records feature ideas and what was delivered; [docs/BACKLOG.md](docs/BACKLOG.md) is a pointer to the archive. Neither is a task queue.

## Where to change what

| Task | Start at |
| --- | --- |
| Map, markers, layers, live merging | `src/features/map/` (layer order: `src/features/map/mapLayers.ts`) |
| Flight detail panel | `src/features/flights/` |
| Airport boards and weather | `src/features/airports/`, `backend/airport_live.py` |
| Weather layers and panel | `src/features/weather/` (sections: `weatherCatalogue.ts`), `backend/weather.py` |
| Bottom bar and its panels | `src/features/map/components/MapDock.tsx`, `src/features/widgets/` |
| Alerts and watchlist | `src/features/alerts/` |
| Page assembly, URL state, traffic panel | `src/app/` |
| An API endpoint | `backend/api_handlers.py`, then `API_ROUTES` in `backend/server.py`, a route in `api/index.py` and a rewrite in `vercel.json` |
| Visible text | `src/shared/i18n.ts` and `src/shared/i18n.fr.ts` (the compiler requires both). Jet's own text is in `src/features/jet/text.ts`, loaded with its panel |

## Feedback loop (run before every commit)

```bash
npm run verify                           # lint, vitest, build, bundle size, pytest
npx playwright test --project=chromium   # when the UI changed
```

One test file: `npx vitest run src/shared/api.test.ts` or `python3 -m pytest tests/test_server.py -q`.

## Traps

- A push to `main` deploys production. The `data/global-snapshot` branch is machine-written and must not create deployments.
- The index bundle has a size budget (`scripts/check-bundle-size.mjs`): load heavy or rare code on demand.
- The service worker keeps the app shell: a fresh deploy may need a reload before it shows.
- Tests import some names from `backend.server`; keep the re-exports when moving code.

## Rules

- Write the failing test first for behaviour changes; fix flaky tests, never retry them away.
- Prefer deep modules: small interfaces, logic behind them. Large modules include `src/features/map/components/FlightMap.tsx` (camera, layers, live fetching and status), `src/app/App.tsx` and `backend/api_client.py`; when you change one, move what you touch into its own module rather than growing it.
- Do not add a dependency without a measured reason in the commit message.
- Keep labels honest: name the source of data, and never show an old or estimated value as current. Show an age only when the data is late (docs/adr/0011).
- After a major change (new feature, new data source, changed setup, command, environment variable, default language or deployment), check that `README.md` is still accurate and update it in the same commit. Write it plainly: no bold labels, no filler, no closing slogans (use the humanizer skill).
- When you change how Jet answers, its models or providers, a data source, a Worker or a published file, update `docs/architecture.drawio` and `ARCHITECTURE.md` in the same commit, without being asked. Render the changed views to check them. `tests/test_docs.py` fails when a model, provider, Worker or published file is missing from the diagram; it cannot see a changed behaviour.
- When a user-visible change or a batch of fixes ships to `main`, cut a GitHub Release (`gh release create vX.Y.Z --generate-notes`). Bump the version in `package.json` and `package-lock.json` before shipping, then tag the shipped commit on `main` and publish the release with generated notes and a short summary.
- Record a decision in `docs/adr/` when it is hard to reverse, surprising, or the result of a real trade-off.

## Agent skills

### Issue tracker

Issues and specs live in GitHub Issues for `amassias/OpenSky-Flight-Tracking`.
See `docs/agents/issue-tracker.md`.

### Triage labels

Use the five default triage labels.
See `docs/agents/triage-labels.md`.

### Domain docs

Single-context layout: root glossary and `docs/adr/`.
See `docs/agents/domain.md`.
