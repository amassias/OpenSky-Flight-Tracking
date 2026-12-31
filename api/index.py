"""Vercel ASGI entry point for the existing OpenSky service layer."""

import logging
from time import time
from typing import Callable, TypeVar

from fastapi import FastAPI, Query
from fastapi.middleware.gzip import GZipMiddleware
from fastapi.responses import JSONResponse

from backend.api_client import OpenSkyAPIError
from backend import server
from backend.server import FlightServerHandler


app = FastAPI(
    title="SkyTrace API",
    docs_url=None,
    redoc_url=None,
    openapi_url=None,
)



class SnapshotGzip:
    """Compress the Global snapshot (about 1 MB of JSON) and its routes, and nothing else.

    Other answers are small, or the platform compresses them already.
    """

    def __init__(self, inner):
        self.inner = inner
        self.compressed = GZipMiddleware(inner, minimum_size=1024)

    async def __call__(self, scope, receive, send):
        route = self.compressed if scope["type"] == "http" and scope["path"].endswith(("/global-snapshot", "/global-routes")) else self.inner
        await route(scope, receive, send)


app.add_middleware(SnapshotGzip)

service = object.__new__(FlightServerHandler)
T = TypeVar("T")


def execute(operation: Callable[[], T]):
    try:
        return operation()
    except ValueError as exc:
        return JSONResponse(status_code=400, content={"success": False, "error": str(exc)})
    except OpenSkyAPIError as exc:
        status = exc.status_code if exc.status_code in (400, 401, 403, 404, 429, 503) else 502
        payload = {"success": False, "error": str(exc)}
        if exc.payload:
            payload["details"] = exc.payload
        return JSONResponse(status_code=status, content=payload)
    except Exception:
        # Keep internals (paths, upstream URLs) in the function logs, not the response.
        logging.exception("Unhandled SkyTrace API error")
        return JSONResponse(status_code=500, content={"success": False, "error": "Internal server error."})


# The airport catalogue ships with each deployment, so the CDN can share
# search and popular-airport answers instead of waking the function.
STATIC_CATALOGUE_CACHE = "public, max-age=3600, s-maxage=86400, stale-while-revalidate=604800"


def cached(result, cache_control: str):
    if isinstance(result, JSONResponse):
        return result
    return JSONResponse(content=result, headers={"Cache-Control": cache_control})


@app.get("/health")
@app.get("/api/health")
def health():
    return execute(service.handle_health)


@app.get("/search-airports")
@app.get("/api/search-airports")
def search_airports(q: str = "", limit: int = Query(default=15, ge=1, le=100)):
    return cached(execute(lambda: service.handle_search_airports(q.strip(), limit)), STATIC_CATALOGUE_CACHE)


@app.get("/airports")
@app.get("/api/airports")
def airports():
    return cached(execute(service.handle_get_popular_airports), STATIC_CATALOGUE_CACHE)


@app.get("/api/map-airports")
def map_airports():
    result = execute(service.handle_get_map_airports)
    if isinstance(result, JSONResponse):
        return result
    return JSONResponse(content=result, headers={"Cache-Control": "public, max-age=86400"})





@app.get("/api/airport-charts")
def airport_charts(airport: str = ""):
    result = execute(lambda: service.handle_airport_charts(airport))
    if isinstance(result, JSONResponse):
        return result
    ttl = 3600 - int(time()) % 3600
    return JSONResponse(content=result, headers={"Cache-Control": f"public, max-age=0, s-maxage={ttl}"})


@app.get("/api/airport-conditions")
def airport_conditions(airport: str = ""):
    result = execute(lambda: service.handle_airport_conditions(airport))
    if isinstance(result, JSONResponse):
        return result
    # Weather is cached upstream for five minutes; let the CDN share it briefly.
    return JSONResponse(content=result, headers={"Cache-Control": "public, max-age=60, s-maxage=120, stale-while-revalidate=300"})


# One answer for every visitor: the CDN shares it, so the providers see a handful of requests per hour.
@app.get("/api/weather-advisories")
def weather_advisories_route():
    result = execute(service.handle_weather_advisories)
    # Advisories can begin or expire mid-feed, so share the filtered view briefly.
    return cached(result, "public, max-age=15, s-maxage=30")


@app.get("/api/weather-volcanoes")
def weather_volcanoes_route():
    return cached(execute(service.handle_weather_volcanoes), "public, max-age=3600, s-maxage=21600")


@app.get("/api/weather-stations")
def weather_stations_route():
    return cached(execute(service.handle_weather_stations), "public, max-age=60, s-maxage=300, stale-while-revalidate=120")


@app.get("/api/weather-grid")
def weather_grid_route(field: str = "", level: str = ""):
    return cached(execute(lambda: service.handle_weather_grid(field, level)), "public, max-age=300, s-maxage=1200, stale-while-revalidate=600")


@app.get("/api/aircraft-history")
def aircraft_history_route(icao24: str = ""):
    result = execute(lambda: service.handle_aircraft_history(icao24))
    if isinstance(result, JSONResponse):
        return result
    # Offline data and a day-cached registry lookup: safe to share for a day.
    return JSONResponse(content=result, headers={"Cache-Control": "public, max-age=3600, s-maxage=86400, stale-while-revalidate=604800"})


@app.get("/api/aircraft-flights")
def aircraft_flights_route(registration: str = ""):
    result = execute(lambda: service.handle_aircraft_flights(registration))
    if isinstance(result, JSONResponse):
        return result
    cache = "public, max-age=600, s-maxage=3600, stale-while-revalidate=7200" if result.get("available") else "public, max-age=60, s-maxage=120"
    return JSONResponse(content=result, headers={"Cache-Control": cache})


