# SkyTrace read-only API

SkyTrace's own server exposes the endpoints below to the app. They are public, read-only (`GET`) and answer with CORS `*`, so any web page can call them. They are **not a supported product**: no key, no uptime promise, and the shape can change. The base URL is the deployment root, for example `https://opensky-flight-tracking.vercel.app`.

## Terms of use

SkyTrace is a non-commercial project and the data below comes from third parties whose terms apply to you as well. If you build on this API:

- Credit the sources of what you show: **OpenSky Network**, **adsb.fi** (personal, non-commercial use only), **adsb.lol** (ODbL), **FlightAware** where a route says so, **OpenStreetMap contributors** for airport data.
- Keep requests modest: poll no faster than the app does (live viewport every 10 s or more, everything else every minute or more) and cache what you get. Responses carry `retry_after_seconds` when the server wants you to wait; honour it.
- Do not use it for commercial products, resale or anything safety-critical. Positions are receiver reports, not an air traffic service.
- Every response says where its data came from (`provider`, `source`, `status`). Keep that label next to the data: "live", "recorded", "estimated" and "unavailable" are different things.

## Errors

A failure is `{"success": false, "error": "…"}` with an HTTP status: `400` bad parameters, `404` unknown endpoint or aircraft, `429` upstream quota, `502` upstream failure, `500` internal. Some upstream failures add `details.retry_after_seconds`.

## Endpoints

| Endpoint | Parameters | Returns |
| --- | --- | --- |
| `/api/health` | none | Service status and which providers are configured. |
| `/api/live-flights` | `lamin`, `lomin`, `lamax`, `lomax` (bounding box, required); `fallback=1` to skip OpenSky; `time` (Unix seconds, optional) | Aircraft state vectors in the box, with the provider that answered and the age of each fix. |
| `/api/global-snapshot` | `layout` (`columns`, optional) | The worldwide snapshot published every few minutes: `time` in Unix seconds, `count`, `fields`, then `aircraft` with one row per aircraft in the order of `fields`, or `columns` with one list per field. `503` with an explicit message when the published snapshot is too old. |
| `/api/global-routes` | none | The usual route of the airborne callsigns of the Global snapshot (`routes`, ICAO airports in order), and the airliners out of receiver range that are not due yet (`lost`, with their last position). |
| `/api/emergencies` | none | Aircraft currently squawking 7500, 7600 or 7700 on the adsb.lol feed. The answer also lists the 7500, 7600 and 7700 squawks of the worldwide snapshot when the feed misses them. |
| `/api/flight-info` | `icao24`, `callsign` | Route, operator, aircraft and schedule facts for one flight, each with its source. |
| `/api/flight-route` | `callsign` | Usual route for a callsign, labelled as estimated unless a provider confirmed it. |
| `/api/callsign-lookup` | `callsign` | Live aircraft matching a callsign or ticket flight number. |
| `/api/track` | `icao24`, `time` (0 for the latest), `callsign` | Recorded track points `[time, lat, lon, altitude_m, heading, on_ground]` checked against the aircraft. |
| `/api/aircraft-history` | `icao24` | Owner and registration history for an airframe (static snapshots, not live). |
| `/api/aircraft-flights` | `registration` | Recent flights of a registration. |
| `/api/aircraft-lookup` | `q` (registration or hex) | Airframe facts and photo credit when known. |
| `/api/search-airports` | `q`, `limit` (1 to 100) | Airports matching a name, city or code, best match first. `match` says how: `code`, `name` (whole words), `partial`, or, for a mistyped name, `close` (one airport stands out) and `similar` (several may be meant). |
| `/api/airports`, `/api/map-airports` | none | Busy airports; all airports with coordinates for map pins. |
| `/api/airport-conditions` | `airport` (ICAO) | METAR and TAF, runways, frequencies, wind-favoured runway, FAA delays where covered. |
| `/api/airport-board` | `airport` | Live arrivals and departures. |
| `/api/aircraft-by-type` | `types` (comma-separated codes, a common start such as `A35`, or a maker) | The ICAO24 codes of the airframes of those types, from the bundled aircraft database. |
| `/api/airport-schedule` | `airport`, `direction` (`departure`, `arrival` or `departed`) | Scheduled movements, or the flights that already left, when a timetable source covers the airport. |
| `/api/flights` (alias `/api/fetch-flights`) | `airport`, `date` (UTC `YYYY-MM-DD`), `mode` (`departure` or `arrival`) | Recorded movements of a day. |
| `/api/weather-advisories` | none | SIGMET worldwide and AIRMET for the United States now in force, as areas with their validity and levels. |
| `/api/weather-volcanoes` | none | Volcanoes of the weekly Smithsonian and USGS report. |
| `/api/weather-stations` | none | Latest METAR of every station, none older than two hours. |
| `/api/weather-grid` | `field` (`wind` or `precipitation`); `level` for wind (`FL050` to `FL450`) | NOAA GFS forecast grid nearest the current time, with its run and valid times. |

## Example

```bash
curl "https://opensky-flight-tracking.vercel.app/api/live-flights?lamin=48&lomin=1.5&lamax=49.5&lomax=3.5"
```

## Why there is no key and no higher tier

A hosted API with guaranteed capacity would make SkyTrace a service provider of OpenSky, adsb.fi and FlightAware data, which their terms do not allow for a non-commercial project. If you need a supported feed, ask those providers directly; they publish their own APIs.

## Embedding the map

`/embed?at=lat,lon,zoom` serves the same map without the top bar, panels or tour, for an `<iframe>`. Add `panel=1` to keep the traffic panel. It uses the same endpoints and quotas as the app, so a page with many embeds shares those limits.

```html
<iframe src="https://opensky-flight-tracking.vercel.app/embed?at=48.85,2.35,9" width="600" height="400" style="border:0" loading="lazy" title="Live flights"></iframe>
```
