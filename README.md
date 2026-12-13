# SkyTrace

A live flight tracker: see the aircraft above you, follow a flight on the map, or check the traffic around an airport. Each position shows where it came from and how old it is.

[Open the demo](https://opensky-flight-tracking.vercel.app/) · [Run it locally](#run-locally) · [How it works](ARCHITECTURE.md)

![SkyTrace live aircraft map and traffic list](docs/screenshots/skytrace-desktop-overview.png)

## Features

- **Plan my flight**: the airline’s seat map and which side of the cabin gets the sun, before you fly.
- **Above me**: the aircraft nearest to your position, with distance and direction.
- Live map with filters, aircraft trails and 7500/7600/7700 emergency squawks.
- Flight details: route, altitude and speed, seat map, sun side, weather at the destination, photo, airframe history, trace replay, GPX and CSV export.
- Search by callsign, ticket number (`AF1234` finds `AFR1234`), registration, type, airline or airport.
- Airport pages: scheduled flights, live traffic around the field, weather, runways and US delays.
- Watchlist with take-off, landing and emergency alerts while the page is open.
- Optional map layers: weather radar, satellite, relief, clouds, US airspace, airport layout, 3D terrain.
- Shareable links, an embeddable map and a [read-only API](docs/API.md).
- French or English, on desktop and phone. Some airport and flight values are still in English only.

Coverage depends on the data providers. The interface labels unknown routes and delayed feeds. [How SkyTrace behaves](docs/BEHAVIOUR.md) has the details and limits.

## Screenshots

Taken on 5 October 2026 from a local frontend connected to the public SkyTrace API, with real map tiles and live aircraft.

### Selected flight

![A selected aircraft, its live map position and flight detail panel](docs/screenshots/skytrace-desktop-selected-flight.png)

### Search and airport board

![Unified aircraft and airport search](docs/screenshots/skytrace-desktop-search.png)

![Paris CDG airport board with a clearly labelled live fallback](docs/screenshots/skytrace-desktop-airport-board.png)

### Light theme and phone

![SkyTrace light map with live aircraft](docs/screenshots/skytrace-desktop-light.png)

![Selected aircraft on a phone](docs/screenshots/skytrace-mobile-selected.png)

## Built with

React, TypeScript, Vite, TanStack Query and MapLibre GL in the browser; Python behind the API; Vitest, pytest and Playwright for tests.

## Keyboard shortcuts

| Key | Action |
| --- | --- |
| `⌘K`, `Ctrl K` or `/` | Focus search |
| `↑`, `↓`, `Enter` | Navigate and select search or flight results |
| `F` | Toggle following the selected aircraft |
| `R` | Frame the selected route |
| `T` | Switch between the dark and light map |
| `L` | Show or hide surrounding aircraft labels |
| `P` | Show or hide aircraft trails |
| `U` | Switch between aviation and metric units |
| `?` | Show the keyboard shortcuts |
| `Esc` | Close the active search, menu, full map or flight detail |

## Run locally

Requirements:

- Node.js 22+
- Python 3.10+
- An [OpenSky Network](https://opensky-network.org/) API client

Install dependencies:

```bash
npm install
python3 -m pip install -r requirements-dev.txt
```

Create the local environment file:

```bash
cp .env.example .env
```

Then set both values in `.env`:

```dotenv
OPEN_SKY_CLIENT_ID=your_client_id
OPEN_SKY_CLIENT_SECRET=your_client_secret
```

Never commit `.env`. It is already ignored by Git.

## Development

Start the API server:

```bash
python3 -m backend.server
```

In another terminal, start Vite:

```bash
npm run dev
```

Open `http://localhost:5173`. Vite proxies `/api` to the Python server at `http://localhost:8000`.

### Live mode with the deployed APIs

If local OpenSky credentials are unavailable, set `SKYTRACE_API_ORIGIN=https://opensky-flight-tracking.vercel.app` in `.env.local`. The frontend remains on `localhost:5173` for Impeccable Live, while `/api` is proxied to the authenticated production backend. Do not put API secrets in this setting.

## Production build

```bash
npm run build
python3 -m backend.server
```

The server automatically serves `dist/index.html` and its hashed assets. Open `http://localhost:8000`.

## Validation

```bash
npm run lint
npm run test
python3 -m pytest -q
npm run build
npm run test:e2e
```

Unit and E2E tests use deterministic API responses and do not consume OpenSky credits. To perform a live smoke test, configure `.env`, run both servers, and verify health, airport search, arrivals, departures, viewport traffic, and a flight track.

## Documentation

| Read | For |
| --- | --- |
| [ARCHITECTURE.md](ARCHITECTURE.md) and the [diagram](docs/architecture.drawio) | how the parts fit |
| [docs/BEHAVIOUR.md](docs/BEHAVIOUR.md) | features, data sources and limits |
| [docs/API.md](docs/API.md) | the read-only endpoints |
| [docs/REPOSITORY.md](docs/REPOSITORY.md) | what each folder holds |
| [CONTEXT.md](CONTEXT.md) | the words the project uses |
| [Issues](https://github.com/amassias/OpenSky-Flight-Tracking/issues) | open work |

## License

MIT

Interface icons are from [Font Awesome Free](https://fontawesome.com) (solid set) by Fonticons, Inc., licensed under [CC BY 4.0](https://fontawesome.com/license/free). Regenerate them with `node scripts/build-icons.mjs <fontawesome-free-web-folder>`.

Ticket flight numbers (AF1234) are matched to callsigns (AFR1234) with `src/shared/airlineCodes.ts`, generated from the bundled OpenFlights airline list by `python3 scripts/build_airline_codes.py`. Only active airlines with both an IATA and an ICAO code are kept.