@app.get("/api/aircraft-lookup")
def aircraft_lookup_route(q: str = ""):
    result = execute(lambda: service.handle_aircraft_lookup(q))
    if isinstance(result, JSONResponse):
        return result
    return JSONResponse(content=result, headers={"Cache-Control": "public, max-age=3600, s-maxage=86400"})


@app.get("/api/aircraft-by-type")
def aircraft_by_type_route(types: str = ""):
    result = execute(lambda: service.handle_aircraft_by_type(types))
    if isinstance(result, JSONResponse):
        return result
    # The index only changes with a deployment.
    return JSONResponse(content=result, headers={"Cache-Control": "public, max-age=3600, s-maxage=86400"})


@app.get("/api/emergencies")
def emergencies_route():
    result = execute(lambda: service.handle_emergencies(server.shared_global_snapshot().get))
    if isinstance(result, JSONResponse):
        return result
    return JSONResponse(content=result, headers={"Cache-Control": "no-store" if result.get("status") == "delayed" else "public, max-age=15, s-maxage=60"})


@app.get("/api/callsign-lookup")
def callsign_lookup_route(callsign: str = ""):
    result = execute(lambda: service.handle_callsign_lookup(callsign))
    if isinstance(result, JSONResponse):
        return result
    return JSONResponse(content=result, headers={"Cache-Control": "public, max-age=10, s-maxage=15, stale-while-revalidate=30"})


@app.get("/api/airport-schedule")
def airport_schedule(airport: str = "", direction: str = "departure"):
    result = execute(lambda: service.handle_airport_schedule(airport, direction))
    if isinstance(result, JSONResponse):
        return result
    # Every AeroAPI page is billed: let the CDN answer all visitors of an
    # airport for ten minutes, and keep serving the last board while it refreshes.
    cache = "public, max-age=120, s-maxage=600, stale-while-revalidate=1200" if result.get("available") else "public, max-age=60, s-maxage=120"
    return JSONResponse(content=result, headers={"Cache-Control": cache})


@app.get("/api/airport-board")
def airport_board(airport: str = ""):
    result = execute(lambda: service.handle_airport_board(airport))
    if isinstance(result, JSONResponse):
        return result
    return JSONResponse(content=result, headers={"Cache-Control": "public, max-age=10, s-maxage=15, stale-while-revalidate=30"})


@app.get("/fetch-flights")
@app.get("/api/fetch-flights")
@app.get("/flights")
@app.get("/api/flights")
def flights(airport: str = "LFPG", date: str = "", mode: str = "departure"):
    from datetime import datetime, timezone

    selected_date = date or datetime.now(timezone.utc).strftime("%Y-%m-%d")
    return execute(lambda: service.handle_flights(airport, selected_date, mode))


@app.get("/live-flights")
@app.get("/api/live-flights")
def live_flights(
    lamin: float,
    lomin: float,
    lamax: float,
    lomax: float,
    time: int | None = None,
    fallback: bool = False,
):
    result = execute(lambda: service.handle_live_flights(lamin, lomin, lamax, lomax, time, fallback))
    if isinstance(result, JSONResponse) or time is not None or result.get("degraded"):
        return result
    # The viewport boxes are snapped to a grid by the client, so neighbouring
    # visitors share a key: let the CDN answer them for a few seconds and keep
    # serving the last snapshot while the slow upstream call refreshes.
    if fallback:
        # Local feed: refreshed every 5 to 10 s, so the CDN may only share it briefly.
        return JSONResponse(content=result, headers={"Cache-Control": "public, max-age=2, s-maxage=5, stale-while-revalidate=10"})
    return JSONResponse(content=result, headers={"Cache-Control": "public, max-age=5, s-maxage=10, stale-while-revalidate=40"})


# One OpenSky call for the whole world, shared by every visitor (ADR 0008).
@app.get("/api/global-snapshot")
def global_snapshot_route(layout: str = ""):
    result = execute(lambda: server.global_snapshot_payload(layout))
    if isinstance(result, JSONResponse):
        return result
    # The CDN answers all visitors for a minute and keeps serving the last
    # snapshot while one request refreshes it. A degraded answer is cached
    # only briefly so recovery is noticed quickly.
    cache = "public, max-age=10, s-maxage=10" if result.get("degraded") else "public, max-age=15, s-maxage=60, stale-while-revalidate=120"
    return JSONResponse(content=result, headers={"Cache-Control": cache})


@app.get("/api/global-routes")
def global_routes_route():
    result = execute(lambda: server.api_client.get_global_routes())
    if isinstance(result, JSONResponse):
        return result
    return JSONResponse(content=result, headers={"Cache-Control": "public, max-age=30, s-maxage=60, stale-while-revalidate=120"})


@app.get("/flight-route")
@app.get("/api/flight-route")
def flight_route(callsign: str = ""):
    return execute(lambda: service.handle_flight_route(callsign))


@app.get("/flight-info")
@app.get("/api/flight-info")
def flight_info(icao24: str = "", callsign: str = ""):
    return execute(lambda: service.handle_flight_info(icao24, callsign))


@app.get("/track")
@app.get("/api/track")
def track(icao24: str = "", time: int = 0, callsign: str = "", source: str = ""):
    return execute(lambda: service.handle_track(icao24, time, callsign, history_only=source == "history"))
