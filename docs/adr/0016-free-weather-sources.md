# 0016. Weather layers from free sources, labelled for what they are

Status: accepted

## Context

The weather panel should cover the sections people know from Flightradar24, with sources that cost nothing and need no key. Several of those sections come from commercial products there.

## Decision

- Read public data: NOAA Aviation Weather Center (METAR, SIGMET, AIRMET), NOAA GFS (wind, precipitation), Environment Canada (North American radar), RainViewer (radar), EUMETSAT (clouds, lightning), NOAA nowCOAST (lightning), Smithsonian and USGS (volcanoes).
- The API fetches and reduces what the browser cannot read directly. `backend/weather.py` decodes the two GRIB2 packings GFS uses, without a new dependency.
- Where no open equivalent exists, show the closest honest data under its own name. Turbulence and icing are the areas named in SIGMET and US AIRMET. High-level weather is the SIGMET that reach FL250. The Australian radar is RainViewer over Australia, because the Bureau of Meteorology does not allow redistribution.
- Every active layer gives its time and says whether it was observed, forecast or checked.
- The three-hourly world cloud image comes from EUMETSAT. The DWD server used before took 8 to 15 seconds per tile and held up the other layers.

## Consequences

Lightning does not cover India or Central Asia, and AIRMET covers the United States only. RainViewer allows personal and educational use, and the Smithsonian reports are for non-commercial use, so both have to be replaced or licensed before SkyTrace is sold.
