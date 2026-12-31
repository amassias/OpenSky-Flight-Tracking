#!/usr/bin/env python3
"""
OpenSky Flight Intelligence Server

Run with: python3 -m backend.server
Open: http://localhost:8000
"""

import http.server
import json
import math
import logging
import mimetypes
import os
import re
import socketserver
import time
from concurrent.futures import ThreadPoolExecutor
from datetime import date, datetime, timedelta, timezone
from urllib.parse import parse_qs, unquote, urlparse

from backend.local_env import load_local_env

from backend import aircraft_history
from backend import airport_live
from backend.api_client import OpenSkyAPIError, OpenSkyClient
from backend.registrations import looks_like_icao24, n_number_to_icao24
from backend.aircraft_types import AIRCRAFT_TYPES
from backend.data_loader import LIVE_AIRLINE_CALLSIGN, get_airline_name, load_airlines, load_airports, search_airports
from backend.api_handlers import ApiHandlersMixin
from backend.api_handlers import (  # noqa: F401  (re-exported: tests and callers use these names from backend.server)
    ALL_AIRPORTS,
    BOARD_RESPONSE_CACHE,
    BOARD_STALE_SECONDS,
    HISTORY_RESPONSE_CACHE,
    LIVE_SNAPSHOT_CACHE_SECONDS,
    POPULAR_AIRPORTS,
    _validate_airport_icao,
)
from backend.flight_detail import FlightDetailMixin
from backend.flight_logic import (
    _chunked,
    _validate_icao24,
    _extract_current_flight_leg,
    _iso_from_timestamp,
    _operations_match_current_flight,
    _parse_utc_date,
    _safe_float,
    _safe_int,
)

load_local_env()


BASE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
FRONTEND_DIST_DIR = os.path.join(BASE_DIR, "dist")
mimetypes.add_type("application/manifest+json", ".webmanifest")
PORT = int(os.getenv("PORT", "8000"))
# Reachable from this computer only, unless HOST says otherwise (0.0.0.0 for the local network).
HOST = os.getenv("HOST", "127.0.0.1")

print("Loading airports database...")
ALL_AIRPORTS = load_airports()
print(f"Loaded {len(ALL_AIRPORTS)} airports")

api_client = OpenSkyClient()


# Last good live board per airport, served (marked degraded) during a provider blip.

AIRCRAFT_TYPE_DESCRIPTIONS = AIRCRAFT_TYPES




_global_snapshot = None


def shared_global_snapshot():
    """The process-wide Global snapshot, shared by the local dev server and the Vercel function."""
    global _global_snapshot
    if _global_snapshot is None:
        from backend.global_snapshot import GlobalSnapshot
        _global_snapshot = GlobalSnapshot(lambda: api_client.get_global_states())
    return _global_snapshot


def global_snapshot_payload(layout: str = ""):
    """The Global snapshot as the browser asks for it: `columns`, or one row per aircraft."""
    from backend.global_snapshot import as_columns
    snapshot = shared_global_snapshot().get()
    return as_columns(snapshot) if layout == "columns" else snapshot


class ThreadingTCPServer(socketserver.ThreadingMixIn, socketserver.TCPServer):
    allow_reuse_address = True


