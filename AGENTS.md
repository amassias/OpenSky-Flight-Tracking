# Working on SkyTrace

Read [CONTEXT.md](CONTEXT.md) for vocabulary, [PRODUCT.md](PRODUCT.md) and [DESIGN.md](DESIGN.md) for intent, [GitHub Issues](https://github.com/amassias/OpenSky-Flight-Tracking/issues) for open work and [docs/adr](docs/adr) for decisions already made.

Read [docs/REPOSITORY.md](docs/REPOSITORY.md) before moving files or changing entry points, imports, asset paths or catalogue generators.

Open work is tracked only in GitHub Issues. [docs/FEATURE_BACKLOG.md](docs/FEATURE_BACKLOG.md) records feature ideas and what was delivered; [docs/BACKLOG.md](docs/BACKLOG.md) is a pointer to the archive. Neither is a task queue.

## Feedback loop (run before every commit)

```bash
npm run check                 # eslint, vitest, tsc + vite build
python3 -m pytest -q          # server, catalogue and enrichment
npx playwright test --project=chromium   # when the UI changed
```

## Rules

- Write the failing test first for behaviour changes; fix flaky tests, never retry them away.
- Prefer deep modules: small interfaces, logic behind them. The largest files are `src/features/map/components/FlightMap.tsx` (camera, layers, live fetching and status), `src/app/App.tsx` and `backend/api_client.py`; when you change one, move what you touch into its own module rather than growing it.
- Do not add a dependency without a measured reason in the commit message.
- Keep labels honest: source and age on every data point.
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
