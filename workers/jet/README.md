# Jet on Workers Free

SkyTrace runs the map commands in the browser. When the visitor allows online AI, the browser prefers the Worker for explanations and factual answers. Local searches and map commands can run without inference. The app displays the response as plain text, progressively over NDJSON when the browser requests streaming. A terminal frame carries the completed answer or validated action. A partial response is never saved as completed. The model never acts by itself: see the last paragraph.

## Deploying a copy

1. Check the Cloudflare account's subscriptions. Use Workers Free only. Workers Paid bills overages. Do not deploy on an unknown plan or upgrade the account while this Worker is enabled.
2. Set the exact browser origins in worker.mjs. The development ports are 4173, 5173 and 5187. Preview URLs and other hosts run locally without model access.
3. Run `node --test worker.test.mjs` from this folder. With an authenticated Wrangler installation, run `wrangler deploy`. The AI binding uses no client key.
4. If the hostname changes, update the URL in src/features/jet/askModel.ts, the connect-src entry in vercel.json and the mocked endpoint in e2e/jet.spec.ts. Test a free-form question and a local filter separately.

With `lookup: true`, the Worker may request airport conditions, arrivals, departures or both boards. The browser validates the requested airport and feed, then sends one additional request with actions and lookups disabled. Both calls count against the rate limit. Conditions may include a raw METAR, a TAF, station metadata, runway details and radio frequencies. Flight operations include gates and delays only when the flight matches.

## Model availability

Jet tries Mistral Small 3.1, then Llama 3.3 70B, then Llama 4 Scout. An unavailable model, an empty reply or a five-second timeout triggers the next attempt. An earlier timed-out job may still consume neurons. No retry follows a known quota, throttle, billing or safety refusal. All three models use the same free Cloudflare allowance. A Cloudflare outage leaves only local commands available.

## Quotas and data

The [free allocation](https://developers.cloudflare.com/workers-ai/platform/pricing/) is shared across the account. Request capacity depends on token counts. The Worker limits a client IP to six requests per minute per Cloudflare location. The origin check limits browser access, not direct HTTP clients. Neither measure guarantees quota availability.

The client sends a question of at most 600 characters, up to four previous exchanges and what is on screen: the selected flight, a summary of the visible aircraft and, for a question about the open airport, its weather and next scheduled or observed movements. A chart contributes at most twelve time and altitude pairs. The airport is the open one, or the one the question names. The Worker adds at most two facts about SkyTrace and two aircraft from knowledge.mjs, chosen by keyword; update them when a feature changes. A longer prompt uses more of the free allowance per question. Jet does not append GPS coordinates or a screenshot. Visitors can still type sensitive information, so avoid personal data. The browser stores chats in IndexedDB until deleted. The client sends at most four exchanges from the past 30 minutes and omits failure notices. The browser remembers the cloud preference. See [Cloudflare data usage](https://developers.cloudflare.com/workers-ai/platform/data-usage/).

On a recognized daily quota response the current tab stops calling until midnight UTC. A refused question costs only itself; other failures cause a one-minute pause. Local commands remain available. Disable the Worker to stop remote inference for everyone. No paid fallback is configured.

A page that also sends `data: true` may receive a `trip`, `aircraft` or `emergencies` action, which the page answers from the SkyTrace API (docs/adr/0021). Deploy the Worker after the web app or before it: each side ignores what it does not know.

A page that sends `can: "act"` may receive `{ action }` instead of `{ answer }`. With `search: true` as well, the action can be a search of the visible aircraft (docs/adr/0020). The Worker only checks that the reply is a single JSON action; the page validates its content (`src/features/jet/actions.ts` and `criteria.ts`) before changing anything. Requests must fit 6,000 JSON characters and 8,192 bytes.
