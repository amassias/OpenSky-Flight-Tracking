import os
import re
import time
import logging
from threading import Lock
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone
from math import asin, ceil, cos, radians, sin, sqrt
from typing import Any, Dict, Iterable, Optional
from urllib.parse import quote

import requests
from backend import flightaware
from backend.aircraft_tracks import AircraftTracks, TraceUnavailable
from backend.local_env import load_local_env

# Load environment variables
load_local_env()


# Local feed (ADR 0008): one or two 250 NM cells, refreshed every 5 to 10 s.
LOCAL_FEED_MAX_CELLS = 2
# Vercel cannot connect to opensky-network.org (measured 18 Oct 2026), while GitHub
# runners can. A scheduled workflow publishes the world here (the full refs/heads/
# path is needed because the branch name contains a slash); see
# .github/workflows/global-snapshot.yml.
PUBLISHED_SNAPSHOT_URL = (
    "https://raw.githubusercontent.com/amassias/OpenSky-Flight-Tracking/refs/heads/data/global-snapshot/snapshot.json"
)
# A published snapshot older than this is refused rather than shown as current.
PUBLISHED_SNAPSHOT_MAX_AGE_SECONDS = 45 * 60
# After an OpenSky outage, viewport requests go straight to the public providers for this long.
OPENSKY_DOWN_COOLDOWN_SECONDS = 120
LOCAL_FEED_CACHE_SECONDS = 5.0
LOCAL_FEED_REFRESH_SECONDS = 8
LOCAL_CELL_DEGREES = 0.05


def _is_military(db_flags: Any) -> bool:
    """True when bit 1 of a readsb `dbFlags` value is set (the military flag)."""
    return isinstance(db_flags, int) and not isinstance(db_flags, bool) and bool(db_flags & 1)


class OpenSkyAPIError(Exception):
    """API-level error with optional status code and metadata."""

    def __init__(self, message: str, status_code: Optional[int] = None, payload: Optional[Dict[str, Any]] = None):
        super().__init__(message)
        self.status_code = status_code
        self.payload = payload or {}


