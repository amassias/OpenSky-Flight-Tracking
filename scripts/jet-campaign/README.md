# Jet campaign

500 single questions and 100 chats of 4 messages, typed into Jet in a real browser. `corpus.mjs` holds the cases, `evaluate.mjs` the scoring and `run.mjs` the runner.

```bash
node scripts/jet-campaign/run.mjs --offline --workers 2
```

Use --offline for local tests. It starts the Python airport catalogue, supplies eight synthetic aircraft and simulates unavailable external data. Model requests return a placeholder. These cases are scored separately. Use a fresh journal per build.

Without --offline, the model is still stubbed by default but the data APIs are live. Only --live enables the deployed Worker. Six POST attempts are shared across runs from this checkout in .cache/jet-live. A throttle stops further requests. Each request can use multiple provider attempts inside the Worker.

```bash
node scripts/jet-campaign/run.mjs --base https://opensky-flight-tracking.vercel.app
```

Without `--base` the runner starts Vite on 127.0.0.1:5187, with live data read from production.

| Option | Meaning |
| --- | --- |
| `--out FILE` | Result journal, one JSON line per message. Default `test-results/jet-campaign/results.jsonl`. |
| `--only REGEX` | Run the matching case ids. |
| `--reserve skip` or `only` | One case in five is held back while fixing. `skip` leaves them out, `only` runs them. |
| `--interval MS` | Delay between model calls. Default 11000, under the Worker's limit of six a minute. |
| `--aero-cap N` | Most FlightAware-backed reads. Past it they are answered "unavailable". Default 120. |
| `--providers` | Turns on "Allow other AI providers" in the test browser. |

Running the same command again resumes the journal: passed, failed and unscored messages are kept, blocked ones are tried again. After a quota refusal the runner stops calling the model.

`pass` and `fail` come from the written criteria. `unscored` means there is nothing to check automatically, so read the answer. `blocked` means a quota or the network stopped the message. Some cases depend on the traffic at the time of the run.
