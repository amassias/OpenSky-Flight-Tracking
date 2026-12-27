# Jet campaign

500 single questions and 100 chats of 4 messages, typed into Jet in a real browser. `corpus.mjs` holds the cases, `evaluate.mjs` the scoring and `run.mjs` the runner.

```bash
node scripts/jet-campaign/run.mjs --stub-model --workers 4
```

With `--stub-model` the Worker is never called: the run tests routing and local answers, and says nothing about the model. Without it, every model question goes to the deployed Worker and uses the free quota that visitors share.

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

Running the same command again resumes the journal: passed, failed and unscored messages are kept, blocked ones are tried again. After six quota refusals in a row the runner stops calling the model.

`pass` and `fail` come from the written criteria. `unscored` means there is nothing to check automatically, so read the answer. `blocked` means a quota or the network stopped the message. Some cases depend on the traffic at the time of the run.