class OpenSkyClient:
    def __init__(self):
        self.client_id = os.getenv("OPEN_SKY_CLIENT_ID")
        self.client_secret = os.getenv("OPEN_SKY_CLIENT_SECRET")
        self.token: Optional[str] = None
        self.token_expiry = 0.0
        self.oauth_unavailable_until = 0.0
        self.session = requests.Session()
        self._route_cache: Dict[str, tuple[float, Optional[Dict[str, Any]]]] = {}
        # Live map requests are usually repeated for the same quantised
        # viewport. Keep a short in-process cache so a polling tick or a
        # resize cannot turn into a burst of provider requests. Vercel may
        # create more than one function instance, so this is an optimisation
        # and the server layer still keeps its own stale snapshot fallback.
        self._live_cache: Dict[str, Dict[str, Any]] = {}
        self._live_provider_unavailable_until = 0.0
        # Providers that just failed outright are tried last for a while, so a
        # dead one no longer costs a full timeout on every viewport load.
        self._live_provider_down_until: Dict[str, float] = {}
        self._live_provider_next_request_at = 0.0
        # OpenSky's authenticated states endpoint is the only live source that
        # accepts the complete viewport bounding box. Keep a separate cache and
        # a small request gate for the Vercel proxy so a pan/zoom burst cannot
        # spend the daily credits on near-identical boxes.
        self._opensky_live_cache: Dict[str, Dict[str, Any]] = {}
        self._opensky_live_next_request_at = 0.0
        # When OpenSky cannot be reached at all (Vercel's addresses are not
        # always accepted), further viewport requests would each wait out a
        # timeout before using the public providers. Skip it for a while.
        self._opensky_down_until = 0.0
        # FlightAware is an on-demand enrichment source. Keep it completely
        # outside the map polling loop and cache both positive and empty
        # responses so a user opening the same aircraft again cannot spend a
        # second API call during the provider's retry window.
        self._flightaware_cache: Dict[str, Dict[str, Any]] = {}
        self._flightaware_next_request_at = 0.0
        # AeroAPI bills per result set beyond the Personal tier's $5/month
        # allowance and offers no usage endpoint, so every page is counted
        # here against a monthly and an hourly ceiling. The counters are per
        # function instance; CDN caching of the airport schedule keeps the
        # number of instances that actually reach AeroAPI small.
        self._flightaware_pages: Dict[str, int] = {}
        self._flightaware_schedule_cache: Dict[str, Dict[str, Any]] = {}
        self._aircraft_flights_cache: Dict[str, Dict[str, Any]] = {}
        self._aircraft_registry_cache: Dict[str, tuple[float, Optional[Dict[str, Any]]]] = {}
        self._tracks = AircraftTracks(self.session)
        self._emergency_cache: Dict[str, Any] = {}
        self._emergency_lock = Lock()
        self._emergency_retry_at = 0.0

        if not self.client_id or not self.client_secret:
            print("Warning: OpenSky credentials not found in environment variables.")

    def credentials_available(self) -> bool:
        return bool(self.client_id and self.client_secret)

    def _get_token(self) -> str:
        """Retrieve or refresh the OAuth2 access token."""
        if not self.credentials_available():
            raise OpenSkyAPIError(
                "Missing OpenSky credentials. Set OPEN_SKY_CLIENT_ID and OPEN_SKY_CLIENT_SECRET.",
                status_code=401,
            )

        current_time = time.time()
        if self.token and current_time < self.token_expiry:
            return self.token

        url = "https://auth.opensky-network.org/auth/realms/opensky-network/protocol/openid-connect/token"
        data = {
            "grant_type": "client_credentials",
            "client_id": self.client_id,
            "client_secret": self.client_secret,
        }

        try:
            auth_timeout = float(os.getenv("OPEN_SKY_AUTH_TIMEOUT_SECONDS", "5"))
            response = self.session.post(url, data=data, timeout=auth_timeout)
        except requests.RequestException as exc:
            raise OpenSkyAPIError(
                f"Error getting OpenSky token: {exc}",
                payload={"authentication_unreachable": True},
            ) from exc

        if response.status_code >= 400:
            detail = response.text.strip()
            raise OpenSkyAPIError(
                f"Token request failed ({response.status_code}). {detail}",
                status_code=response.status_code,
                payload={"detail": detail},
            )

        token_data = response.json()
        self.token = token_data.get("access_token")
        if not self.token:
            raise OpenSkyAPIError("OpenSky token response did not include access_token.")

        # OpenSky tokens usually expire in 1800 seconds. Renew one minute early.
        self.token_expiry = current_time + token_data.get("expires_in", 1800) - 60
        return self.token

    def _authorization_headers(self) -> Dict[str, str]:
        """Prefer OAuth, with a short anonymous fallback when auth is unreachable."""
        if not self.credentials_available() or time.time() < self.oauth_unavailable_until:
            return {}

        try:
            token = self._get_token()
        except OpenSkyAPIError as exc:
            if not exc.payload.get("authentication_unreachable"):
                raise

            # OpenSky officially permits anonymous API requests. Avoid retrying an
            # unreachable OAuth host on every request in the same server instance.
            fallback_seconds = int(os.getenv("OPEN_SKY_AUTH_FALLBACK_SECONDS", "300"))
            self.oauth_unavailable_until = time.time() + fallback_seconds
            return {}

        return {"Authorization": f"Bearer {token}"}

    def _make_request(
        self,
        method: str,
        endpoint: str,
        *,
        params: Optional[Dict[str, Any]] = None,
        data: Optional[Dict[str, Any]] = None,
        not_found_value: Any = None,
        timeout_sec: int = 30,
    ) -> Any:
        """Make an API request with OAuth when available and useful error semantics."""
        proxy_secret = os.getenv("OPEN_SKY_PROXY_SECRET") if os.getenv("VERCEL") else None
        proxy_base_url = os.getenv("OPEN_SKY_PROXY_BASE_URL", "").rstrip("/")
        deployment_host = os.getenv("VERCEL_URL")
        if not proxy_base_url and deployment_host:
            proxy_base_url = f"https://{deployment_host}"
        using_proxy = bool(proxy_secret and proxy_base_url)

        if using_proxy:
            url = f"{proxy_base_url}/api/opensky-proxy"
            request_params = {"endpoint": endpoint}
            if params:
                request_params.update(params)
        else:
            url = f"https://opensky-network.org/api{endpoint}"
            request_params = params

        # A Vercel proxy failure is deterministic for this request (the OpenSky
        # host can block hyperscaler egress), so do not spend a second timeout
        # retrying it before the caller can use its fallback.
        request_attempts = 1 if using_proxy else 2
        # A cold Vercel proxy may need one round trip for OAuth and another for
        # the states request. Three seconds caused every first wide-viewport
        # request to fall back to a centre-radius provider before the proxy
        # could finish. Keep a bounded ten-second window so complete-bbox
        # coverage wins while an actual outage still degrades gracefully.
        proxy_timeout = float(os.getenv("OPEN_SKY_PROXY_TIMEOUT_SECONDS", "10"))
        request_timeout = min(timeout_sec, max(1.0, proxy_timeout)) if using_proxy else timeout_sec

        for attempt in range(request_attempts):
            headers = (
                {"X-SkyTrace-Proxy-Secret": str(proxy_secret)}
                if using_proxy
                else self._authorization_headers()
            )

            try:
                response = self.session.request(
                    method,
                    url,
                    headers=headers,
                    params=request_params,
                    data=data,
                    timeout=request_timeout,
                )
            except requests.RequestException as exc:
                if attempt == 0:
                    continue
                raise OpenSkyAPIError(f"OpenSky request failed: {exc}") from exc

            if response.status_code == 401 and attempt == 0 and headers and not using_proxy:
                # Token might be stale; force refresh and retry once.
                self.token = None
                continue

            if response.status_code == 404:
                if not_found_value is not None:
                    return not_found_value
                raise OpenSkyAPIError("OpenSky resource not found", status_code=404)

            if response.status_code == 429:
                retry_after = response.headers.get("X-Rate-Limit-Retry-After-Seconds")
                remaining = response.headers.get("X-Rate-Limit-Remaining")
                message = "OpenSky rate limit exceeded."
                if retry_after:
                    message += f" Retry after {retry_after}s."
                raise OpenSkyAPIError(
                    message,
                    status_code=429,
                    payload={
                        "retry_after_seconds": retry_after,
                        "rate_limit_remaining": remaining,
                    },
                )

            if response.status_code >= 400:
                detail = response.text.strip()
                raise OpenSkyAPIError(
                    f"OpenSky request failed ({response.status_code}): {detail}",
                    status_code=response.status_code,
                    payload={"detail": detail},
                )

            if not response.content:
                return None

            content_type = response.headers.get("Content-Type", "")
            body_text = response.text.strip()

            if "application/json" in content_type or body_text.startswith(("{", "[", '"')):
                parsed = response.json()
                if isinstance(parsed, str):
                    raise OpenSkyAPIError(
                        "OpenSky returned a textual JSON response.",
                        status_code=502,
                        payload={"response_preview": parsed[:240]},
                    )
                if using_proxy and isinstance(parsed, dict) and response.headers.get("X-SkyTrace-Auth"):
                    parsed = dict(parsed)
                    parsed["_skytrace_auth_mode"] = response.headers.get("X-SkyTrace-Auth")
                return parsed

            return body_text

        raise OpenSkyAPIError("OpenSky request failed after retries")

    @staticmethod
    def _distance_nm(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
        """Return great-circle distance in nautical miles."""
        dlat = radians(lat2 - lat1)
        dlon = radians(lon2 - lon1)
        a = sin(dlat / 2) ** 2 + cos(radians(lat1)) * cos(radians(lat2)) * sin(dlon / 2) ** 2
        return 3440.065 * 2 * asin(sqrt(a))

    @staticmethod
    def _states_credit_cost(bbox: Optional[tuple]) -> int:
        """Return OpenSky's documented credit cost for a viewport."""
        if not bbox:
            return 4
        lat_min, lon_min, lat_max, lon_max = (float(value) for value in bbox)
        area = max(0.0, lat_max - lat_min) * max(0.0, lon_max - lon_min)
        if area <= 25:
            return 1
        if area <= 100:
            return 2
        if area <= 400:
            return 3
        return 4

    @classmethod
    def _states_refresh_seconds(cls, bbox: Optional[tuple]) -> int:
        """Choose a polling interval that leaves headroom in a free quota.

        The standard OpenSky allowance is 4,000 credits per endpoint/day. A
        target of 3,000 credits keeps room for an occasional manual refresh or
        a selected-flight lookup while still updating small airport views
        about every 30 seconds.
        """
        try:
            daily_budget = int(float(os.getenv("SKYTRACE_OPENSKY_DAILY_BUDGET", "3000")))
        except (TypeError, ValueError):
            daily_budget = 3000
        daily_budget = max(1, min(4000, daily_budget))
        cost = cls._states_credit_cost(bbox)
        interval = int((24 * 60 * 60 * cost + daily_budget - 1) / daily_budget)
        return max(30, min(300, interval))

    @classmethod
    def _states_anonymous_refresh_seconds(cls, bbox: Optional[tuple]) -> int:
        """Keep the documented 400-credit anonymous bucket below its limit."""
        cost = cls._states_credit_cost(bbox)
        # Five minutes is enough for a small airport box; wider boxes use a
        # longer interval so even four-credit requests stay under 400/day.
        return max(300, int((24 * 60 * 60 * cost + 399) / 400))

    @staticmethod
    def _state_params(icao24_list: Optional[Iterable[str]], bbox: Optional[tuple], extended: bool, time_sec: Optional[int]) -> Dict[str, Any]:
        params: Dict[str, Any] = {}
        if icao24_list:
            params["icao24"] = [str(code).lower() for code in list(icao24_list)[:50] if code]
        if bbox:
            params.update({"lamin": bbox[0], "lomin": bbox[1], "lamax": bbox[2], "lomax": bbox[3]})
        if extended:
            params["extended"] = 1
        if time_sec is not None:
            params["time"] = int(time_sec)
        return params

    @staticmethod
    def _state_cache_key(params: Dict[str, Any]) -> str:
        parts = []
        for key in sorted(params):
            value = params[key]
            if isinstance(value, list):
                value = ",".join(str(item) for item in value)
            parts.append(f"{key}={value}")
        return "&".join(parts) or "all"

    def _vercel_opensky_proxy_enabled(self) -> bool:
        if not os.getenv("VERCEL"):
            return False
        if not os.getenv("OPEN_SKY_PROXY_SECRET"):
            return False
        return bool(os.getenv("OPEN_SKY_PROXY_BASE_URL") or os.getenv("VERCEL_URL"))

    def _get_opensky_live_states(self, params: Dict[str, Any], bbox: Optional[tuple]):
        """Fetch a complete viewport through the authenticated Vercel proxy."""
        key = self._state_cache_key(params)
        refresh_seconds = self._states_refresh_seconds(bbox)
        now = time.time()
        cached = self._opensky_live_cache.get(key)
        if cached:
            age = now - float(cached.get("fetched_at", 0))
            if age <= refresh_seconds:
                return cached["result"]

        try:
            min_interval = max(1.2, float(os.getenv("SKYTRACE_OPENSKY_MIN_INTERVAL_SECONDS", "5")))
        except (TypeError, ValueError):
            min_interval = 5.0
        if now < self._opensky_live_next_request_at:
            if cached and now - float(cached.get("fetched_at", 0)) <= max(refresh_seconds * 3, 120):
                stale = dict(cached["result"])
                stale["degraded"] = True
                stale["notice"] = "OpenSky refresh throttled. Showing the last viewport snapshot."
                return stale
            raise OpenSkyAPIError(
                "OpenSky live refresh is being throttled.",
                status_code=503,
                payload={"retry_after_seconds": max(1, int(self._opensky_live_next_request_at - now))},
            )

        result = self._make_request("GET", "/states/all", params=params)
        if not isinstance(result, dict):
            raise OpenSkyAPIError("OpenSky returned an invalid live state response.", status_code=502)
        result = dict(result)
        anonymous = result.pop("_skytrace_auth_mode", None) == "anonymous"
        if anonymous:
            refresh_seconds = max(refresh_seconds, self._states_anonymous_refresh_seconds(bbox))
        result["provider"] = "opensky-anonymous" if anonymous else "opensky"
        result["credit_cost"] = self._states_credit_cost(bbox)
        result["refresh_after_seconds"] = refresh_seconds
        self._opensky_live_next_request_at = now + min_interval
        if len(self._opensky_live_cache) >= 64:
            oldest_key = min(self._opensky_live_cache, key=lambda item: self._opensky_live_cache[item].get("fetched_at", 0))
            self._opensky_live_cache.pop(oldest_key, None)
        self._opensky_live_cache[key] = {"fetched_at": now, "result": result}
        return result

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

    @staticmethod
    def _history_request_timeout() -> float:
        """Bound airport-history waits so the live snapshot can take over."""
        try:
            return max(2.0, min(15.0, float(os.getenv("SKYTRACE_HISTORY_TIMEOUT_SECONDS", "6"))))
        except (TypeError, ValueError):
            return 6.0

    def get_departures(self, airport_icao: str, begin_timestamp: int, end_timestamp: int):
        params = {
            "airport": airport_icao,
            "begin": int(begin_timestamp),
            "end": int(end_timestamp),
        }
        return self._make_request(
            "GET",
            "/flights/departure",
            params=params,
            not_found_value=[],
            timeout_sec=self._history_request_timeout(),
        )

    def get_callsign_route(self, callsign: str) -> Optional[Dict[str, Any]]:
        """Resolve a live callsign to its current scheduled origin/destination.

        This is a deliberately small, on-demand lookup. It is only called after
        a user selects a live aircraft and is cached briefly to avoid repeated
        provider requests while the map refreshes.
        """
        if os.getenv("SKYTRACE_ROUTE_LOOKUP_ENABLED", "1").strip().lower() in {"0", "false", "no", "off"}:
            return None

        normalized = "".join(str(callsign or "").upper().split())
        if not normalized or len(normalized) > 16 or not all(character.isalnum() or character in "-_" for character in normalized):
            return None

        now = time.time()
        cached = self._route_cache.get(normalized)
        if cached and cached[0] > now:
            return cached[1]

        base_url = os.getenv("SKYTRACE_ROUTE_API_BASE_URL", "https://api.adsbdb.com/v0/callsign").rstrip("/")
        url = f"{base_url}/{quote(normalized, safe='')}"
        try:
            timeout = float(os.getenv("SKYTRACE_ROUTE_TIMEOUT_SECONDS", "4"))
            response = self.session.get(
                url,
                headers={
                    "Accept": "application/json",
                    "User-Agent": "SkyTrace/2.0 (+https://github.com/amassias/OpenSky-Flight-Tracking; route lookup)",
                },
                timeout=timeout,
            )
            if response.status_code == 404 or response.status_code >= 400:
                result = None
            else:
                payload = response.json()
                flight_route = ((payload or {}).get("response") or {}).get("flightroute") if isinstance(payload, dict) else None
                result = self._normalize_callsign_route(flight_route, normalized)
        except (requests.RequestException, ValueError, TypeError):
            result = None

        # Cache both successful and empty responses for a short period so an
        # unknown callsign cannot create a request on every detail render.
        ttl = max(30, float(os.getenv("SKYTRACE_ROUTE_CACHE_SECONDS", "300")))
        if len(self._route_cache) >= 256:
            oldest_key = min(self._route_cache, key=lambda key: self._route_cache[key][0])
            self._route_cache.pop(oldest_key, None)
        self._route_cache[normalized] = (now + ttl, result)
        return result

    def _recent_live_row(self, code: str, max_age_seconds: float = 60.0) -> Optional[list]:
        """Newest cached live row for this hex that carries a profile."""
        now = time.time()
        best = None
        best_time = -1.0
        for cached in list(self._live_cache.values()):
            fetched_at = float(cached.get("fetched_at", 0))
            if now - fetched_at > max_age_seconds or fetched_at <= best_time:
                continue
            result = cached.get("result")
            for row in (result.get("states") if isinstance(result, dict) else None) or []:
                if (
                    isinstance(row, list) and row and str(row[0]).lower() == code
                    and len(row) > 18 and isinstance(row[18], dict) and row[18].get("registration")
                ):
                    best, best_time = row, fetched_at
                    break
        return best

    def get_aircraft_profile(self, icao24: str) -> Optional[Dict[str, Any]]:
        """Fetch a rich, on-demand profile for one selected aircraft.

        The public ADS-B ``hex`` endpoint includes registration, type,
        operator and signal fields that are not part of an OpenSky state
        vector. The normal live cache makes repeated clicks inexpensive, and
        callers treat a missing profile as an enrichment failure.
        """
        code = str(icao24 or "").strip().lower()
        if len(code) != 6:
            return None
        # The aircraft was almost always just drawn on the map, so its row
        # (with the transponder registration) is already in the live cache.
        # Reusing it skips the provider gate shared with map tiles, which
        # otherwise delays or refuses this lookup right after a map refresh.
        cached_row = self._recent_live_row(code)
        if cached_row is not None:
            profile = cached_row[18] if len(cached_row) > 18 and isinstance(cached_row[18], dict) else {}
            return {"state": cached_row, "profile": profile, "provider": "cache"}
        try:
            result = self._get_public_live_states(icao24_list=[code])
        except (OpenSkyAPIError, ValueError, TypeError):
            return None
        if not isinstance(result, dict):
            return None
        rows = result.get("states") or []
        if not rows:
            return None
        row = rows[0]
        if not isinstance(row, list) or not row:
            return None
        profile = row[18] if len(row) > 18 and isinstance(row[18], dict) else {}
        return {
            "state": row,
            "profile": profile,
            "provider": result.get("provider"),
        }

    # FlightAware record selection lives in backend/flightaware.py; these keep the old names.
    _flightaware_ident = staticmethod(flightaware._flightaware_ident)
    _provider_timestamp = staticmethod(flightaware._provider_timestamp)
    _pick_flightaware_flight = staticmethod(flightaware._pick_flightaware_flight)
    _flightaware_airport = staticmethod(flightaware._flightaware_airport)
    _normalize_flightaware_flight = staticmethod(flightaware._normalize_flightaware_flight)

    @staticmethod
    def _flightaware_api_key() -> str:
        if os.getenv("SKYTRACE_FLIGHTAWARE_ENABLED", "1").strip().lower() in {"0", "false", "no", "off"}:
            return ""
        return (os.getenv("FLIGHTAWARE_AEROAPI_KEY") or "").strip()

    @staticmethod
    def _budget_setting(name: str, default: int) -> int:
        try:
            return max(0, int(float(os.getenv(name, str(default)))))
        except (TypeError, ValueError):
            return default

    def _flightaware_budget_allows(self, pages: int = 1) -> bool:
        """True when `pages` more result sets stay within the configured ceilings.

        Defaults: 600 pages a month (about $3 at $0.005 a page, inside the
        $5 Personal allowance with room for selected-aircraft lookups) and
        60 an hour so a crawler cannot spend the month in one afternoon.
        """
        now = datetime.now(timezone.utc)
        month, hour = now.strftime("m%Y-%m"), now.strftime("h%Y-%m-%dT%H")
        # Forget old periods so the counter dictionary stays tiny.
        for key in [key for key in self._flightaware_pages if key not in (month, hour)]:
            self._flightaware_pages.pop(key, None)
        monthly = self._budget_setting("SKYTRACE_AEROAPI_MONTHLY_PAGES", 600)
        hourly = self._budget_setting("SKYTRACE_AEROAPI_HOURLY_PAGES", 60)
        return (self._flightaware_pages.get(month, 0) + pages <= monthly
                and self._flightaware_pages.get(hour, 0) + pages <= hourly)

    def _flightaware_spend(self, pages: int = 1) -> None:
        now = datetime.now(timezone.utc)
        for key in (now.strftime("m%Y-%m"), now.strftime("h%Y-%m-%dT%H")):
            self._flightaware_pages[key] = self._flightaware_pages.get(key, 0) + pages

    def flightaware_budget_state(self) -> Dict[str, int]:
        now = datetime.now(timezone.utc)
        return {
            "month_pages": self._flightaware_pages.get(now.strftime("m%Y-%m"), 0),
            "month_limit": self._budget_setting("SKYTRACE_AEROAPI_MONTHLY_PAGES", 600),
            "hour_pages": self._flightaware_pages.get(now.strftime("h%Y-%m-%dT%H"), 0),
            "hour_limit": self._budget_setting("SKYTRACE_AEROAPI_HOURLY_PAGES", 60),
        }

    def get_aircraft_registry(self, query: str) -> Optional[Dict[str, Any]]:
        """Current registry entry for an ICAO24 hex code or a registration (ADSBDB, free, keyless).

        Gives the registered owner and operator code today; the bundled
        snapshots supply the history. Cached for a day, misses for six hours.
        """
        key = "".join(str(query or "").upper().split())
        if not key or len(key) > 12 or not all(character.isalnum() or character == "-" for character in key):
            return None
        now = time.time()
        cached = self._aircraft_registry_cache.get(key)
        if cached and cached[0] > now:
            return cached[1]
        result: Optional[Dict[str, Any]] = None
        try:
            response = self.session.get(
                f"https://api.adsbdb.com/v0/aircraft/{quote(key, safe='')}",
                headers={"Accept": "application/json", "User-Agent": "SkyTrace/2.0 (+https://github.com/amassias/OpenSky-Flight-Tracking; registry lookup)"},
                timeout=5,
            )
            payload = response.json() if response.status_code == 200 else None
            body = payload.get("response") if isinstance(payload, dict) else None
            # An unknown aircraft answers {"response": "unknown aircraft"}: a string, not an object.
            aircraft = body.get("aircraft") if isinstance(body, dict) else None
            if isinstance(aircraft, dict):
                result = {
                    "icao24": str(aircraft.get("mode_s") or "").lower() or None,
                    "registration": aircraft.get("registration"),
                    "type": aircraft.get("type"), "type_code": aircraft.get("icao_type"),
                    "manufacturer": aircraft.get("manufacturer"),
                    "owner": aircraft.get("registered_owner"),
                    "owner_country": aircraft.get("registered_owner_country_name"),
                    "operator_code": aircraft.get("registered_owner_operator_flag_code"),
                }
                result = {name: value for name, value in result.items() if value}
        except (requests.RequestException, ValueError, TypeError):
            result = None
        if len(self._aircraft_registry_cache) >= 512:
            self._aircraft_registry_cache.pop(min(self._aircraft_registry_cache, key=lambda item: self._aircraft_registry_cache[item][0]), None)
        self._aircraft_registry_cache[key] = (now + (86_400 if result else 21_600), result)
        return result

    def get_flightaware_aircraft_flights(self, registration: str) -> Dict[str, Any]:
        """Recent flights of one airframe (about the last ten days), newest first.

        One AeroAPI result set (15 flights, $0.005), cached an hour per tail and
        counted against the same page budget as the airport boards.
        """
        ident = self._flightaware_ident(registration)
        if not ident:
            return {"available": False, "reason": "invalid", "flights": []}
        now = time.time()
        cached = self._aircraft_flights_cache.get(ident)
        if cached and now - cached["fetched_at"] < 3600:
            return cached["result"]

        def stale_or(reason: str) -> Dict[str, Any]:
            if cached and now - cached["fetched_at"] < 6 * 3600:
                return {**cached["result"], "stale": True}
            return {"available": False, "reason": reason, "flights": []}

        api_key = self._flightaware_api_key()
        if not api_key:
            return {"available": False, "reason": "unconfigured", "flights": []}
        if not self._flightaware_budget_allows(1):
            return stale_or("budget")
        self._flightaware_spend(1)
        try:
            response = self.session.get(
                f"https://aeroapi.flightaware.com/aeroapi/flights/{quote(ident, safe='')}",
                params={"max_pages": 1},
                headers={
                    "Accept": "application/json", "x-apikey": api_key,
                    "User-Agent": "SkyTrace/2.0 (+https://github.com/amassias/OpenSky-Flight-Tracking; airframe flights)",
                },
                timeout=8,
            )
            if response.status_code >= 400:
                return stale_or("error")
            payload = response.json()
        except (requests.RequestException, ValueError):
            return stale_or("error")
        flights = []
        for item in (payload.get("flights") if isinstance(payload, dict) else None) or []:
            if isinstance(item, dict):
                flights.append(self._normalize_flightaware_flight(item, ident))
        flights.sort(key=lambda flight: self._provider_timestamp(flight.get("actual_out") or flight.get("scheduled_out")) or 0, reverse=True)
        result = {"available": True, "flights": flights, "fetched_at": int(now)}
        if len(self._aircraft_flights_cache) >= 128:
            self._aircraft_flights_cache.pop(min(self._aircraft_flights_cache, key=lambda item: self._aircraft_flights_cache[item]["fetched_at"]), None)
        self._aircraft_flights_cache[ident] = {"fetched_at": now, "result": result}
        return result

    def get_flightaware_airport_schedule(self, airport_icao: str, direction: str) -> Dict[str, Any]:
        """One page (15 airline flights) of an airport's scheduled departures or arrivals.

        Cached ten minutes per airport and direction. The result says why it is
        empty ("unconfigured", "budget", "error") so the board can explain it.
        """
        endpoint = "scheduled_arrivals" if direction == "arrival" else "scheduled_departures"
        key = f"{airport_icao}:{endpoint}"
        now = time.time()
        cached = self._flightaware_schedule_cache.get(key)
        try:
            ttl = max(60.0, float(os.getenv("SKYTRACE_SCHEDULE_CACHE_SECONDS", "600")))
        except (TypeError, ValueError):
            ttl = 600.0
        if cached and now - cached["fetched_at"] < ttl:
            return cached["result"]

        def stale_or(reason: str) -> Dict[str, Any]:
            # A recent board beats an empty one while the provider or budget is unavailable.
            if cached and now - cached["fetched_at"] < 3 * ttl:
                return {**cached["result"], "stale": True}
            return {"available": False, "reason": reason, "flights": []}

        api_key = self._flightaware_api_key()
        if not api_key:
            return {"available": False, "reason": "unconfigured", "flights": []}
        if not self._flightaware_budget_allows(1):
            return stale_or("budget")

        start = datetime.now(timezone.utc) - timedelta(hours=1 if endpoint == "scheduled_arrivals" else 2)
        self._flightaware_spend(1)
        try:
            response = self.session.get(
                f"https://aeroapi.flightaware.com/aeroapi/airports/{quote(airport_icao, safe='')}/flights/{endpoint}",
                params={"type": "Airline", "max_pages": 1, "start": start.strftime("%Y-%m-%dT%H:%M:%SZ")},
                headers={
                    "Accept": "application/json",
                    "x-apikey": api_key,
                    "User-Agent": "SkyTrace/2.0 (+https://github.com/amassias/OpenSky-Flight-Tracking; airport board)",
                },
                timeout=8,
            )
            if response.status_code >= 400:
                return stale_or("error")
            payload = response.json()
        except (requests.RequestException, ValueError):
            return stale_or("error")

        rows = payload.get(endpoint) if isinstance(payload, dict) else None
        flights = []
        for item in rows or []:
            if not isinstance(item, dict):
                continue
            flight = self._normalize_flightaware_flight(item, str(item.get("ident") or ""))
            flights.append(flight)
            # A visitor who then selects this aircraft must not cost a second
            # lookup: seed the per-flight cache under its ATC callsign.
            for ident in {self._flightaware_ident(item.get("atc_ident")), self._flightaware_ident(item.get("ident_icao"))} - {""}:
                self._flightaware_cache[ident] = {"checked_at": now, "expires_at": now + ttl, "result": flight}
        result = {"available": True, "flights": flights, "fetched_at": int(now)}
        if len(self._flightaware_schedule_cache) >= 128:
            oldest = min(self._flightaware_schedule_cache, key=lambda item: self._flightaware_schedule_cache[item]["fetched_at"])
            self._flightaware_schedule_cache.pop(oldest, None)
        self._flightaware_schedule_cache[key] = {"fetched_at": now, "result": result}
        return result

    def get_flightaware_details(
        self,
        callsign: str,
        registration: Optional[str] = None,
    ) -> Optional[Dict[str, Any]]:
        """Fetch one operational FlightAware record after a user selects an aircraft.

        The key is server-side only. A successful response is cached for 15
        minutes (24 hours for completed/cancelled flights), while empty or
        failed lookups are cached for the retry window. This keeps FlightAware
        outside the live map polling path and protects a free-plan allowance.
        """
        api_key = self._flightaware_api_key()
        if not api_key:
            return None

        primary_ident = self._flightaware_ident(callsign) or self._flightaware_ident(registration)
        if not primary_ident:
            return None
        registration_ident = self._flightaware_ident(registration)
        now = time.time()
        cached = self._flightaware_cache.get(primary_ident)
        if cached and now < float(cached.get("expires_at", 0)):
            result = cached.get("result")
            return result if isinstance(result, dict) else None

        try:
            min_retry = max(30.0, float(os.getenv("FLIGHTAWARE_MIN_RETRY_SECONDS", "900")))
        except (TypeError, ValueError):
            min_retry = 900.0
        if cached and now - float(cached.get("checked_at", 0)) < min_retry:
            result = cached.get("result")
            return result if isinstance(result, dict) else None

        # A small process-wide gate protects a burst of different aircraft
        # selections. The browser's React query cache provides the primary
        # deduplication; this gate is the serverless-instance safety net.
        try:
            min_interval = max(1.0, float(os.getenv("FLIGHTAWARE_MIN_INTERVAL_SECONDS", "5")))
        except (TypeError, ValueError):
            min_interval = 5.0
        if now < self._flightaware_next_request_at:
            if cached:
                result = cached.get("result")
                return result if isinstance(result, dict) else None
            return None

        candidates = [primary_ident]
        if registration_ident and registration_ident not in candidates:
            candidates.append(registration_ident)
        try:
            timeout = max(2.0, min(10.0, float(os.getenv("FLIGHTAWARE_TIMEOUT_SECONDS", "5"))))
        except (TypeError, ValueError):
            timeout = 5.0

        selected: Optional[Dict[str, Any]] = None
        queried_ident = primary_ident
        for ident in candidates:
            if not self._flightaware_budget_allows(1):
                break
            self._flightaware_spend(1)
            url = f"https://aeroapi.flightaware.com/aeroapi/flights/{quote(ident, safe='')}"
            try:
                response = self.session.get(
                    url,
                    headers={
                        "Accept": "application/json",
                        "x-apikey": api_key,
                        "User-Agent": "SkyTrace/2.0 (+https://github.com/amassias/OpenSky-Flight-Tracking; FlightAware enrichment)",
                    },
                    timeout=timeout,
                )
                if response.status_code in (401, 403, 404, 429):
                    continue
                response.raise_for_status()
                payload = response.json()
                if not isinstance(payload, dict):
                    continue
                selected = self._pick_flightaware_flight(payload, callsign, registration)
                queried_ident = ident
                if selected:
                    break
            except (requests.RequestException, ValueError, TypeError):
                continue

        self._flightaware_next_request_at = now + min_interval
        result: Optional[Dict[str, Any]] = None
        if selected:
            result = self._normalize_flightaware_flight(selected, queried_ident)

        try:
            cache_ttl = max(60.0, float(os.getenv("FLIGHTAWARE_CACHE_TTL_SECONDS", "900")))
            stable_ttl = max(cache_ttl, float(os.getenv("FLIGHTAWARE_STABLE_CACHE_TTL_SECONDS", "86400")))
        except (TypeError, ValueError):
            cache_ttl, stable_ttl = 900.0, 86_400.0
        status = str((result or {}).get("status") or "").lower()
        stable = bool((result or {}).get("actual_in")) or status.startswith(("arriv", "land", "cancel", "divert"))
        expires_at = now + (stable_ttl if stable else cache_ttl)
        if stable:
            # A finished leg stops being the current one when the next flight
            # under the same callsign starts (daily flights, shuttles). Keep it
            # two hours past its arrival at most, never less than the normal TTL.
            arrived = self._provider_timestamp((result or {}).get("actual_in"))
            if arrived is not None:
                expires_at = max(now + cache_ttl, min(expires_at, arrived + 2 * 3600))
        if len(self._flightaware_cache) >= 256:
            oldest_key = min(self._flightaware_cache, key=lambda key: self._flightaware_cache[key].get("checked_at", 0))
            self._flightaware_cache.pop(oldest_key, None)
        self._flightaware_cache[primary_ident] = {
            "checked_at": now,
            "expires_at": expires_at if result else now + min_retry,
            "result": result,
        }
        return result

    @staticmethod
    def _normalize_callsign_route(flight_route: Any, callsign: str) -> Optional[Dict[str, Any]]:
        if not isinstance(flight_route, dict):
            return None

        airline = flight_route.get("airline") if isinstance(flight_route.get("airline"), dict) else {}

        def airport_value(key: str, field: str):
            airport = flight_route.get(key)
            if not isinstance(airport, dict):
                return None
            value = airport.get(field)
            return value if value not in (None, "") else None

        departure = airport_value("origin", "icao_code")
        arrival = airport_value("destination", "icao_code")
        if not departure and not arrival:
            return None

        return {
            "callsign": str(flight_route.get("callsign") or callsign).strip(),
            "airline_code": str(airline.get("icao") or "").strip().upper() or None,
            "airline_name": str(airline.get("name") or "").strip() or None,
            "departure_airport": str(departure).strip().upper() if departure else None,
            "departure_airport_iata": airport_value("origin", "iata_code"),
            "departure_airport_name": airport_value("origin", "name"),
            "departure_airport_city": airport_value("origin", "municipality"),
            "departure_latitude": airport_value("origin", "latitude"),
            "departure_longitude": airport_value("origin", "longitude"),
            "arrival_airport": str(arrival).strip().upper() if arrival else None,
            "arrival_airport_iata": airport_value("destination", "iata_code"),
            "arrival_airport_name": airport_value("destination", "name"),
            "arrival_airport_city": airport_value("destination", "municipality"),
            "arrival_latitude": airport_value("destination", "latitude"),
            "arrival_longitude": airport_value("destination", "longitude"),
            "route_source": "callsign",
            "route_provider": "ADSBDB",
        }

    def get_arrivals(self, airport_icao: str, begin_timestamp: int, end_timestamp: int):
        params = {
            "airport": airport_icao,
            "begin": int(begin_timestamp),
            "end": int(end_timestamp),
        }
        return self._make_request(
            "GET",
            "/flights/arrival",
            params=params,
            not_found_value=[],
            timeout_sec=self._history_request_timeout(),
        )

    def get_states(
        self,
        icao24_list: Optional[Iterable[str]] = None,
        bbox: Optional[tuple] = None,
        *,
        extended: bool = False,
        time_sec: Optional[int] = None,
    ):
        params = self._state_params(icao24_list, bbox, extended, time_sec)

        # The authenticated proxy can return the complete visible bounding
        # box in one request. This fixes the zoom-out coverage gap caused by a
        # point-radius fallback that only covered the map centre.
        if os.getenv("VERCEL") and time_sec is None and self._vercel_opensky_proxy_enabled():
            if time.time() < self._opensky_down_until:
                return self._get_public_live_states(icao24_list=icao24_list, bbox=bbox)
            try:
                return self._get_opensky_live_states(params, bbox)
            except OpenSkyAPIError as exc:
                # A rate limit or local throttle is not an outage; anything
                # else means OpenSky or its proxy did not answer.
                if exc.status_code not in (429, 503):
                    self._opensky_down_until = time.time() + OPENSKY_DOWN_COOLDOWN_SECONDS
                # Public ADS-B providers remain the resilience path when the
                # proxy or OpenSky itself is briefly unavailable.
                return self._get_public_live_states(icao24_list=icao24_list, bbox=bbox)

        # Vercel cannot route directly to OpenSky's single public IP when the
        # private proxy is not configured. Keep live traffic available through
        # the public ADS-B fallback in that case.
        if os.getenv("VERCEL") and time_sec is None:
            return self._get_public_live_states(icao24_list=icao24_list, bbox=bbox)

        try:
            return self._make_request("GET", "/states/all", params=params)
        except OpenSkyAPIError:
            if os.getenv("VERCEL") and time_sec is None:
                return self._get_public_live_states(icao24_list=icao24_list, bbox=bbox)
            raise

    def _get_published_global_states(self, url: str) -> Dict[str, Any]:
        """Read the world snapshot a scheduled workflow publishes (no OpenSky call from Vercel)."""
        def read(**kwargs):
            try:
                response = self.session.get(url, timeout=10, **kwargs)
                response.raise_for_status()
                result = response.json()
            except (requests.RequestException, ValueError) as exc:
                raise OpenSkyAPIError(f"Published global snapshot unavailable: {exc}", status_code=502) from exc
            if not isinstance(result, dict) or not isinstance(result.get("states"), list):
                raise OpenSkyAPIError("Published global snapshot has an unexpected shape.", status_code=502)
            return result

        def recent(result):
            taken_at = result.get("time")
            return type(taken_at) in (int, float) and -60 <= time.time() - taken_at <= PUBLISHED_SNAPSHOT_MAX_AGE_SECONDS

        result = read()
        if not recent(result) and url == PUBLISHED_SNAPSHOT_URL:
            # A mutable branch URL can still serve the previous publication.
            # Share the retry URL across instances for one minute.
            result = read(params={"refresh": int(time.time()) // 60})
        if not recent(result):
            raise OpenSkyAPIError("The published global snapshot is too old to show as current.", status_code=503)
        return {**result, "provider": "opensky-published", "credit_cost": 0}

    def get_global_states(self) -> Dict[str, Any]:
        """Fetch every aircraft in the world with one unbounded OpenSky call.

        Goes through the private proxy on Vercel (OAuth2 stays server-side).
        There is deliberately no public ADS-B fallback: those providers are
        capped at a 250 NM radius, so the caller keeps its last snapshot instead.
        """
        published_url = os.getenv("SKYTRACE_GLOBAL_SNAPSHOT_URL") or (PUBLISHED_SNAPSHOT_URL if os.getenv("VERCEL") else "")
        if published_url and published_url != "off":
            return self._get_published_global_states(published_url)
        result = self._make_request("GET", "/states/all", params={"extended": 1})
        if not isinstance(result, dict):
            raise OpenSkyAPIError("OpenSky returned an invalid global state response.", status_code=502)
        result = dict(result)
        anonymous = result.pop("_skytrace_auth_mode", None) == "anonymous"
        result["provider"] = "opensky-anonymous" if anonymous else "opensky"
        result["credit_cost"] = self._states_credit_cost(None)
        return result

    def get_live_fallback_states(self, bbox: tuple):
        """Fetch one provider-safe live tile without waiting on OpenSky."""
        return self._get_public_live_states(bbox=bbox)

    def _emergency_payload(self, code, refresh=False):
        # Some edge caches retain an old empty response. Retry with a changing
        # query key rather than presenting that old snapshot as a current result.
        response = self.session.get(f"https://api.adsb.lol/v2/sqk/{code}", timeout=(2, 4),
                                    params={"_": int(time.time())} if refresh else None)
        response.raise_for_status()
        payload = response.json()
        if not isinstance(payload, dict) or not isinstance(payload.get("ac"), list):
            raise ValueError("invalid_payload")
        raw_time = float(payload["now"])
        feed_time = int(raw_time / 1000 if raw_time > 10_000_000_000 else raw_time)
        if abs(time.time() - feed_time) > 120:
            raise ValueError("stale_snapshot")
        return payload, feed_time

    def _separate_emergency_payload(self):
        # A complete snapshot requires all three codes. A failed code cannot
        # silently turn into an empty global result.
        with ThreadPoolExecutor(max_workers=3) as executor:
            results = list(executor.map(lambda code: self._emergency_payload(code, True), ("7500", "7600", "7700")))
        newest_time = max(timestamp for _, timestamp in results)
        aircraft = {}
        for payload, timestamp in results:
            for item in payload["ac"]:
                if not isinstance(item, dict):
                    continue
                hex_code = str(item.get("hex") or "").lower()
                if not re.fullmatch(r"[0-9a-f]{6}", hex_code) or not isinstance(item.get("seen"), (int, float)):
                    continue
                adjusted = {**item, "seen": item["seen"] + newest_time - timestamp}
                if isinstance(item.get("seen_pos"), (int, float)):
                    adjusted["seen_pos"] = item["seen_pos"] + newest_time - timestamp
                if hex_code not in aircraft or adjusted["seen"] < aircraft[hex_code]["seen"]:
                    aircraft[hex_code] = adjusted
        return {"ac": list(aircraft.values())}, newest_time

    def get_emergency_states(self):
        """Share a bounded global request; keep failures distinct from empty skies."""
        with self._emergency_lock:
            now = time.time()
            cached = self._emergency_cache.get("result")
            if cached and now < self._emergency_cache.get("expires_at", 0):
                return dict(cached)
            if now < self._emergency_retry_at:
                return self._emergency_last_snapshot(now)
            failure = "upstream"
            retry_seconds = 30
            for attempt in range(2):
                try:
                    if attempt and failure in {"http_400", "http_404", "http_422", "invalid_payload", "stale_snapshot"}:
                        payload, feed_time = self._separate_emergency_payload()
                    else:
                        payload, feed_time = self._emergency_payload("7500,7600,7700", refresh=attempt > 0)
                    completed_at = time.time()
                    rows = []
                    seen_codes = set()
                    for item in payload["ac"]:
                        if not isinstance(item, dict) or str(item.get("squawk")) not in {"7500", "7600", "7700"}:
                            continue
                        if not isinstance(item.get("seen"), (int, float)) or not 0 <= item["seen"] <= 60:
                            continue
                        try:
                            row = self._public_adsb_row(item, feed_time)
                            if not re.fullmatch(r"[0-9a-f]{6}", str(row[0])) or row[0] in seen_codes:
                                continue
                            seen_codes.add(row[0])
                            rows.append(row)
                        except (ValueError, TypeError, OverflowError):
                            logging.warning("emergency_feed invalid_aircraft_row")
                    result = {"time": feed_time, "observed_at": feed_time, "last_success_at": int(completed_at),
                              "states": rows, "provider": "adsb.lol", "status": "fresh", "retry_after_seconds": 60}
                    self._emergency_cache = {"expires_at": completed_at + 60, "result": result}
                    self._emergency_retry_at = 0
                    return dict(result)
                except requests.Timeout:
                    failure = "timeout"
                except requests.HTTPError as exc:
                    status = getattr(exc.response, "status_code", None)
                    failure = f"http_{status}"
                    if status == 429:
                        try:
                            retry_seconds = max(30, min(300, int(exc.response.headers.get("Retry-After", 30))))
                        except (ValueError, TypeError):
                            pass
                        break
                    if status and status < 500 and status not in {400, 404, 422}:
                        break
                except requests.RequestException:
                    failure = "connection"
                except (ValueError, TypeError, KeyError, OverflowError) as exc:
                    failure = "stale_snapshot" if str(exc) == "stale_snapshot" else "invalid_payload"
                if attempt == 0:
                    logging.warning("emergency_feed retry failure=%s", failure)
                    time.sleep(0.5)
            now = time.time()
            self._emergency_retry_at = now + retry_seconds
            logging.warning("emergency_feed failure=%s retry_after=%s", failure, retry_seconds)
            return self._emergency_last_snapshot(now)

    def _emergency_last_snapshot(self, now):
        cached = self._emergency_cache.get("result")
        retry_after = max(1, int(self._emergency_retry_at - now))
        if cached and 0 <= now - cached["time"] <= 300:
            return {**cached, "status": "delayed", "retry_after_seconds": retry_after}
        raise OpenSkyAPIError("Worldwide signals could not be refreshed. Please try again shortly.",
                              status_code=503, payload={"retry_after_seconds": retry_after})

    def get_live_callsign_states(self, callsign: str):
        """The aircraft currently flying under one callsign, wherever it is."""
        return self._get_public_live_states(callsign=callsign)

    def get_live_point_states(self, latitude: float, longitude: float, radius_nm: float):
        """Every aircraft within one public-provider circle (at most 250 NM)."""
        return self._get_public_live_states(point=(latitude, longitude, radius_nm))

    def get_track(self, icao24: str, time_sec: int, callsign: str = ""):
        if os.getenv("VERCEL"):
            return self._get_public_track(icao24, callsign) if int(time_sec) == 0 else {}

        params = {
            "icao24": str(icao24).lower(),
            "time": int(time_sec),
        }

        # Some docs mention /tracks, while examples use /tracks/all. Try /tracks/all first.
        opensky_error = None
        for endpoint in ("/tracks/all", "/tracks"):
            try:
                result = self._make_request("GET", endpoint, params=params, not_found_value={})
                if result and result.get("path"):
                    return {**result, "source": "opensky"}
                break
            except OpenSkyAPIError as exc:
                opensky_error = exc
                if endpoint == "/tracks/all" and exc.status_code in (400, 404, 429, 500, 502, 503):
                    continue
                break

        # OpenSky's anonymous tracks endpoint is rate-limited and often empty.
        # For the current flight (time=0) try independent public trace sources.
        if int(time_sec) == 0:
            try:
                fallback = self._get_public_track(icao24, callsign)
                if fallback:
                    return fallback
            except OpenSkyAPIError:
                # A provider failure must remain retryable even when OpenSky
                # answered an empty success rather than an explicit error.
                raise
        if opensky_error:
            raise opensky_error
        return {}

    def _get_public_track(self, icao24: str, callsign: str = ""):
        try:
            return self._tracks.get(icao24, callsign)
        except TraceUnavailable as exc:
            raise OpenSkyAPIError(str(exc), status_code=503) from exc

    def get_flights_by_aircraft(self, icao24: str, begin_timestamp: int, end_timestamp: int):
        params = {
            "icao24": str(icao24).lower(),
            "begin": int(begin_timestamp),
            "end": int(end_timestamp),
        }
        return self._make_request("GET", "/flights/aircraft", params=params, not_found_value=[])

    def get_flights_all(self, begin_timestamp: int, end_timestamp: int):
        params = {
            "begin": int(begin_timestamp),
            "end": int(end_timestamp),
        }
        return self._make_request("GET", "/flights/all", params=params, not_found_value=[])
