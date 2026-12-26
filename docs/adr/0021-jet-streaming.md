# Jet streaming with a terminal reply

Status: accepted.

Workers AI streams server-sent events. The Worker converts them to newline-delimited JSON for browsers that send `stream: true`. The client shows text deltas provisionally and saves only the terminal answer. A proposal beginning with ACTION is held back until it is complete and validated by the same rules as the JSON response. The browser still validates the action and current map before execution. Earlier clients can continue using JSON.

A model may be replaced before it produces visible text. Once text appears, a failed stream ends that answer instead of mixing two models. The stop button aborts the client request and clears the draft; the Worker cancels its reader where possible. A provider may still charge inference against its free allowance after cancellation.

The protocol keeps the existing free Worker and lookup flow. No new service or SDK is needed.

Production compatibility: Mistral Small's streaming endpoint was observed to omit digit tokens (including METAR times, wind and pressure), while its JSON endpoint returned them intact. The preferred model therefore returns a complete LLM answer through the same terminal NDJSON protocol; compatible fallback models may still stream. Re-enable primary streaming only after a live numeric regression test passes.
