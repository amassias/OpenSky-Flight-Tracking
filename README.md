# SkyTrace

A live flight tracker. See the aircraft above you, follow a flight on the map, or check the traffic around an airport. SkyTrace labels its data sources and flags delayed positions.

[Open the demo](https://opensky-flight-tracking.vercel.app/) · [Run it locally](#run-locally) · [How it works](ARCHITECTURE.md) · [Releases](https://github.com/amassias/OpenSky-Flight-Tracking/releases)

[![SkyTrace in 50 seconds: the world map, the aircraft drawings, a flight, an airport, the weather, Jet and the phone layout](docs/media/skytrace-film.webp)](https://opensky-flight-tracking.vercel.app/skytrace-film.mp4)

[Watch the film with sound](https://opensky-flight-tracking.vercel.app/skytrace-film.mp4) (50 seconds). It was recorded in the application on 30 December 2026 with real traffic. Emergency codes were neutralised for the recording.

## Features

- "Above me" sorts the aircraft in view by distance from your location and shows their direction.
- Each aircraft on the live map is a yellow drawing of its own type: 172 drawings cover 823 type codes, from a Cessna 172 to an A380, plus helicopters, gliders and drones. An aircraft whose type is unknown gets a neutral shape. The map shows trails, filters and alerts for the 7500, 7600 and 7700 emergency squawks.
- A flight panel shows the route, altitude, speed, a link to seat maps when available, sun side, weather at the destination, a photo, the airframe history and a trace replay. Eligible traces export to GPX and CSV.
- Search takes a callsign, a flight number (`AF1234` finds `AFR1234`), a registration, a type, an airline or an airport. Type and airline search cover the aircraft in view.
- Airport boards separate departures, arrivals, history and airport details. FlightAware schedules require a configured account. When OpenSky history is unavailable, the board labels nearby live traffic as a separate feed.
- The watchlist alerts you to take-offs, landings and emergency squawks for watched aircraft in view, while the page is open.
- Open Weather in the map dock and select a preview to toggle its layer. Available layers include airport reports, radar, clouds, forecast precipitation, winds by flight level, lightning, SIGMET and AIRMET areas, icing, turbulence and volcanic activity. Active layers show their timestamps when available. [Sources and coverage](docs/adr/0016-free-weather-sources.md)
- Widgets beside the map show the traffic in view, emergencies, the weather at your airports and your bookmarks.
- Other map layers: satellite, relief, airport layout and 3D terrain.
- Links are shareable, the map can be embedded, and a [read-only API](docs/API.md) is available.
- The interface is in English by default, on desktop and phones. Settings → Language switches to French and remembers the choice. Some airport and flight values stay in English.

Coverage depends on the data providers. Unknown routes and delayed feeds are labelled as such. [docs/BEHAVIOUR.md](docs/BEHAVIOUR.md) has the details and the limits.

## Jet

Open the little plane in the map toolbar and ask in French or English. Jet searches the aircraft in view by airline, country of the airline, type, altitude, destination or size: “Find a French Airbus”, “Which planes are going to Nice?”, “What is the biggest plane here?”. Then say “another one”, “and the German ones?” or “open this flight”. Questions about routes and places look at the whole world, whatever the map shows: “New York to Paris”, “Lufthansa to America”, “Planes over Japan”, “Which airlines fly to Tokyo?”, “Where is Emirates flying?”, “What is the longest flight in the air?”, “How long from Orly to Marrakech?”, “Where is F-HXSD?” or “Are there any emergencies right now?”. Jet reads the answers from the airport timetables, the live feed and the aircraft registry, and opens the flight when you ask it to. “Surprise me” finds an unusual aircraft in the air, “What’s happening in this sky?” sums up the traffic in view, “What is this plane doing?” tells the flight from its recorded trace, and “What is the closest plane to Tokyo?” reads the live feed there. Several matches are listed, and one click opens any of them. These answers work without online AI. It also carries out commands such as “Show the rain” or “Open flight AF1234”. A filter set by Jet has a name under the search field: one click removes it, and the map does not move.

The country is that of the airline, never the registration or the departure airport. Routes come from an open table of usual routes, joined to every aircraft in the worldwide feed. About one aircraft in five has no known route, and a usual route is not a confirmation: Jet says so. Few receivers cover the oceans, so Jet also names the flights it lost from sight there, with the time and place they were last received. A journey time that no timetable lists is an estimate from the distance. Jet searches the worldwide feed for individual aircraft unless you ask about the current view. That feed can be a few minutes old, so Jet reads each result again live before showing where it is. A type or manufacturer search counts only aircraft whose type is in the database. Searches for military aircraft still cover only the view. Jet also understands airport names, codes and countries (“from South Korea”), changes the display (satellite view, theme, relief, 3D, labels, units, language), and reads SIGMET warnings, volcanoes, an aircraft’s recent flights and the flights observed at an airport on a past day. Worldwide emergencies are the same at every zoom level. The route on a card is the usual one for that flight number unless it says otherwise. Jet tells you when your filters hide a match and when the data is not enough to tell. It stays still if your system asks for reduced motion.

Typing mistakes are fine: “open up chales de gaulles airport” opens Paris Charles de Gaulle. When several airports or meanings fit, Jet asks and shows the answers as buttons.

Use the clock in Jet to reopen or delete a conversation. The plus starts a new one. Chats stay in this browser, including on shared devices. When you reopen a result, Jet checks whether that flight is still visible.

Try “Find a flight lasting more than 7 hours”. Jet checks up to four candidates against FlightAware and stops at the first verified match. It compares scheduled takeoff and landing times. “Airborne for more than 7 hours” uses actual takeoff time. “Less than 2 hours remaining” uses the estimated landing time. Jet needs a recent position to put a match on the map. A search can miss flights when schedules or positions are missing.

Try “Explain the METAR for Bordeaux” or “What does the QNH mean?”. Jet can use the airport’s weather report and retrieve more airport data before answering. Try “Compare Bordeaux and Toulouse” for a table of both reports, or follow a weather answer with “And in Lyon?”. Jet can also look up a named flight for questions about its route. Online replies appear as the model writes them. Use the stop button to cancel an answer. For a named flight, Jet checks the live signal and the same flight-info service as the flight card. If the Aviation Weather Center has no usable station report, SkyTrace checks the NOAA National Weather Service station file for a METAR from the last two hours. The browser handles map commands and can answer some basic questions when online AI is off. For other questions it can send your question, recent messages and what is on screen (the selected flight, visible aircraft and the airport you ask about) to Cloudflare. Jet answers about aviation and SkyTrace. If you allow other AI providers in the history and the Worker has been configured, it can also try Groq, SambaNova or a self-hosted Ollama server when Cloudflare is unavailable. These providers have their own limits. Turn off online AI in the history to keep the conversation local. The [Worker guide](workers/jet/README.md) explains how to configure the optional providers. Check generated answers against the flight card.


## Where the data comes from

The satellite view uses the [EOxCloudless mosaic](https://cloudless.eox.at/) from 2016–2017. At close zoom, SkyTrace uses IGN aerial photos where available in mainland France and returns to the street map elsewhere. Turn on Clouds separately to see weather imagery.

Worldwide traffic comes from OpenSky through a GitHub Actions publisher that targets a snapshot refresh every two to three minutes (about 15 minutes in anonymous mode). At close zoom the map also reads adsb.fi, with adsb.lol as a fallback, and keeps the newest fix for each aircraft. For current-flight traces on Vercel, the API tries TheAirTraffic first. If configured, the Cloudflare relay retries refusals and non-JSON answers. The API then falls back to OpenSky and the published position history, which keeps 75 minutes of fixes. Local development tries OpenSky first. An hourly check opens a "Service en panne" issue after two failed probes, or after three consecutive runs with an empty squawk feed while the world snapshot shows emergencies. It closes the issue when the check reports recovery.

## Screenshots

These screenshots show the December 2026 interface in its dark theme, with live aircraft. `T` switches to the light map.

![Live map over the Channel with the traffic list](docs/screenshots/skytrace-desktop-overview.png)

![A selected aircraft, its live map position and flight detail panel](docs/screenshots/skytrace-desktop-selected-flight.png)

![Unified aircraft and airport search](docs/screenshots/skytrace-desktop-search.png)

![Paris CDG airport board built from live traffic](docs/screenshots/skytrace-desktop-airport-board.png)

![Winds aloft forecast over the North Atlantic](docs/screenshots/skytrace-desktop-weather.png)

![Jet lists the flights from Paris to New York](docs/screenshots/skytrace-desktop-jet.png)

![Satellite view around Paris](docs/screenshots/skytrace-desktop-satellite.png)

![Selected aircraft on a phone](docs/screenshots/skytrace-mobile-selected.png)

## Built with

React, TypeScript, Vite, TanStack Query and MapLibre GL in the browser. Python behind the API, deployed on Vercel. A Cloudflare Worker for the trace relay. Vitest, pytest and Playwright for tests.

## Keyboard shortcuts

| Key | Action |
| --- | --- |
| `⌘K`, `Ctrl K` or `/` | Focus search |
| `↑`, `↓`, `Enter` | Navigate and select search or flight results |
| `F` | Toggle following the selected aircraft |
| `R` | Frame the selected route when a trace is available |
| `T` | Switch between the dark and light map |
| `L` | Show or hide surrounding aircraft labels |
| `P` | Show or hide aircraft trails |
| `U` | Switch between aviation and metric units |
| `?` | Show the keyboard shortcuts |
| `Esc` | Clear the search text, then close search on a second press. Also dismisses menus, exits the full map or closes flight details |

## Run locally

You need Node.js 22.13 or newer on the Node 22 line, Python 3.12, and an [OpenSky Network](https://opensky-network.org/) API client.

```bash
npm install
python3 -m pip install -r requirements-dev.txt
cp .env.example .env
```

Set both values in `.env` for authenticated OpenSky history. Never commit this file; Git already ignores it.

```dotenv
OPEN_SKY_CLIENT_ID=your_client_id
OPEN_SKY_CLIENT_SECRET=your_client_secret
```

The sample file sets `SKYTRACE_API_ORIGIN`, which makes Vite proxy `/api` to production. Remove that line from `.env` to use the local Python API.

### Development

Start the API server, then Vite in a second terminal:

```bash
python3 -m backend.server
npm run dev
```

Open `http://localhost:5173`. Vite proxies `/api` to the Python server at `http://localhost:8000`.

To work on the frontend without OpenSky credentials, set `SKYTRACE_API_ORIGIN=https://opensky-flight-tracking.vercel.app` in `.env.local` (or run `npm run dev:live`). The frontend stays on `localhost:5173` and `/api` goes to the deployed backend. Do not put secrets in this setting.

### Production build

```bash
npm run build
python3 -m backend.server
```

The server serves `dist/index.html` and its hashed assets at `http://localhost:8000`. It answers this computer only; set `HOST=0.0.0.0` to reach it from your local network.

### Tests

```bash
npm run verify                           # lint, vitest, build, bundle size, pytest
npx playwright test --project=chromium   # when the UI changed
```

On first use, run `npx playwright install chromium`.

Unit and end-to-end tests use fixed API responses and spend no OpenSky credits. For a live smoke test, configure `.env`, run both servers, and check health, airport search, arrivals, departures, viewport traffic and a flight track.

## Documentation

| Read | For |
| --- | --- |
| [ARCHITECTURE.md](ARCHITECTURE.md) and the [C4 diagram](docs/architecture.drawio) | how the parts fit |
| [docs/BEHAVIOUR.md](docs/BEHAVIOUR.md) | features, data sources and limits |
| [docs/API.md](docs/API.md) | the read-only endpoints |
| [docs/REPOSITORY.md](docs/REPOSITORY.md) | what each folder holds |
| [docs/adr](docs/adr) | decisions already made |
| [CONTEXT.md](CONTEXT.md) | the words the project uses |
| [AGENTS.md](AGENTS.md) | notes for coding agents |
| [Issues](https://github.com/amassias/OpenSky-Flight-Tracking/issues) | open work |

## License

MIT, except the aircraft drawings.

The drawings in `data/aircraft-silhouettes` and `public/aircraft-silhouettes` come from RexKramer1 and contributors and are licensed under [GPL-3.0](data/aircraft-silhouettes/GPL-3.0.txt). [Their notes](data/aircraft-silhouettes/README.md) give the source and the changes made.

Interface icons are from [Font Awesome Free](https://fontawesome.com) (solid set) by Fonticons, Inc., licensed under [CC BY 4.0](https://fontawesome.com/license/free). Regenerate them with `node scripts/build-icons.mjs <fontawesome-free-web-folder>`.

Ticket flight numbers (AF1234) are matched to callsigns (AFR1234) with `src/shared/airlineCodes.ts`, generated from the bundled OpenFlights airline list by `python3 scripts/build_airline_codes.py`. Only active airlines with both an IATA and an ICAO code are kept.
