# Data sources for F09, F10 and F17, 2026-12-11

Method: live requests from this machine on 2026-12-11 (status, content type, CORS headers, payload fields) plus web searches for licence terms. A licence that could only be read through a third party is marked **unconfirmed**; none of these verdicts is legal advice.

## Summary

| Feature | Verdict | Condition |
| --- | --- | --- |
| F17 military aircraft | **Go** (military flag only) | Use `dbFlags` bit 1. Coverage is the ADS-B viewport feed, not the OpenSky world snapshot. |
| F10 satellite backdrop | **Go, dated** | NASA GIBS, always labelled with its image date. Not "live". |
| F10 relief | **Go** | AWS terrain tiles as a hillshade, with the required attributions. |
| F10 OpenTopoMap, Esri World Imagery | **No-go** | Server future unclear (OpenTopoMap); terms unresolved (Esri). |
| F09 airspaces | **Blocked on a licence decision** | OpenAIP is probably non-commercial; FAA data covers the US only. |

## F17: military aircraft

- `api.adsb.lol/v2/point/...` and `opendata.adsb.fi/api/v2/...` both return `dbFlags` on aircraft: 4 of 406 and 7 of 415 aircraft around Paris carried a value (8), the rest none.
- `api.adsb.lol/v2/mil` returned 289 aircraft, **all with `dbFlags` = 1**. Bit 1 is therefore the military flag, confirmed on live data. Bit 8 appeared on ordinary business and regional aircraft; a [docs.rs definition](https://docs.rs/adsbx_json/latest/adsbx_json/v2/struct.DatabaseFlags.html) lists it as LADD and lists bits 2 and 4 as interesting and PIA. I did not observe those two: **unconfirmed**.
- The backend does not read `dbFlags` today (no match in `backend/`, `api/` or `src/`). It would have to pass it through the live-state conversion and the compact snapshot rows.
- The OpenSky world snapshot has no such flag, so a military filter would only cover the ADS-B viewport feed.
- Privacy: LADD and PIA exist to limit identification of private owners. Do not badge or filter on them. Use only the military bit.
- Terms: adsb.lol data is published under the ODbL (the app already says so). adsb.fi's [README](https://github.com/adsbfi/opendata/blob/main/README.md) says personal, non-commercial use only, with attribution and a link. SkyTrace tries adsb.fi first (`backend/api_client.py`, line 671), so the project should stay non-commercial or ask adsb.fi for permission.

## F10: base maps

| Source | Result | Notes |
| --- | --- | --- |
| NASA GIBS, Blue Marble | 200, JPEG, `access-control-allow-origin: *` | Static imagery (2002 to 2011 in the capabilities), decorative only. |
| NASA GIBS, VIIRS true colour | 200 for dates up to **2026-11-02**, 404 after | Newest image is about five weeks old. Must show its date. Finest tile level is 9. Attribution requested by NASA ([GIBS](https://www.earthdata.nasa.gov/gibs), [data use policy](https://www.earthdata.nasa.gov/earth-observation-data/data-use-policy)). |
| AWS terrain tiles (terrarium) | 200, CORS `*` when an Origin is sent | Usable as `raster-dem` for hillshade. Attribution list to include; terms **not read in full**. |
| OpenTopoMap | 200, CORS `*` | CC BY-SA, asks larger projects to get in touch. The OSM wiki mentions a new server in January 2026 and a GitHub issue discusses a shutdown: **unclear**. |
| Esri World Imagery | 200, CORS `*` | Subject to Esri's Master Agreement; commercial use and limits could not be confirmed. Not recommended. |

## F09: airspaces

- OpenAIP: `api.core.openaip.net` answers **403** without a key. The tile host `api.tiles.openaip.net` returned a 256 px PNG without a key, which does not mean it is licensed for this use. Third-party pages state **CC BY-NC 4.0** ([example](https://airfield.directory/pages/faq)); the OpenAIP [home page](https://openaip.net) describes a looser reading. Its legal page is rendered by JavaScript and I could not read it. **Unresolved**: read `openaip.net/legal` or ask them before building on it.
- FAA Class Airspace (ArcGIS feature service): answers a query without a key. United States only; licence not checked.
- No free Europe-wide source was found. Open Flightmaps came up in search and was not evaluated.

## Decisions needed

1. Confirm SkyTrace stays a non-commercial project, or contact adsb.fi (the primary live provider).
2. Whether a dated satellite layer is acceptable, given the freshest image is about five weeks old.
3. For F09, read OpenAIP's legal page and choose between OpenAIP (non-commercial) and a US-only FAA layer.

## Update: what shipped for F10 (2026-12-11)

- The first satellite choice failed in the browser: MODIS Terra answers 200 for 2026-12-02 with a blank 1.6 kB tile, and 404 for later days. The shipped layer is **VIIRS NOAA-20 true colour** (yesterday's image exists) and the lookup rejects tiles under 4 kB.
- Clouds: RainViewer's satellite list is empty today, so it was not used. DWD's world IR composite (`maps.dwd.de`, three-hourly, CORS `*`) and EUMETSAT's Meteosat 0° IR (`view.eumetsat.int`, every 15 minutes, transparent outside its disk, CORS `*`) are used together. Licences: DWD is under the GeoNutzV (attribution) as summarised by third parties; EUMETView terms were **not read**. Both are credited in the map attribution.
