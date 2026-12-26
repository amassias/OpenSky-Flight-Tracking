"""FlightAware (AeroAPI) enrichment and its spending guard, kept apart from the OpenSky client.

On-demand only, never in the map polling loop. A mixin so the methods keep using the client's HTTP
session; the cache, request gate and spend counters are created in `OpenSkyClient.__init__`.
"""
import os
import time
from datetime import datetime, timedelta, timezone
from typing import Any, Dict, Optional
from urllib.parse import quote

import requests


class FlightAwareMixin:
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
        """One page (15 airline flights) of an airport's scheduled departures or arrivals,
        or of the flights that have already left it ("departed").

        Cached ten minutes per airport and direction. The result says why it is
        empty ("unconfigured", "budget", "error") so the board can explain it.
        """
        endpoint, hours_back = {
            "arrival": ("scheduled_arrivals", 1),
            "departed": ("departures", 12),
        }.get(direction, ("scheduled_departures", 2))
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

        start = datetime.now(timezone.utc) - timedelta(hours=hours_back)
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
