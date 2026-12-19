# 0012. Keep a rolling position history for current flight traces

Status: accepted

## Context

The public trace providers may answer Vercel with a web page or refuse its
network. OpenSky tracks can time out from the same environment. The scheduled
world snapshot already collects actual position fixes without a new API call.

## Decision

- Keep 75 minutes of fixes in 16 JSON files keyed by the last ICAO24 digit.
  The publisher samples reported positions at least three and a half minutes apart when
  available, while allowing closer samples around a callsign or ground-state
  change. Actual spacing depends on publication and reception. Anonymous
  publication runs about every 15 minutes within its existing OpenSky quota.
- Round coordinates to four decimal places, altitude to whole metres and heading
  to whole degrees. Cap each file at 768 KiB and retain the freshest aircraft
  when a file reaches that limit. The current snapshot file keeps its format
  and size. Publish both in one replacement commit on the data branch, with
  a lease to protect against concurrent updates.
- In production, try TheAirTraffic and its existing relay, then OpenSky and
  then the published history. Skip ADSB.lol for production trace requests
  while it blocks Vercel. The live ADSB.lol feed has its own policy. Pause
  failed trace providers for five minutes per server instance, then try
  them again. OpenSky's production track request uses a two-second timeout
  and a single attempt.
- Serve up to an hour of history for current flights, with at least two fixes
  for the same leg and a last fix within 15 minutes. Trim changes of callsign,
  takeoffs after a ground fix and reception gaps. Label the result as partial.
  The trail collected in the browser still covers whatever it has observed
  while waiting for a trace or when no trace is available.

## Consequences

The fallback needs two publications with distinct positions before it can draw a
trace. Coverage depends on the cadence, the quality of the reported fixes and
whether the aircraft appears in the world snapshot. Each lookup downloads only
the relevant history file, cached briefly in the server instance. The existing
publisher supplies the data without another polling job or a paid store.
