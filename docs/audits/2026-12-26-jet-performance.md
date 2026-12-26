# Jet and map performance, 2026-12-26

Synthetic benchmark with 10,000 aircraft, same machine and fixture before and after the change.

| Operation | Before (mean ms) | After (mean ms) | Change |
| --- | ---: | ---: | ---: |
| Filter and sort Jet search | 9.4883 | 4.4406 | -53.2% |
| Summarise traffic for model | 0.5226 | 0.3547 | -32.1% |

Reproduce the current benchmark with `npx vitest bench --run src/features/jet/performance.bench.ts`.
These are local CPU timings, not Core Web Vitals or end-to-end inference measurements.

The retrieval regression corpus checks 200 French and English weather questions, including 40 comparisons. It verifies the place and required data feed, not the live model's prose. Worker tests separately check prompt inputs, limits, fallback and response validation.

Changes: parallel weather fetching for comparisons, shared React Query airport caches, explicit flight lookup, longer bounded conversation context, cancellation, fewer allocations during map and search filtering, cached emergency identifiers, and idle loading of the flight panel. No new dependency or paid service.

Remaining validation: production model quality and latency across topics and real-device LCP, INP and map frame times. Streaming requires a protocol that preserves the action and lookup validation boundary.
