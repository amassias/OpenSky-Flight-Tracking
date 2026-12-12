"""Public ADS-B providers (adsb.lol, adsb.fi) for viewport, callsign and point queries, kept apart from the OpenSky client.

A mixin: the cache, request gate and provider-down timers it uses are created in OpenSkyClient.__init__.
"""
import os
import re
import time
from math import asin, ceil, cos, radians, sin, sqrt
from typing import Any, Dict, Iterable, Optional
import requests
from backend.errors import OpenSkyAPIError  # noqa: F401  (also imported from here by other modules)

LOCAL_CELL_DEGREES = 0.05

LOCAL_FEED_CACHE_SECONDS = 5.0

LOCAL_FEED_MAX_CELLS = 2

LOCAL_FEED_REFRESH_SECONDS = 8

def _is_military(db_flags: Any) -> bool:
    """True when bit 1 of a readsb `dbFlags` value is set (the military flag)."""
    return isinstance(db_flags, int) and not isinstance(db_flags, bool) and bool(db_flags & 1)


class PublicAdsbMixin:
    @staticmethod
    def _fix_age(aircraft: Dict[str, Any]) -> float:
        """Seconds since the position was observed; unknown ages sort as oldest."""
        age = aircraft.get("seen_pos", aircraft.get("seen"))
        return float(age) if isinstance(age, (int, float)) and not isinstance(age, bool) else float("inf")

    @staticmethod
    def _public_adsb_row(aircraft: Dict[str, Any], now_sec: int, feed: Optional[str] = None):
        """Convert a public readsb aircraft object to an OpenSky state vector."""
        altitude_ft = aircraft.get("alt_baro")
        on_ground = altitude_ft == "ground"
        baro_altitude = None if altitude_ft is None else (0.0 if on_ground else float(altitude_ft) * 0.3048 if isinstance(altitude_ft, (int, float)) else None)
        geo_altitude_ft = aircraft.get("alt_geom")
        geo_altitude = float(geo_altitude_ft) * 0.3048 if isinstance(geo_altitude_ft, (int, float)) else None
        speed_knots = aircraft.get("gs")
        velocity = float(speed_knots) * 0.514444 if isinstance(speed_knots, (int, float)) else None
        vertical_fpm = aircraft.get("baro_rate")
        vertical_rate = float(vertical_fpm) * 0.00508 if isinstance(vertical_fpm, (int, float)) else None
        seen_pos = aircraft.get("seen_pos")
        seen = aircraft.get("seen")

        details = {
            "registration": aircraft.get("r"),
            "aircraft_type": aircraft.get("t"),
            "aircraft_description": aircraft.get("desc"),
            "aircraft_owner": aircraft.get("ownOp"),
            "aircraft_year": aircraft.get("year"),
            "aircraft_category": aircraft.get("category"),
            "emergency": aircraft.get("emergency"),
            # Only bit 1 of the database flags (military). The other bits mark
            # privacy-listed or "interesting" airframes and are deliberately ignored.
            "military": True if _is_military(aircraft.get("dbFlags")) else None,
            "nav_qnh": aircraft.get("nav_qnh"),
            "nav_altitude_mcp": aircraft.get("nav_altitude_mcp"),
            "nav_heading": aircraft.get("nav_heading"),
            "nav_modes": aircraft.get("nav_modes"),
            "messages": aircraft.get("messages"),
            "rssi": aircraft.get("rssi"),
            "seen_seconds": aircraft.get("seen"),
            "seen_position_seconds": aircraft.get("seen_pos"),
            "nic": aircraft.get("nic"),
            "rc": aircraft.get("rc"),
            "nac_p": aircraft.get("nac_p"),
            "nac_v": aircraft.get("nac_v"),
            "sil": aircraft.get("sil"),
            "sil_type": aircraft.get("sil_type"),
            "source": aircraft.get("type"),
            "feed": feed,
        }
        details = {key: value for key, value in details.items() if value not in (None, "", [])}

        return [
            str(aircraft.get("hex") or "").lower(),
            str(aircraft.get("flight") or "").strip(),
            "Unknown",
            now_sec - int(float(seen_pos)) if isinstance(seen_pos, (int, float)) else None,
            now_sec - int(float(seen)) if isinstance(seen, (int, float)) else now_sec,
            aircraft.get("lon"),
            aircraft.get("lat"),
            baro_altitude,
            on_ground,
            velocity,
            aircraft.get("track"),
            vertical_rate,
            None,
            geo_altitude,
            aircraft.get("squawk"),
            False,
            0,
            aircraft.get("category"),
            details,
        ]

    @classmethod
    def _live_viewport_endpoints(cls, bbox: tuple) -> tuple[list[str], bool]:
        """Build provider requests that cover a viewport without a blind spot.

        The public ADS-B point APIs cap each circle at 250 NM. A single large
        point request therefore only returns aircraft around the map centre
        after a zoom-out. Split wider viewports into overlapping cells and
        merge the responses. The tile budget is deliberately bounded so a
        world view cannot turn into an unbounded request fan-out.
        """
        lat_min, lon_min, lat_max, lon_max = (float(value) for value in bbox)
        center_lat = (lat_min + lat_max) / 2
        center_lon = (lon_min + lon_max) / 2
        corner_distance = max(
            cls._distance_nm(center_lat, center_lon, lat_min, lon_min),
            cls._distance_nm(center_lat, center_lon, lat_min, lon_max),
            cls._distance_nm(center_lat, center_lon, lat_max, lon_min),
            cls._distance_nm(center_lat, center_lon, lat_max, lon_max),
        )
        try:
            radius_limit = float(os.getenv("SKYTRACE_LIVE_MAX_RADIUS_NM", "1000"))
        except (TypeError, ValueError):
            radius_limit = 1000.0
        radius_limit = max(50.0, min(2500.0, radius_limit))
        # Both public providers cap point queries at 250 NM. Keep every
        # fallback request within that limit even when the legacy radius
        # setting is larger.
        provider_radius = min(250.0, radius_limit)
        if corner_distance <= provider_radius:
            # Quantise the circle so visitors looking at nearly the same area
            # share one upstream request and one server cache entry. The
            # radius grows by the largest centre shift, so no corner is lost.
            quantised_lat = round(center_lat / LOCAL_CELL_DEGREES) * LOCAL_CELL_DEGREES
            quantised_lon = round(center_lon / LOCAL_CELL_DEGREES) * LOCAL_CELL_DEGREES
            shift_nm = cls._distance_nm(center_lat, center_lon, quantised_lat, quantised_lon)
            radius = min(provider_radius, ceil((corner_distance + shift_nm) / 5.0) * 5.0)
            endpoint = f"point/{quantised_lat:.2f}/{quantised_lon:.2f}/{max(5.0, radius):.1f}"
            return [endpoint], False

        # Keep each cell's diagonal below the provider radius. A 1.3 overlap
        # factor leaves enough margin for latitude/longitude distortion while
        # keeping the usual Europe view below a few dozen requests.
        cell_size_nm = provider_radius * 1.3
        height_nm = cls._distance_nm(lat_min, center_lon, lat_max, center_lon)
        width_nm = cls._distance_nm(center_lat, lon_min, center_lat, lon_max)
        rows = max(1, int(ceil(height_nm / cell_size_nm)))
        columns = max(1, int(ceil(width_nm / cell_size_nm)))
        try:
            max_tiles = int(float(os.getenv("SKYTRACE_LIVE_MAX_TILES", "36")))
        except (TypeError, ValueError):
            max_tiles = 36
        max_tiles = max(4, min(64, max_tiles))
        while rows * columns > max_tiles:
            if rows >= columns and rows > 1:
                rows -= 1
            elif columns > 1:
                columns -= 1
            else:
                break

        endpoints = []
        for row in range(rows):
            lat = lat_min + (row + 0.5) * (lat_max - lat_min) / rows
            for column in range(columns):
                lon = lon_min + (column + 0.5) * (lon_max - lon_min) / columns
                endpoints.append(f"point/{lat:.5f}/{lon:.5f}/{provider_radius:.1f}")
        return endpoints, True

    @staticmethod
    def _live_provider_url(provider: str, endpoint: str) -> str:
        """Public ReAPI hosts share one URL shape; adsb.fi spells it differently (v3, v2 is deprecated)."""
        if provider == "adsb.fi":
            kind, _, rest = endpoint.partition("/")
            if kind == "point":
                lat, lon, radius = rest.split("/")
                return f"https://opendata.adsb.fi/api/v3/lat/{lat}/lon/{lon}/dist/{radius}"
            # v3 only serves areas (callsign and hex answer 400, measured 2026-10-18).
            return f"https://opendata.adsb.fi/api/v2/{endpoint}"
        return f"https://api.{provider}/v2/{endpoint}"

    def _get_public_live_states(
        self,
        icao24_list: Optional[Iterable[str]] = None,
        bbox: Optional[tuple] = None,
        point: Optional[tuple] = None,
        callsign: Optional[str] = None,
    ):
        """Fetch live ADS-B positions from the public production fallback."""
        grid_coverage = False
        if callsign:
            endpoints = [f"callsign/{re.sub(r'[^A-Z0-9]', '', str(callsign).upper())[:8]}"]
        elif point:
            latitude, longitude, radius_nm = point
            endpoints = [f"point/{float(latitude):.4f}/{float(longitude):.4f}/{max(1.0, min(250.0, float(radius_nm))):.0f}"]
        elif icao24_list:
            codes = [str(code).lower() for code in list(icao24_list)[:50] if code]
            endpoints = [f"hex/{','.join(codes)}"]
        elif bbox:
            endpoints, grid_coverage = self._live_viewport_endpoints(bbox)
        else:
            raise OpenSkyAPIError("A bounding box or aircraft code is required for live fallback data.")

        # The endpoint list is generated in a stable row/column order, which
        # gives each viewport a deterministic cache key and request sequence.
        cache_key = "|".join(endpoints)
        now = time.time()
        # The Local feed (one or two cells) is short-lived so it can refresh
        # every 5 to 10 s; wider fallback grids keep the longer cache.
        local_feed = bool(bbox) and not callsign and not point and len(endpoints) <= LOCAL_FEED_MAX_CELLS
        default_cache_seconds = LOCAL_FEED_CACHE_SECONDS if local_feed else 15.0
        try:
            cache_seconds = max(5.0, float(os.getenv("SKYTRACE_LIVE_CACHE_SECONDS", str(default_cache_seconds))))
        except (TypeError, ValueError):
            cache_seconds = default_cache_seconds
        try:
            stale_seconds = max(cache_seconds, float(os.getenv("SKYTRACE_LIVE_STALE_SECONDS", "90")))
        except (TypeError, ValueError):
            stale_seconds = max(cache_seconds, 90.0)

        cached = self._live_cache.get(cache_key)
        if cached:
            age = now - float(cached.get("fetched_at", 0))
            if age <= cache_seconds:
                return cached["result"]

        # A provider rate limit applies to the function instance, so avoid
        # immediately repeating the same failed request. A stale exact
        # viewport is still useful to the map, but it is explicitly marked so
        # the UI never presents it as a fresh update.
        if now < self._live_provider_unavailable_until:
            if cached and now - float(cached.get("fetched_at", 0)) <= stale_seconds:
                stale_result = dict(cached["result"])
                stale_result["degraded"] = True
                stale_result["notice"] = "Live refresh delayed. Showing the last snapshot."
                return stale_result
            raise OpenSkyAPIError("Live aircraft providers are temporarily unavailable.", status_code=503)

        def fetch_endpoint(provider: str, endpoint: str):
            response_status = None
            try:
                try:
                    request_timeout = max(2.0, min(12.0, float(os.getenv("SKYTRACE_LIVE_REQUEST_TIMEOUT_SECONDS", "5"))))
                except (TypeError, ValueError):
                    request_timeout = 5.0
                response = self.session.get(
                    self._live_provider_url(provider, endpoint),
                    headers={
                        "Accept-Encoding": "gzip",
                        "User-Agent": "SkyTrace/2.0 (+https://github.com/amassias/OpenSky-Flight-Tracking; contact: massias.arthur@gmail.com)",
                    },
                    # A dead host should cost two seconds, not the full read budget.
                    timeout=(min(2.0, request_timeout), request_timeout),
                )
                response_status = getattr(response, "status_code", None)
                if isinstance(response_status, int) and response_status >= 400:
                    return None, response_status, None
                response.raise_for_status()
                payload = response.json()
                if isinstance(payload, dict) and "ac" not in payload and isinstance(payload.get("aircraft"), list):
                    payload["ac"] = payload["aircraft"]  # adsb.fi names the list "aircraft"
                if not isinstance(payload, dict) or not isinstance(payload.get("ac"), list):
                    raise ValueError("Invalid live aircraft response")
                return payload, response_status, None
            except (requests.RequestException, ValueError) as exc:
                return None, response_status, exc

        # The public ADS-B services apply per-IP request pacing. Send grid
        # cells sequentially through a shared gate instead of bursting them in
        # parallel; a six-cell airport-region grid still completes quickly,
        # while a wide map stays compliant with the providers' fair-use limits.
        try:
            tile_interval = max(0.0, min(5.0, float(os.getenv("SKYTRACE_LIVE_TILE_INTERVAL_SECONDS", "1.3"))))
        except (TypeError, ValueError):
            tile_interval = 1.3

        def request_tile(provider: str, endpoint: str):
            now_for_gate = time.time()
            wait_seconds = self._live_provider_next_request_at - now_for_gate
            if wait_seconds > 0:
                time.sleep(wait_seconds)
            self._live_provider_next_request_at = time.time() + tile_interval
            return fetch_endpoint(provider, endpoint)

        last_error = None
        last_status = None
        rate_limited = False
        rate_limit_payload: Dict[str, Any] = {}
        payloads = []
        provider = None
        try:
            failure_break_count = max(1, min(4, int(float(os.getenv("SKYTRACE_LIVE_FAILURE_BREAK_COUNT", "2")))))
        except (TypeError, ValueError):
            failure_break_count = 2
        providers = sorted(
            ("adsb.fi", "adsb.lol"),
            key=lambda name: self._live_provider_down_until.get(name, 0.0) > time.time(),
        )
        for candidate in providers:
            tile_results = []
            consecutive_failures = 0
            for endpoint in endpoints:
                tile_result = request_tile(candidate, endpoint)
                tile_results.append(tile_result)
                if tile_result[0] is None and (
                    tile_result[1] is None
                    or tile_result[1] >= 500
                    or tile_result[1] in (401, 403)
                ):
                    consecutive_failures += 1
                else:
                    consecutive_failures = 0
                # ADSB.lol uses 420 ("Enhance Your Calm") as another form of
                # rate limiting. Stop the grid immediately and let the stale
                # snapshot/circuit-breaker path handle the remaining cells.
                if tile_result[1] in (420, 429):
                    break
                # A provider outage on a wide viewport should not multiply a
                # five-second timeout by every grid cell. Try the alternate
                # public provider after a couple of consecutive failures.
                if consecutive_failures >= failure_break_count:
                    break
            candidate_payloads = [item[0] for item in tile_results if item[0] is not None]
            if not candidate_payloads:
                self._live_provider_down_until[candidate] = time.time() + 120
            if candidate_payloads:
                payloads = candidate_payloads
                provider = candidate
                failed_results = [item for item in tile_results if item[0] is None]
                for _, status, error in failed_results:
                    if status is not None:
                        last_status = status
                    if status in (420, 429):
                        rate_limited = True
                        rate_limit_payload = {
                            "retry_after_seconds": None,
                            "provider": candidate,
                        }
                    if error is not None:
                        last_error = error
                break
            for _, status, error in tile_results:
                if status is not None:
                    last_status = status
                if status in (420, 429):
                    rate_limited = True
                    rate_limit_payload = {
                        "retry_after_seconds": None,
                        "provider": candidate,
                    }
                if error is not None:
                    last_error = error
        if not payloads or provider is None:
            self._live_provider_unavailable_until = now + 15
            if rate_limited:
                raise OpenSkyAPIError(
                    "Live aircraft providers are rate limited.",
                    status_code=429,
                    payload=rate_limit_payload,
                ) from last_error
            raise OpenSkyAPIError("Live aircraft providers are temporarily unavailable.", status_code=503) from last_error

        now_sec = max(
            (int(payload.get("now")) for payload in payloads if isinstance(payload.get("now"), (int, float))),
            default=int(time.time() * 1000),
        )
        now_sec = int(now_sec / 1000) if now_sec > 10_000_000_000 else int(now_sec)
        aircraft_by_hex: Dict[str, Dict[str, Any]] = {}
        for payload in payloads:
            raw_time = payload.get("now")
            tile_time = float(raw_time) if isinstance(raw_time, (int, float)) else now_sec
            if tile_time > 10_000_000_000:
                tile_time /= 1000
            offset = max(0, now_sec - tile_time)
            for item in payload.get("ac") or []:
                if isinstance(item, dict) and item.get("hex"):
                    # `seen` is relative to this tile's clock, not the newest
                    # tile. Align ages before comparing or converting fixes.
                    item = {**item, **{
                        field: item[field] + offset for field in ("seen", "seen_pos")
                        if isinstance(item.get(field), (int, float))
                    }}
                    key = str(item["hex"]).lower()
                    known = aircraft_by_hex.get(key)
                    # Overlapping cells can report the same aircraft: keep the freshest fix.
                    if known is None or self._fix_age(item) <= self._fix_age(known):
                        aircraft_by_hex[key] = item
        aircraft = list(aircraft_by_hex.values())
        if bbox:
            lat_min, lon_min, lat_max, lon_max = (float(value) for value in bbox)
            aircraft = [
                item for item in aircraft
                if isinstance(item.get("lat"), (int, float))
                and isinstance(item.get("lon"), (int, float))
                and lat_min <= item["lat"] <= lat_max
                and lon_min <= item["lon"] <= lon_max
            ]

        # Wider grids make more provider calls, so slow their polling cadence
        # proportionally. This keeps the public fallback polite and avoids a
        # burst on every 20-second live tick after a zoom-out.
        refresh_after_seconds = LOCAL_FEED_REFRESH_SECONDS if local_feed else max(20, min(180, 20 * len(endpoints)))
        result = {
            "time": now_sec,
            "states": [self._public_adsb_row(item, now_sec, provider) for item in aircraft if item.get("hex")],
            "provider": provider,
            "refresh_after_seconds": refresh_after_seconds,
            "credit_cost": 0,
        }
        if grid_coverage:
            result["coverage_tiles"] = len(endpoints)
            result["coverage_complete"] = not any(item[0] is None for item in tile_results)
        self._live_provider_unavailable_until = 0.0
        if len(self._live_cache) >= 128:
            oldest_key = min(self._live_cache, key=lambda key: self._live_cache[key].get("fetched_at", 0))
            self._live_cache.pop(oldest_key, None)
        self._live_cache[cache_key] = {"fetched_at": now, "result": result}
        return result