class FlightServerHandler(ApiHandlersMixin, FlightDetailMixin, http.server.SimpleHTTPRequestHandler):
    def _client(self):
        return api_client

    def do_GET(self):
        parsed_path = urlparse(self.path)
        query_params = parse_qs(parsed_path.query)

        if parsed_path.path.startswith("/api/"):
            self._handle_api_request(parsed_path.path, query_params)
            return

        if parsed_path.path in ("/", "/index.html"):
            if os.path.exists(os.path.join(FRONTEND_DIST_DIR, "index.html")):
                self._serve_frontend_file("index.html", cache_seconds=0)
            else:
                self.send_error_response(404, "No frontend build. Run npm run build, or open the Vite server.")
            return

        if parsed_path.path.startswith("/assets/"):
            self._serve_frontend_file(parsed_path.path.lstrip("/"), cache_seconds=31536000)
            return

        if parsed_path.path.startswith("/static/"):
            # Prevent stale JS/CSS during active development; keep other assets cacheable.
            ext = os.path.splitext(parsed_path.path)[1].lower()
            if ext in (".js", ".css", ".map"):
                cache_seconds = 0
            else:
                cache_seconds = 86400
            self._serve_static_file(parsed_path.path.lstrip("/"), cache_seconds=cache_seconds)
            return

        if parsed_path.path == "/aircraft.svg":
            self._serve_static_file("static/aircraft.svg", cache_seconds=86400)
            return

        # Logos, silhouettes and other files copied from public/. A missing one is
        # an error: answering with the page would pass for a file that loaded.
        relative_path = unquote(parsed_path.path).lstrip("/")
        if os.path.splitext(relative_path)[1]:
            self._serve_frontend_file(relative_path, cache_seconds=0)
            return

        # The React client owns navigation. Serve its shell for unknown routes
        # whenever a production build is available.
        if os.path.exists(os.path.join(FRONTEND_DIST_DIR, "index.html")):
            self._serve_frontend_file("index.html", cache_seconds=0)
            return

        # Never fall through to the standard file server: it would list and serve
        # the working directory, .env included.
        self.send_error_response(404, "No frontend build. Run npm run build, or open the Vite server.")

    def do_HEAD(self):
        if urlparse(self.path).path.startswith("/api/"):
            self.send_error(405)
            return
        self.do_GET()

    def _handle_api_request(self, path, query_params):
        try:
            route = API_ROUTES.get(path)
            if route is None:
                self.send_error_response(404, f"Unknown API endpoint: {path}")
                return
            self.send_json_response(200, route(self, _Query(query_params)))
        except ValueError as exc:
            self.send_error_response(400, str(exc))
        except OpenSkyAPIError as exc:
            status = exc.status_code if exc.status_code in (400, 401, 403, 404, 429, 503) else 502
            self.send_error_response(status, str(exc), details=exc.payload)
        except Exception:
            # Same contract as the Vercel entry point: internals stay in the log.
            logging.exception("Unhandled SkyTrace API error")
            self.send_error_response(500, "Internal server error.")

    def send_json_response(self, status_code, data):
        self.send_response(status_code)
        self.send_header("Content-type", "application/json; charset=utf-8")
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.end_headers()
        if self.command != "HEAD":
            self.wfile.write(json.dumps(data, ensure_ascii=False).encode("utf-8"))

    def send_error_response(self, status_code, message, details=None):
        payload = {"success": False, "error": message}
        if details:
            payload["details"] = details
        self.send_json_response(status_code, payload)

    def _serve_static_file(self, relative_path, cache_seconds=0):
        target = os.path.abspath(os.path.join(BASE_DIR, relative_path))
        static_root = os.path.join(BASE_DIR, "static") + os.sep

        # Prevent path traversal
        if not target.startswith(static_root):
            self.send_error_response(403, "Forbidden")
            return

        if not os.path.exists(target) or not os.path.isfile(target):
            self.send_error_response(404, f"File not found: {relative_path}")
            return

        mime_type = mimetypes.guess_type(target)[0] or "application/octet-stream"

        with open(target, "rb") as fh:
            self.send_response(200)
            self.send_header("Content-type", mime_type)
            if cache_seconds > 0:
                self.send_header("Cache-Control", f"public, max-age={cache_seconds}")
            else:
                self.send_header("Cache-Control", "no-store")
            self.send_header("Content-Length", str(os.fstat(fh.fileno()).st_size))
            self.end_headers()
            if self.command != "HEAD":
                self.wfile.write(fh.read())

    def _serve_frontend_file(self, relative_path, cache_seconds=0):
        target = os.path.abspath(os.path.join(FRONTEND_DIST_DIR, relative_path))
        dist_root = os.path.abspath(FRONTEND_DIST_DIR)

        if not target.startswith(dist_root + os.sep) and target != dist_root:
            self.send_error_response(403, "Forbidden")
            return

        if not os.path.isfile(target):
            self.send_error_response(404, f"Frontend file not found: {relative_path}")
            return

        mime_type = mimetypes.guess_type(target)[0] or "application/octet-stream"
        with open(target, "rb") as fh:
            self.send_response(200)
            self.send_header("Content-type", mime_type)
            self.send_header("Cache-Control", f"public, max-age={cache_seconds}" if cache_seconds else "no-store")
            self.send_header("Content-Length", str(os.fstat(fh.fileno()).st_size))
            self.end_headers()
            if self.command != "HEAD":
                self.wfile.write(fh.read())

    def handle_health(self):
        return {
            "success": True,
            "airports_loaded": len(ALL_AIRPORTS),
            "credentials_configured": api_client.credentials_available(),
            "flightaware_configured": bool(os.getenv("FLIGHTAWARE_AEROAPI_KEY")),
            # Per-instance AeroAPI pages spent against the configured ceilings.
            "flightaware_budget": api_client.flightaware_budget_state(),
            # The map's live tiles come from public ADS-B feeds (fallback=1),
            # which need no OpenSky account; credentials only add history.
            "live_available": True,
            "server_time_utc": datetime.now(timezone.utc).isoformat(),
        }




























