# SkyTrace glossary

Shared vocabulary for code, docs, issues and agents. Use these words exactly; if a term is missing, add it here before spreading it through the code.

| Term | Meaning |
| --- | --- |
| **Live feed** | Aircraft states reaching the map, made of the Global snapshot and, when zoomed in, the Local feed. Each aircraft keeps the source and age of its latest fix. |
| **Global snapshot** | Every aircraft in the world in one shared state list, published about every two to three minutes with OAuth or about every 15 minutes anonymously. Loaded at wide zoom and briefly reused at close zoom. |
| **Local feed** | Aircraft within the visible area at close zoom, refreshed every few seconds. Merged with the Global snapshot by aircraft: whichever fix is newest wins, so a fresher Local fix replaces the snapshot's and an older one never does (see ADR 0008). |
| **Fix** | One reported coordinate pair with its own timestamp. Its age is shown separately from the aircraft's airborne/ground state. |
| **Projection** | Dead-reckoning between fixes along track and ground speed, capped at 150 s. Unknown-age fixes are never projected. |
| **Focus label** | The on-map label shown only for the selected aircraft, followed aircraft, emergency squawks and the few aircraft nearest the map centre at close zoom. |
| **Aircraft layer** | The WebGL (MapLibre GL) symbol layer that draws every aircraft of a view holding more than 300, as a layer of the map itself. The selected aircraft keeps its detailed marker. |
| **Trace** | The recorded path of one aircraft, always validated against its aircraft, callsign and requested time. |
| **Trail** | The browser-built path since the page opened, from successive live snapshots. Not a trace. |
| **Callsign** | The ADS-B flight identifier (`AFR1234`). |
| **Ticket flight number** | The passenger-facing number (`AF1234`) derived from an airline callsign. |
| **Airframe** | One physical aircraft, identified by ICAO24 hex and registration, with owner and registration history. |
| **Scheduled tail** | The registration FlightAware assigns to a flight number. It can differ from the airframe actually flying. |
| **Board** | An airport's departures and arrivals: scheduled (FlightAware), live (observed) or history (OpenSky, UTC). |
| **Dock** | The left flight-detail panel shown only when an aircraft is selected. |
| **Map dock** | The bar at the bottom of the map: Settings, Weather, Filters, Widgets and Playback. In code, `MapDock`. |
| **Jet** | The assistant opened from the map dock. It handles commands in the browser and sends other questions to the online model. |
| **Scene** | One of Jet's poses, with its props and caption, tied to what Jet is doing. |
| **Lookup** | A question Jet answers from the site's data rather than the screen: a journey time, an airframe or the current emergencies (docs/adr/0021). |
| **Result card** | The aircraft Jet found, in a conversation. It shows live values only while the aircraft is in view, and opens it. |
| **Criteria** | What a search asks for: country of the operator, airline, type, altitude, place, order. They find one aircraft or filter the map. |
| **Operator country** | The country of the airline behind a callsign. Never the registration or the departure airport. |
| **Conversation** | A series of exchanges with Jet, kept in the browser until deleted. |
| **Widget** | A small card left of the map (traffic, emergencies, airport weather, watchlist), replaced by the dock when an aircraft is selected. |
| **Traffic panel** | The right panel with the In view, Airport and Alerts tabs. |
| **Enrichment** | Optional short-lived lookups for a selected aircraft (route, profile, FlightAware details). Each source is labelled. |
| **Catalogue** | Bundled, sourced datasets in `data/` (airports, airlines, logos, aircraft types). |

## Principles

- Never present an estimate as an observation. Label source, age and uncertainty.
- A missing answer stays missing; never substitute another flight or aircraft.
- Server owns credentials. The browser never sees them.
