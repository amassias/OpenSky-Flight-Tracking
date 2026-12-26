# Jet streaming and optional map layers

The browser can display model tokens as they arrive, without persisting an incomplete response. The Worker keeps command proposals private until validation, caps streamed request bodies and supplies explicit METAR wind direction ranges and gust speeds.

The entry bundle grew to 95.0 kB gzip in 3.0.1. Deferring the optional satellite, relief/cloud, density, airport-surface and terrain components brings it to 92.1 kB gzip (about 3.1% less). This is a bundle measurement, not a measured improvement in LCP. The default map remains eager.

Use `node scripts/measure-browser.mjs` to sample LCP, observed interaction duration and frame rate on a cold browser session. The manually dispatched "Measure browser performance" workflow runs the same script against production. It uses synthetic browser interactions and does not measure field INP or real-user percentiles.

Use `node scripts/evaluate-jet.mjs` for six live model fixtures; `--offset 6` selects the next batch. It uses fictional or fixed historical observations, checks required facts and reports token arrival and full answer timing. Review the generated prose separately. The free rate limit permits six requests per minute; do not loop through the cases without respecting it.