class _Query:
    """First value of each query parameter, with a default, so route lambdas stay one line."""

    def __init__(self, params):
        self._params = params

    def get(self, name, default=""):
        values = self._params.get(name)
        return values[0] if values else default


def _route_flights(handler, q):
    date_str = q.get("date", datetime.now(timezone.utc).strftime("%Y-%m-%d"))
    return handler.handle_flights(q.get("airport", "LFPG"), date_str, q.get("mode", "departure"))


def _route_search_airports(handler, q):
    limit = max(1, min(_safe_int(q.get("limit", "15"), default=15), 100))
    return handler.handle_search_airports(q.get("q").strip(), limit)


def _route_live_flights(handler, q):
    box = [q.get(name, None) for name in ("lamin", "lomin", "lamax", "lomax")]
    if None in box:
        raise ValueError("Missing bounding box parameters: lamin, lomin, lamax, lomax")
    fallback_only = q.get("fallback", "0").strip().lower() in {"1", "true", "yes"}
    return handler.handle_live_flights(*box, q.get("time", None), fallback_only)


# One entry per public endpoint; each takes (handler, query) and returns the JSON payload.
API_ROUTES = {
    "/api/health": lambda h, q: h.handle_health(),
    "/api/search-airports": _route_search_airports,
    "/api/map-airports": lambda h, q: h.handle_get_map_airports(),
    "/api/airports": lambda h, q: h.handle_get_popular_airports(),
    "/api/flights": _route_flights,
    "/api/fetch-flights": _route_flights,
    "/api/airport-charts": lambda h, q: h.handle_airport_charts(q.get("airport")),
    "/api/airport-conditions": lambda h, q: h.handle_airport_conditions(q.get("airport")),
    "/api/weather-advisories": lambda h, q: h.handle_weather_advisories(),
    "/api/weather-volcanoes": lambda h, q: h.handle_weather_volcanoes(),
    "/api/weather-stations": lambda h, q: h.handle_weather_stations(),
    "/api/weather-grid": lambda h, q: h.handle_weather_grid(q.get("field"), q.get("level")),
    "/api/aircraft-history": lambda h, q: h.handle_aircraft_history(q.get("icao24")),
    "/api/aircraft-flights": lambda h, q: h.handle_aircraft_flights(q.get("registration")),
    "/api/aircraft-lookup": lambda h, q: h.handle_aircraft_lookup(q.get("q")),
    "/api/emergencies": lambda h, q: h.handle_emergencies(shared_global_snapshot().get),
    "/api/aircraft-by-type": lambda h, q: h.handle_aircraft_by_type(q.get("types")),
    "/api/callsign-lookup": lambda h, q: h.handle_callsign_lookup(q.get("callsign")),
    "/api/airport-schedule": lambda h, q: h.handle_airport_schedule(q.get("airport"), q.get("direction", "departure")),
    "/api/airport-board": lambda h, q: h.handle_airport_board(q.get("airport")),
    "/api/global-snapshot": lambda h, q: global_snapshot_payload(q.get("layout")),
    "/api/global-routes": lambda h, q: api_client.get_global_routes(),
    "/api/live-flights": _route_live_flights,
    "/api/flight-route": lambda h, q: h.handle_flight_route(q.get("callsign")),
    "/api/flight-info": lambda h, q: h.handle_flight_info(q.get("icao24"), q.get("callsign")),
    "/api/track": lambda h, q: h.handle_track(
        q.get("icao24"), q.get("time", "0"), q.get("callsign"), history_only=q.get("source") == "history",
    ),
}


def run_server():
    with ThreadingTCPServer((HOST, PORT), FlightServerHandler) as httpd:
        print("\n" + "=" * 64)
        print("OpenSky Flight Intelligence Server")
        print("=" * 64)
        print(f"Server URL: http://localhost:{PORT}")
        print(f"Credentials configured: {'yes' if api_client.credentials_available() else 'no'}")
        print("Press Ctrl+C to stop")
        print("=" * 64 + "\n")

        try:
            httpd.serve_forever()
        except KeyboardInterrupt:
            print("\nServer stopped.")


if __name__ == "__main__":
    run_server()
