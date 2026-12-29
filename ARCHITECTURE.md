# How SkyTrace works

The editable [C4 diagram](docs/architecture.drawio) shows the system context, containers, live traffic, flight traces and Jet in five views. [CONTEXT.md](CONTEXT.md) defines the terms used here. [docs/REPOSITORY.md](docs/REPOSITORY.md) maps them to the code.

## Where it runs

| Component | Runtime | Responsibility |
| --- | --- | --- |
| Web app (`src/`) | React and MapLibre GL in the browser, served by Vercel | Map, flight details, airports and alerts. Requests to our API go through `src/shared/api.ts`. |
| API (`backend/`, `api/index.py`) | Python and FastAPI on Vercel | Normalises provider data and serves the bundled catalogues. The same handlers also run locally via `python3 -m backend.server`. |
| OpenSky proxy (`api/opensky-proxy.ts`) | Node.js on Vercel | Forwards OpenSky requests when the private proxy is configured. |
| Trace relay (`workers/trace-relay/`) | Cloudflare Worker | Retries TheAirTraffic on behalf of the Python API after an access refusal or a web page response. |
| Publisher and freshness check (`.github/workflows/global-snapshot.yml`) | GitHub Actions | Fetches OpenSky and replaces the commit on `data/global-snapshot`. Publishes every two to three minutes with OAuth or about 15 minutes in anonymous mode. Checks the production snapshot separately. |

Provider credentials are held by the server, worker or workflow.

## Jet

The [fifth C4 view](docs/architecture.drawio) follows a question from the React panel to the Cloudflare Worker. Jet sends up to four recent exchanges and selected observations when online AI is enabled. The browser resolves airport names and codes through the SkyTrace API. It shares conditions, schedules and board caches with the airport panel. Two named airports in a weather comparison are resolved and fetched in parallel. Explicit flight numbers are resolved against the live map and callsign API before route enrichment. The browser remembers the last airport and topic for follow-ups. A cancellation stops the current answer and prevents a late response from changing the map. METAR observations include the raw report, station, observation time and measurements. Forecasts are separate.

The Worker can request one additional airport lookup for conditions, arrivals, departures or both boards. The client validates the feed and place, calls the existing API and requests a text-only answer. The model cannot choose a URL. Map actions go through separate client validation. The Worker streams text deltas over NDJSON when requested. A map action is delivered only as a complete, validated proposal; interrupted text is not stored as a completed response. The Worker also labels variable wind direction separately from gust speed and bounds incoming request bytes. Deploy the Worker and web app separately to enable both sides of this exchange.

Flights to or from a place are searched in the whole world: the airport boards, the FlightAware timetables (including the `departed` direction) and the Global snapshot, matched by callsign. Journey times, airframes and worldwide emergency squawks are read from the API by `lookups.ts`, and the page writes those answers itself. The model may only name what to look up. [ADR 0021](docs/adr/0021-jet-reads-the-site-data.md)

## Live traffic

| Layer | Path |
| --- | --- |
| Global snapshot | OpenSky → GitHub Actions → `snapshot.json` on `data/global-snapshot` → `/api/global-snapshot` |
| Local feed | adsb.fi, with adsb.lol as fallback → `/api/live-flights` at close zoom |

The browser merges fixes by aircraft and prefers the newest observation. At close zoom a recent download of the global snapshot can fill gaps in local coverage. Older fixes keep their original timestamps and the map marks them as delayed when appropriate. Projection is capped at 150 seconds. [ADR 0007](docs/adr/0007-projection-cap-150-seconds.md) · [ADR 0008](docs/adr/0008-global-snapshot-plus-local-feed.md) · [ADR 0014](docs/adr/0014-retain-world-fixes-at-close-zoom.md)

## Current-flight traces

The main `/api/track?time=0` request tries TheAirTraffic, with the Cloudflare relay on refusal or HTML, then OpenSky and the published history. The publisher builds that history from the same world snapshots. The 16 `history-*.json` files retain a rolling 75-minute window and the API reads only the shard for the selected aircraft.

After 250 ms without a usable trace, the browser also asks `/api/track?time=0&source=history` for a partial trace. A matching main response takes priority when it arrives. The trail built in the browser from observed fixes remains the last resort. [ADR 0012](docs/adr/0012-rolling-position-history.md) · [ADR 0013](docs/adr/0013-progressive-current-flight-trace.md)

## Other data

| Data | Source | Called by |
| --- | --- | --- |
| Recorded flights | OpenSky, optionally through the Vercel proxy | API |
| Route and registry | ADSBDB | API |
| Schedules and gates | FlightAware AeroAPI | API |
| Weather and US delays | NOAA Aviation Weather, FAA NAS Status | API |
| Airports, airlines and types | Bundled files in `data/` | API |
| Map tiles and layers | OpenStreetMap, EOxCloudless, IGN, EUMETSAT, AWS terrain, RainViewer, Environment Canada, NOAA nowCOAST, OpenFreeMap and Overpass | Browser |
| Weather areas, stations, volcanoes, wind and precipitation grids | NOAA Aviation Weather Center, NOAA GFS, Smithsonian and USGS ([ADR 0016](docs/adr/0016-free-weather-sources.md)) | API |
| Aircraft photos | Planespotters, Wikimedia Commons | Browser |
