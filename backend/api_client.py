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
from backend.public_adsb import PublicAdsbMixin
from backend.emergency_feed import EmergencyFeedMixin
from backend.flightaware_client import FlightAwareMixin
from backend.errors import OpenSkyAPIError  # noqa: F401  (also imported from here by other modules)
from backend.local_env import load_local_env

# Load environment variables
load_local_env()


# Local feed (ADR 0008): one or two 250 NM cells, refreshed every 5 to 10 s.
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




class OpenSkyClient(PublicAdsbMixin, EmergencyFeedMixin, FlightAwareMixin):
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

    def get_aircraft_registry(self, query: str, required: bool = False) -> Optional[Dict[str, Any]]:
        """Current registry entry for an ICAO24 hex code or a registration (ADSBDB, free, keyless).

        Gives the registered owner and operator code today; the bundled
        snapshots supply the history. Cached for a day, misses for six hours.
        None means "no such airframe"; an outage is never cached and, with
        `required`, raises instead of looking like an unknown aircraft.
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
            if response.status_code == 429 or response.status_code >= 500:
                return self._registry_unavailable(required)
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
            return self._registry_unavailable(required)
        if len(self._aircraft_registry_cache) >= 512:
            self._aircraft_registry_cache.pop(min(self._aircraft_registry_cache, key=lambda item: self._aircraft_registry_cache[item][0]), None)
        self._aircraft_registry_cache[key] = (now + (86_400 if result else 21_600), result)
        return result


    @staticmethod
    def _registry_unavailable(required: bool) -> None:
        if required:
            raise OpenSkyAPIError("The aircraft registry is unavailable right now.", status_code=503)
        return None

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

    def get_live_callsign_states(self, callsign: str):
        """The aircraft currently flying under one callsign, wherever it is."""
        return self._get_public_live_states(callsign=callsign)

    def get_live_point_states(self, latitude: float, longitude: float, radius_nm: float):
        """Every aircraft within one public-provider circle (at most 250 NM)."""
        return self._get_public_live_states(point=(latitude, longitude, radius_nm))

    def get_track(self, icao24: str, time_sec: int, callsign: str = ""):
        if os.getenv("VERCEL"):
            if int(time_sec) != 0:
                return {}
            # Public traces first; when they are down or empty, OpenSky's own track (through the proxy).
            public_error = None
            try:
                public = self._get_public_track(icao24, callsign)
                if public:
                    return public
            except OpenSkyAPIError as exc:
                public_error = exc
            try:
                result = self._make_request("GET", "/tracks/all", params={"icao24": str(icao24).lower(), "time": 0}, not_found_value={})
                if result and result.get("path"):
                    return {**result, "source": "opensky"}
            except OpenSkyAPIError as exc:
                if public_error:
                    reasons = list((public_error.payload or {}).get("reasons", [])) + [f"opensky: HTTP {exc.status_code} ({str(exc)[:100]})"]
                    raise OpenSkyAPIError(str(public_error), status_code=503, payload={"reasons": reasons}) from exc
                raise
            if public_error:
                reasons = list((public_error.payload or {}).get("reasons", [])) + ["opensky: no track"]
                raise OpenSkyAPIError(str(public_error), status_code=503, payload={"reasons": reasons}) from public_error
            return {}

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
            raise OpenSkyAPIError(str(exc), status_code=503, payload={"reasons": exc.reasons}) from exc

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
