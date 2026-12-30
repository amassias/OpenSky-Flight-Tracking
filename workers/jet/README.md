# Jet on Workers Free

SkyTrace runs the map commands in the browser. When the visitor allows online AI, the browser prefers the Worker for explanations and factual answers. Local searches and map commands can run without inference. The app displays the response as plain text, progressively over NDJSON when the browser requests streaming. A terminal frame carries the completed answer or validated action. A partial response is never saved as completed, and a reply cut off by the token limit is not served as an answer. A question that only asks for an airport's codes or city is answered from the airport catalogue, without inference. The model never acts by itself: see the last paragraph.

## Deploying a copy

1. Check the Cloudflare account's subscriptions. Use Workers Free only. Workers Paid bills overages. Do not deploy on an unknown plan or upgrade the account while this Worker is enabled.
2. Set the exact browser origins in worker.mjs. The development ports are 4173, 5173 and 5187. Preview URLs and other hosts run locally without model access.
3. Run `node --test *.test.mjs` from this folder. With an authenticated Wrangler installation, run `wrangler deploy`. The AI binding uses no client key.
4. If the hostname changes, update the URL in src/features/jet/askModel.ts, the connect-src entry in vercel.json and the mocked endpoint in e2e/jet.spec.ts. Test a free-form question and a local filter separately.

With `lookup: true`, the Worker may request airport conditions, arrivals, departures or both boards. The browser validates the requested airport and feed, then sends one additional request with actions and lookups disabled. Both calls count against the rate limit. Conditions may include a raw METAR, a TAF, station metadata, runway details and radio frequencies. Flight operations include gates and delays only when the flight matches.

## Model availability

Jet tries Cloudflare Workers AI first. The first model is Gemma 4 26B, then gpt-oss-120b, then Llama 3.3 70B when one is unavailable. A typical question measured 23 neurons with Gemma and 81 with gpt-oss, out of 10,000 free per day. A known quota, throttle or authentication failure skips the remaining Cloudflare models. If the visitor has allowed other providers and a key is configured, Jet then tries Groq, SambaNova and a self-hosted Ollama server in that order. A safety refusal stops the chain. Jet never combines partial answers from different providers.

Each provider has its own limits. No provider guarantees continuous availability. If all attempts fail, the browser keeps its local commands and retries after a pause. An earlier timed-out Cloudflare job may still consume neurons.

## Optional providers

Use only accounts on a free plan with no paid usage enabled. The Worker does not create accounts or keys. Groq and SambaNova require API keys. Add them as Worker secrets from this directory, one at a time.

```bash
wrangler secret put GROQ_API_KEY
wrangler secret put SAMBANOVA_API_KEY
```

For Ollama, run a model on a server you control. The Worker needs a reachable HTTPS address and an authenticated reverse proxy that checks the bearer token. Keep the Ollama port private. A server on your computer’s loopback address cannot be reached by the deployed Worker. Ollama’s hosted cloud service can incur charges, so this integration uses a self-hosted server.

```bash
wrangler secret put OLLAMA_BASE_URL
wrangler secret put OLLAMA_MODEL
wrangler secret put OLLAMA_API_KEY
```

Enter the HTTPS base URL, the installed model name and the reverse proxy’s token when prompted. Keep keys out of source control. The browser only enables these providers after the visitor turns on “Allow other AI providers” in the Jet history. Test the configured provider and its free-plan status before using it with visitors’ data.

## Quotas and data

The [free allocation](https://developers.cloudflare.com/workers-ai/platform/pricing/) is shared across the account. Request capacity depends on token counts. The Worker limits a client IP to six requests per minute per Cloudflare location. The origin check limits browser access, not direct HTTP clients. Neither measure guarantees quota availability.

The client sends a question of at most 600 characters, up to four previous exchanges and what is on screen: the selected flight, a summary of the visible aircraft and, for a question about the open airport, its weather and next scheduled or observed movements. A chart contributes at most twelve time and altitude pairs. The airport is the open one, or the one the question names. The Worker adds at most two facts about SkyTrace and two aircraft from knowledge.mjs, chosen by keyword; update them when a feature changes. A longer prompt uses more of the free allowance per question. Jet does not append GPS coordinates or a screenshot. Visitors can still type sensitive information, so avoid personal data. The browser stores chats in IndexedDB until deleted. The client sends at most four exchanges from the past 30 minutes and omits failure notices. The browser remembers the cloud preference. See [Cloudflare data usage](https://developers.cloudflare.com/workers-ai/platform/data-usage/).

On a recognized Cloudflare daily quota response, a tab without other providers enabled waits until midnight UTC. With other providers enabled, an exhausted chain pauses for one minute before another attempt. A refused question costs only itself. Local commands remain available. Disable the Worker to stop remote inference for everyone.

A page that also sends `data: true` may receive a `trip`, `aircraft` or `emergencies` action, which the page answers from the SkyTrace API (docs/adr/0021). Deploy the Worker after the web app or before it: each side ignores what it does not know.

A page that sends `can: "act"` may receive `{ action }` instead of `{ answer }`. With `search: true` as well, the action can be a search of the visible aircraft (docs/adr/0020). The Worker only checks that the reply is a single JSON action; the page validates its content (`src/features/jet/actions.ts` and `criteria.ts`) before changing anything. Requests must fit 6,000 JSON characters and 8,192 bytes.
