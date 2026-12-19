# How SkyTrace works

A React map in the browser, a small Python API, and public data providers. Diagram: [docs/architecture.drawio](docs/architecture.drawio). Words used here are defined in [CONTEXT.md](CONTEXT.md); folder responsibilities are in [docs/REPOSITORY.md](docs/REPOSITORY.md).

## The three parts

1. **Browser** (`src/`): `src/app/main.tsx` mounts `src/app/App.tsx`, which assembles the map (`src/features/map/`), flight details (`src/features/flights/`), airport boards (`src/features/airports/`) and alerts (`src/features/alerts/`). Calls to our API go through `src/shared/api.ts`.
2. **API** (`backend/`): the same handler runs in two places. On Vercel, `vercel.json` rewrites `/api/*` to `api/index.py` (FastAPI). Locally, `python3 -m backend.server` serves it. `backend/api_handlers.py` and `backend/flight_detail.py` hold the endpoints; `backend/api_client.py` talks to providers, with `backend/public_adsb.py`, `backend/emergency_feed.py` and `backend/flightaware_client.py` as its mixins.
3. **Publisher** (`.github/workflows/global-snapshot.yml`): Vercel cannot reach OpenSky, so a GitHub runner fetches the whole world about every 15 minutes (`scripts/publish_global_snapshot.py`) and force-pushes it to the `data/global-snapshot` branch, which the API reads.

## Where live traffic comes from

| Layer | Path | Freshness |
| --- | --- | --- |
| Global snapshot | OpenSky → publisher → `data/global-snapshot` → `/api/global-snapshot` | about 15 minutes on the deployed site |
| Local feed | adsb.fi / adsb.lol → `/api/live-flights` | a few seconds, at close zoom |

The browser merges both by aircraft in `src/features/map/useLiveTraffic.ts`: the newest fix wins ([ADR 0008](docs/adr/0008-global-snapshot-plus-local-feed.md)). Between fixes a position is projected for at most 150 s and drawn as an estimate ([ADR 0007](docs/adr/0007-projection-cap-150-seconds.md)).

## Other data

| Data | Source | Called by |
| --- | --- | --- |
| Flight history and traces | OpenSky (optionally through `api/opensky-proxy.ts`), TheAirTraffic, ADSB.lol locally, and rolling SkyTrace position history ([ADR 0012](docs/adr/0012-rolling-position-history.md)) | API |
| Route and registry | ADSBDB | API |
| Schedules and gates (needs a key) | FlightAware AeroAPI | API |
| Weather and US delays | NOAA Aviation Weather, FAA NAS Status | API |
| Airports, airlines, aircraft types | bundled files in `data/` | API |
| Map tiles and layers | OpenStreetMap, NASA GIBS, DWD, EUMETSAT, AWS terrain, RainViewer, OpenFreeMap tiles (airport layout, Overpass as fallback), bundled OurAirports runways | Browser |
| Aircraft photos | Planespotters | Browser |

Credentials live only on the server. The browser never sees them.
