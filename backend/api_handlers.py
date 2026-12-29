"""API endpoint logic (airports, live traffic, flights, airframes), split out of the HTTP handler.

A mixin: `self._client()` is supplied by the handler, so this module has no global client and
tests can still replace the one in `backend.server`.
"""
import math
import os
import time
from datetime import date, datetime, timedelta, timezone
from backend import aircraft_history
from backend import airport_live
from backend import weather
from backend.api_client import OpenSkyAPIError
from backend.registrations import looks_like_icao24, n_number_to_icao24
from backend.data_loader import get_airline_name, live_airline, load_airports, search_airports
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
from backend.type_index import aircraft_of
from backend.global_snapshot import snapshot_emergencies

ALL_AIRPORTS = load_airports()

BOARD_RESPONSE_CACHE = {}

BOARD_STALE_SECONDS = 300

HISTORY_RESPONSE_CACHE = {}

LIVE_SNAPSHOT_CACHE_SECONDS = 60

POPULAR_AIRPORTS = [
    "LFPG",
    "LFPO",
    "EGLL",
    "EHAM",
    "EDDF",
    "LEMD",
    "LIRF",
    "LSZH",
    "KJFK",
    "KLAX",
    "OMDB",
    "RJTT",
]

def _validate_airport_icao(icao: str) -> str:
    airport = (icao or "").strip().upper()
    if len(airport) != 4 or not airport.isalnum():
        raise ValueError("Airport ICAO must be a 4-character code.")
    if airport not in ALL_AIRPORTS:
        raise ValueError(f"Airport {airport} was not found in the local airport database.")
    return airport


def _remember_history(key, expires_at, response):
    """Keep a history answer, dropping the one that expires first once 128 are held."""
    if key not in HISTORY_RESPONSE_CACHE and len(HISTORY_RESPONSE_CACHE) >= 128:
        HISTORY_RESPONSE_CACHE.pop(min(HISTORY_RESPONSE_CACHE, key=lambda item: HISTORY_RESPONSE_CACHE[item][0]), None)
    HISTORY_RESPONSE_CACHE[key] = (expires_at, response)


class ApiHandlersMixin:
    def _airport_payload(self, icao):
        record = ALL_AIRPORTS.get(icao)
        if not record:
            return {
                "icao": icao,
                "iata": "",
                "name": icao,
                "display_name": icao,
                "country": "",
                "region": "",
                "latitude": None,
                "longitude": None,
            }

        return {
            "icao": icao,
            "iata": record.get("iata", ""),
            "name": record.get("name") or icao,
            "display_name": record.get("display_name") or icao,
            "country": record.get("country", ""),
            "region": record.get("region", ""),
            "city": record.get("city"), "timezone": record.get("timezone"),
            "airport_type": record.get("airport_type"), "scheduled_service": record.get("scheduled_service"),
            "military_designation": record.get("military_designation"), "website": record.get("website"),
            "metadata_source": record.get("metadata_source"),
            "latitude": _safe_float(record.get("latitude")),
            "longitude": _safe_float(record.get("longitude")),
        }

    def handle_search_airports(self, query, limit):
        if not query:
            return self.handle_get_popular_airports()[: min(limit, 12)]

        results = search_airports(query, limit=limit, popular=POPULAR_AIRPORTS)
        return [{**self._airport_payload(icao), "match": match} for icao, match in results]

    def handle_get_popular_airports(self):
        return [self._airport_payload(icao) for icao in POPULAR_AIRPORTS if icao in ALL_AIRPORTS]

    def handle_get_map_airports(self):
        airports = [self._airport_payload(icao) for icao in ALL_AIRPORTS]
        return [airport for airport in airports
                if airport["latitude"] is not None and airport["longitude"] is not None
                and -90 <= airport["latitude"] <= 90 and -180 <= airport["longitude"] <= 180]

    def _state_row_to_object(self, row):
        def idx(i):
            return row[i] if len(row) > i else None

        state = {
            "icao24": idx(0),
            "callsign": (idx(1) or "").strip(),
            "origin_country": idx(2),
            "time_position": idx(3),
            "last_contact": idx(4),
            "longitude": idx(5),
            "latitude": idx(6),
            "baro_altitude": idx(7),
            "on_ground": idx(8),
            "velocity": idx(9),
            "true_track": idx(10),
            "vertical_rate": idx(11),
            "sensors": idx(12),
            "geo_altitude": idx(13),
            "squawk": idx(14),
            "spi": idx(15),
            "position_source": idx(16),
            "category": idx(17),
        }
        # Public ADS-B fallbacks append a sanitised aircraft profile after the
        # standard OpenSky state-vector fields. Native OpenSky rows remain
        # unchanged and simply have no profile to merge.
        profile = idx(18)
        if isinstance(profile, dict):
            state.update(profile)
        return state

    def _parse_states(self, states_list):
        parsed = []
        for state in states_list or []:
            if len(state) > 6 and state[5] is not None and state[6] is not None:
                parsed_state = self._state_row_to_object(state)
                parsed_state["data_source"] = "live-nearby"
                airline_code, airline_name = live_airline(parsed_state.get("callsign"))
                if airline_name:
                    parsed_state["airline_code"] = airline_code
                    parsed_state["airline_name"] = airline_name
                parsed.append(parsed_state)
        return parsed

    def _airport_name(self, icao):
        if not icao:
            return None
        entry = ALL_AIRPORTS.get(str(icao).upper())
        return entry.get("display_name") if entry else str(icao).upper()

    def _normalize_flight(self, flight, mode):
        callsign = (flight.get("callsign") or "").strip()
        airline_code = ""
        if len(callsign) >= 3:
            code = "".join(ch for ch in callsign[:3] if ch.isalpha())
            airline_code = code.upper()

        departure_airport = (flight.get("estDepartureAirport") or "").strip().upper() or None
        arrival_airport = (flight.get("estArrivalAirport") or "").strip().upper() or None
        first_seen = _safe_int(flight.get("firstSeen"))
        last_seen = _safe_int(flight.get("lastSeen"))
        primary_time = first_seen if mode == "departure" else last_seen
        if primary_time is None:
            primary_time = first_seen or last_seen

        normalized = {
            "icao24": (flight.get("icao24") or "").strip().lower(),
            "callsign": callsign,
            "airline_code": airline_code,
            "airline_name": get_airline_name(airline_code) if airline_code else "",
            "first_seen": first_seen,
            "last_seen": last_seen,
            "first_seen_iso": _iso_from_timestamp(first_seen),
            "last_seen_iso": _iso_from_timestamp(last_seen),
            "primary_time": primary_time,
            "primary_time_iso": _iso_from_timestamp(primary_time),
            "departure_airport": departure_airport,
            "departure_airport_name": self._airport_name(departure_airport),
            "arrival_airport": arrival_airport,
            "arrival_airport_name": self._airport_name(arrival_airport),
            "route_source": "opensky" if departure_airport or arrival_airport else "unknown",
            "route_provider": "OpenSky" if departure_airport or arrival_airport else None,
            "status": "unknown",
            "latitude": None,
            "longitude": None,
            "baro_altitude": None,
            "geo_altitude": None,
            "velocity": None,
            "true_track": None,
            "vertical_rate": None,
            "on_ground": None,
            "category": None,
            # Backward compatibility for previous frontend fields
            "dep_timestamp": first_seen,
            "dep_time_local": _iso_from_timestamp(first_seen),
            "arr_airport": arrival_airport,
        }

        return normalized

    def _enrich_live_states(self, flights):
        if not flights:
            return

        now_ts = int(time.time())

        candidates = []
        for flight in flights:
            icao24 = flight.get("icao24")
            anchor_time = flight.get("last_seen") or flight.get("first_seen")
            if not icao24 or anchor_time is None:
                continue

            # Live state vectors are useful mostly for recent movements.
            if now_ts - anchor_time <= 36 * 3600:
                candidates.append(icao24)

        if not candidates:
            return

        unique_candidates = sorted(set(candidates))
        state_by_icao = {}

        for chunk in _chunked(unique_candidates, 50):
            states_payload = self._client().get_states(icao24_list=chunk, extended=True)
            for state_row in states_payload.get("states", []) or []:
                state = self._state_row_to_object(state_row)
                if state.get("icao24"):
                    state_by_icao[state["icao24"].lower()] = state

        for flight in flights:
            icao = flight.get("icao24")
            if not icao:
                continue

            state = state_by_icao.get(icao)
            if not state:
                # If no live state now, infer a broad status from timestamps.
                if flight.get("last_seen") and now_ts - flight["last_seen"] > 3600:
                    flight["status"] = "completed"
                continue

            flight.update(
                {
                    "latitude": state.get("latitude"),
                    "longitude": state.get("longitude"),
                    "baro_altitude": state.get("baro_altitude"),
                    "geo_altitude": state.get("geo_altitude"),
                    "velocity": state.get("velocity"),
                    "true_track": state.get("true_track"),
                    "vertical_rate": state.get("vertical_rate"),
                    "on_ground": state.get("on_ground"),
                    "category": state.get("category"),
                    "last_contact": state.get("last_contact"),
                }
            )

            if state.get("on_ground") is True:
                flight["status"] = "on_ground"
            elif state.get("on_ground") is False:
                flight["status"] = "airborne"
            else:
                flight["status"] = "unknown"

    def _live_nearby_flights(self, airport):
        """Return a clearly labelled live snapshot for a history outage.

        This is intentionally limited to the current airport area. A live
        position is not presented as a historical departure or arrival.
        """
        metadata = self._airport_payload(airport)
        latitude = metadata.get("latitude")
        longitude = metadata.get("longitude")
        if latitude is None or longitude is None:
            return []

        bbox = (
            max(-90.0, latitude - 0.3),
            max(-180.0, longitude - 0.45),
            min(90.0, latitude + 0.3),
            min(180.0, longitude + 0.45),
        )
        try:
            # History already spent its bounded OpenSky proxy attempt. Use one
            # direct ADS-B tile for the live fallback instead of waiting on the
            # same unavailable proxy a second time.
            states_payload = self._client().get_live_fallback_states(bbox=bbox)
            now = _safe_int((states_payload or {}).get("time"), default=int(time.time()))
            parsed_states = self._parse_states((states_payload or {}).get("states", []))
            if not (states_payload or {}).get("degraded"):
                self._cache_live_snapshot(parsed_states, now)
        except OpenSkyAPIError:
            # The map may already have a successful snapshot while this
            # history request hits a transient provider error. Reuse that
            # snapshot briefly so the airport panel stays in sync with the
            # aircraft the user can see on the map.
            cached = getattr(self, "_live_snapshot_cache", None)
            if not isinstance(cached, dict) or time.time() - cached.get("cached_at", 0) > LIVE_SNAPSHOT_CACHE_SECONDS:
                return []
            now = _safe_int(cached.get("time"), default=int(time.time()))
            parsed_states = [
                state for state in cached.get("states", [])
                if isinstance(state, dict)
                and state.get("latitude") is not None
                and state.get("longitude") is not None
                and bbox[0] <= state["latitude"] <= bbox[2]
                and bbox[1] <= state["longitude"] <= bbox[3]
            ]

        nearby = []
        for state in parsed_states:
            icao24 = (state.get("icao24") or "").strip().lower()
            if not icao24:
                continue
            callsign = (state.get("callsign") or "").strip()
            airline_code = "".join(ch for ch in callsign[:3] if ch.isalpha()).upper()
            timestamp = state.get("time_position") or state.get("last_contact") or now
            nearby.append(
                {
                    "icao24": icao24,
                    "callsign": callsign,
                    "airline_code": airline_code,
                    "airline_name": get_airline_name(airline_code) if airline_code else "",
                    "first_seen": timestamp,
                    "last_seen": timestamp,
                    "first_seen_iso": _iso_from_timestamp(timestamp),
                    "last_seen_iso": _iso_from_timestamp(timestamp),
                    "primary_time": timestamp,
                    "primary_time_iso": _iso_from_timestamp(timestamp),
                    "departure_airport": None,
                    "departure_airport_name": None,
                    "arrival_airport": None,
                    "arrival_airport_name": None,
                    "status": "on_ground" if state.get("on_ground") is True else "airborne" if state.get("on_ground") is False else "unknown",
                    "latitude": state.get("latitude"),
                    "longitude": state.get("longitude"),
                    "baro_altitude": state.get("baro_altitude"),
                    "geo_altitude": state.get("geo_altitude"),
                    "velocity": state.get("velocity"),
                    "true_track": state.get("true_track"),
                    "vertical_rate": state.get("vertical_rate"),
                    "on_ground": state.get("on_ground"),
                    "category": state.get("category"),
                    "data_source": "live-nearby",
                }
            )
        return nearby

    def _cache_live_snapshot(self, states, timestamp):
        entry = {
            "cached_at": time.time(),
            "time": timestamp,
            "states": states,
        }
        history = [
            item for item in getattr(self, "_live_snapshot_history", [])
            if isinstance(item, dict)
            and time.time() - item.get("cached_at", 0) <= LIVE_SNAPSHOT_CACHE_SECONDS
        ]
        history.append(entry)
        # Keep a few viewport snapshots: if a wide request is rate limited
        # immediately after a zoom-out, the map can still reuse aircraft from
        # the recent narrower boxes instead of going blank.
        self._live_snapshot_history = history[-8:]
        self._live_snapshot_cache = entry

    def _cached_live_states_for_bbox(self, bbox):
        """Return recent live states that fall inside a requested viewport."""
        now = time.time()
        entries = [
            item for item in getattr(self, "_live_snapshot_history", [])
            if isinstance(item, dict)
            and now - item.get("cached_at", 0) <= LIVE_SNAPSHOT_CACHE_SECONDS
        ]
        latest = getattr(self, "_live_snapshot_cache", None)
        if isinstance(latest, dict) and now - latest.get("cached_at", 0) <= LIVE_SNAPSHOT_CACHE_SECONDS and latest not in entries:
            entries.append(latest)
        if not entries:
            return None

        lat_min, lon_min, lat_max, lon_max = bbox
        states_by_icao = {}
        latest_time = None
        for entry in sorted(entries, key=lambda item: item.get("cached_at", 0), reverse=True):
            entry_time = _safe_int(entry.get("time"), default=None)
            if entry_time is not None and (latest_time is None or entry_time > latest_time):
                latest_time = entry_time
            for state in entry.get("states", []) or []:
                if not isinstance(state, dict):
                    continue
                latitude = _safe_float(state.get("latitude"))
                longitude = _safe_float(state.get("longitude"))
                if latitude is None or longitude is None:
                    continue
                if not (lat_min <= latitude <= lat_max and lon_min <= longitude <= lon_max):
                    continue
                key = str(state.get("icao24") or f"{latitude:.4f}:{longitude:.4f}").lower()
                states_by_icao.setdefault(key, state)

        return {"time": latest_time, "states": list(states_by_icao.values())}

    def _flights_response(self, airport, mode, target_date, flights, *, source="opensky", notice=None):
        unique_airlines = {
            flight.get("airline_code")
            for flight in flights
            if flight.get("airline_code") and flight.get("airline_code") != ""
        }
        summary = {
            "total": len(flights),
            "live_airborne": sum(1 for f in flights if f.get("status") == "airborne"),
            "live_on_ground": sum(1 for f in flights if f.get("status") == "on_ground"),
            "unique_airlines": len(unique_airlines),
        }
        return {
            "success": True,
            "airport": airport,
            "airport_meta": self._airport_payload(airport),
            "airport_name": self._airport_name(airport),
            "mode": mode,
            "date": target_date.isoformat(),
            "date_basis": "UTC",
            "count": len(flights),
            "summary": summary,
            "flights": flights,
            "generated_at": datetime.now(timezone.utc).isoformat(),
            "source": source,
            "notice": notice,
        }

    def handle_flights(self, airport_icao, date_str, mode):
        airport = _validate_airport_icao(airport_icao)
        target_date = _parse_utc_date(date_str)

        mode_normalized = (mode or "departure").strip().lower()
        if mode_normalized not in ("departure", "arrival"):
            raise ValueError("mode must be either 'departure' or 'arrival'.")

        cache_key = (airport, target_date.isoformat(), mode_normalized)
        now = time.time()
        cache_enabled = bool(os.getenv("VERCEL"))
        cached_response = HISTORY_RESPONSE_CACHE.get(cache_key) if cache_enabled else None
        if cached_response and now < cached_response[0]:
            return cached_response[1]

        start_utc = datetime.combine(target_date, datetime.min.time(), tzinfo=timezone.utc)
        end_utc = start_utc + timedelta(days=1)

        begin_ts = int(start_utc.timestamp())
        end_ts = int(end_utc.timestamp())

        try:
            if mode_normalized == "arrival":
                records = self._client().get_arrivals(airport, begin_ts, end_ts)
            else:
                records = self._client().get_departures(airport, begin_ts, end_ts)
        except OpenSkyAPIError as exc:
            # An account without history rights is refused everywhere, so the board
            # falls back to a labelled nearby snapshot. Other failures do the same
            # on Vercel; local development keeps them as errors.
            if not os.getenv("VERCEL") and exc.status_code not in (401, 403):
                raise
            live_flights = self._live_nearby_flights(airport)
            live_flights.sort(key=lambda item: item.get("primary_time") or 0, reverse=True)
            history_reason = "requires valid OpenSky credentials" if exc.status_code in (401, 403) else "is temporarily unavailable"
            notice = (
                f"OpenSky history {history_reason} for {target_date.isoformat()}. Showing a live traffic snapshot around {airport}; these are not recorded {mode_normalized}s."
                if live_flights
                else f"OpenSky history {history_reason} for {target_date.isoformat()}. Live traffic remains available on the map."
            )
            response = self._flights_response(
                airport,
                mode_normalized,
                target_date,
                live_flights,
                source="live-nearby" if live_flights else "unavailable",
                notice=notice,
            )
            if cache_enabled:
                _remember_history(cache_key, now + 45, response)
            return response

        if not isinstance(records, list):
            raise OpenSkyAPIError("OpenSky returned an invalid flight list.", payload={"response_type": type(records).__name__})

        flights = [self._normalize_flight(flight, mode_normalized) for flight in records if isinstance(flight, dict)]

        # Remove malformed records without icao24.
        flights = [f for f in flights if f.get("icao24")]

        # The map already refreshes live positions independently. Waiting for
        # another state-vector pass here delays a complete historical result,
        # especially on a serverless cold start. Keep local development's
        # combined view, but return the recorded list immediately in Vercel.
        if not os.getenv("VERCEL"):
            self._enrich_live_states(flights)

        sort_key = "first_seen" if mode_normalized == "departure" else "last_seen"
        flights.sort(key=lambda item: item.get(sort_key) or 0, reverse=True)

        response = self._flights_response(airport, mode_normalized, target_date, flights)
        if cache_enabled:
            _remember_history(cache_key, now + 300, response)
        return response

    def handle_disruptions(self):
        """One shared FAA report, independent of schedule service and its budget."""
        try:
            report = airport_live.faa_report()
        except Exception:  # Provider outage or invalid XML must not imply a clear airport.
            return {"available": False, "items": [], "updated": None}
        events = report["airports"]
        rows = []
        # US FAA identifiers can collide with unrelated IATA codes abroad.
        candidates = {}
        for icao, record in ALL_AIRPORTS.items():
            if record.get("country") not in ("US", "PR", "GU", "VI", "AS", "MP"):
                continue
            for code in (record.get("iata"), icao[1:] if icao.startswith("K") else None):
                if code and code in events:
                    candidates.setdefault(code, set()).add(icao)
        for code, alerts in events.items():
            matches = candidates.get(code, set())
            airport = self._airport_payload(next(iter(matches))) if len(matches) == 1 else None
            rows.append({"code": code, "airport": airport, "alerts": alerts})
        return {"available": True, "updated": report["updated"], "items": rows}

    def handle_airport_conditions(self, airport_icao):
        """Weather, wind-favoured runways, delays and reference data for one airport.

        Each upstream source fails on its own: a missing METAR or an FAA outage
        leaves the other sections intact and is reported in `unavailable`.
        """
        airport = _validate_airport_icao(airport_icao)
        meta = self._airport_payload(airport)
        details = airport_live.airport_details(airport)
        unavailable = []
        weather = None
        try:
            weather = airport_live.fetch_weather(airport, meta.get("latitude"), meta.get("longitude"))
        except Exception:  # noqa: BLE001 - any provider failure is reported, never fatal
            unavailable.append("weather")
        runways = airport_live.runway_wind_components(
            details["runways"],
            None if not weather or weather.get("wind_variable") else weather.get("wind_dir"),
            weather.get("wind_kt") if weather else None,
        )
        delays = None
        if airport_live.faa_covers(airport, meta.get("country") or ""):
            try:
                delays = airport_live.faa_delays(airport, meta.get("iata") or "")
            except Exception:  # noqa: BLE001
                unavailable.append("delays")
        return {
            "success": True,
            "airport": {**meta, "elevation_ft": details["elevation_ft"], "wikipedia": details["wikipedia"]},
            "weather": weather,
            "runways": runways["runways"],
            "favoured_runways": runways["favoured"],
            "runway_basis": runways["basis"],
            "frequencies": details["frequencies"],
            "delays": delays,
            "unavailable": unavailable,
            "generated_at": datetime.now(timezone.utc).isoformat(),
        }

    def handle_weather_advisories(self):
        return {"success": True, **weather.advisories()}

    def handle_weather_volcanoes(self):
        return {"success": True, **weather.volcanoes()}

    def handle_weather_stations(self):
        return {"success": True, **weather.stations()}

    def handle_weather_grid(self, field, level):
        return {"success": True, **weather.grid((field or "").strip().lower(), (level or "").strip().upper())}

    def handle_aircraft_history(self, icao24):
        """One airframe: registry facts, owners and operators over time, and its registry today.

        The offline sources (OpenSky snapshots, FAA registry) are free and instant;
        the current registered owner comes from ADSBDB's keyless registry lookup.
        """
        code = _validate_icao24(icao24)
        history = aircraft_history.airframe_history(code)
        registry = self._client().get_aircraft_registry(code)
        registration = (registry or {}).get("registration") or next((entry["registration"] for entry in history["history"] if entry["registration"] and entry["icao24"] == code), None)
        sources = list(history["sources"])
        if registry:
            sources.append("ADSBDB registry")
        return {
            "success": True,
            **history,
            "registration": registration,
            "registry": registry,
            "found": bool(history["found"] or registry),
            "sources": sources,
        }

    def handle_aircraft_flights(self, registration):
        """Recent flights flown by one tail (FlightAware, on demand, within the shared page budget)."""
        ident = "".join(character for character in str(registration or "").upper() if character.isalnum())
        if not ident or len(ident) > 10:
            raise ValueError("registration must be a valid aircraft registration.")
        return {"success": True, "registration": ident, "provider": "FlightAware AeroAPI", **self._client().get_flightaware_aircraft_flights(ident)}

    def handle_aircraft_lookup(self, query):
        """Resolve a registration or hex code typed by a visitor to an ICAO24 code."""
        text = "".join(str(query or "").upper().split())
        if not text or len(text) > 10:
            raise ValueError("Enter a registration or a 6-character ICAO24 code.")
        if looks_like_icao24(text):
            code = text.lower()
            registry = self._client().get_aircraft_registry(code)
            return {"success": True, "icao24": code, "registration": (registry or {}).get("registration"), "registry": registry}
        # US registrations convert to their ICAO24 code arithmetically; other
        # countries are looked up in ADSBDB's registry.
        code = n_number_to_icao24(text)
        # An outage only matters when the registry is the sole way to the hex code.
        registry = self._client().get_aircraft_registry(text, required=not code)
        code = (registry or {}).get("icao24") or code
        if not code:
            raise ValueError(f"No aircraft found for {text}.")
        return {"success": True, "icao24": code, "registration": (registry or {}).get("registration") or text, "registry": registry}

    def handle_aircraft_by_type(self, types):
        aircraft = aircraft_of(types)
        return {"success": True, "count": len(aircraft), "aircraft": aircraft}

    def handle_emergencies(self, world=None):
        """The squawk feed, plus the emergencies the worldwide snapshot (`world()`) shows and the feed misses."""
        payload = self._client().get_emergency_states()
        states = self._parse_states(payload.get("states", []))
        states += snapshot_emergencies(world, {state.get("icao24") for state in states})
        self._enrich_live_states(states)
        return {"success": True, "states": states, "count": len(states), "time": payload["time"], "provider": payload["provider"],
                "status": payload.get("status", "fresh"), "observed_at": payload.get("observed_at", payload["time"]),
                "last_success_at": payload.get("last_success_at", payload["time"]),
                "retry_after_seconds": payload.get("retry_after_seconds", 60)}

    def handle_callsign_lookup(self, callsign):
        """Find the aircraft flying a callsign right now, so a scheduled flight can be followed live."""
        ident = "".join(ch for ch in str(callsign or "").upper() if ch.isalnum())
        if not 2 <= len(ident) <= 8:
            raise ValueError("Enter a flight callsign.")
        states = self._client().get_live_callsign_states(ident)
        parsed = self._parse_states(states.get("states", []) if isinstance(states, dict) else [])
        parsed = [item for item in parsed if item.get("latitude") is not None and item.get("longitude") is not None
                  and "".join(str(item.get("callsign") or "").upper().split()) == ident
                  and isinstance(item.get("last_contact"), (int, float)) and 0 <= time.time() - item["last_contact"] <= 90]
        if parsed:
            self._enrich_live_states(parsed)
        return {"success": True, "found": bool(parsed), "aircraft": parsed[0] if parsed else None}

    def handle_airport_schedule(self, airport_icao, direction):
        """FlightAware's next airline departures or arrivals, with airline names filled in."""
        airport = _validate_airport_icao(airport_icao)
        direction = (direction or "departure").strip().lower()
        if direction not in ("departure", "arrival", "departed"):
            raise ValueError("direction must be 'departure', 'arrival' or 'departed'.")
        schedule = self._client().get_flightaware_airport_schedule(airport, direction)
        flights = []
        for flight in schedule.get("flights", []):
            code = flight.get("airline_code") or (flight.get("ident_icao") or "")[:3]
            flights.append({**flight, "airline_name": flight.get("airline_name") or (get_airline_name(code) if code else None)})
        return {
            "success": True,
            "airport": airport,
            "direction": direction,
            "provider": "FlightAware AeroAPI",
            **schedule,
            "flights": flights,
        }

    def handle_airport_board(self, airport_icao):
        """Departures and arrivals observed live by ADS-B around one airport."""
        airport = _validate_airport_icao(airport_icao)
        meta = self._airport_payload(airport)
        if meta.get("latitude") is None or meta.get("longitude") is None:
            raise ValueError(f"Airport {airport} has no coordinates.")
        details = airport_live.airport_details(airport)
        latitude, longitude = meta["latitude"], meta["longitude"]
        radius_deg = airport_live.BOARD_RADIUS_NM / 60
        bbox = (
            max(-90.0, latitude - radius_deg),
            max(-180.0, longitude - radius_deg / max(0.2, math.cos(math.radians(latitude)))),
            min(90.0, latitude + radius_deg),
            min(180.0, longitude + radius_deg / max(0.2, math.cos(math.radians(latitude)))),
        )
        payload, degraded = None, False
        try:
            payload = self._client().get_live_point_states(latitude, longitude, airport_live.BOARD_RADIUS_NM)
        except OpenSkyAPIError as exc:
            # The public provider shares its rate limit with the map tiles.
            # Fall back to the authenticated feed, then to the map's own
            # recent snapshot, then to the last board, each labelled degraded.
            degraded = True
            try:
                payload = self._client().get_states(bbox=bbox, extended=True)
            except OpenSkyAPIError:
                payload = self._cached_live_states_for_bbox(bbox)
                if payload and payload.get("states"):
                    payload = {"time": payload.get("time"), "states": payload["states"], "provider": "recent map snapshot", "parsed": True}
                else:
                    stale = BOARD_RESPONSE_CACHE.get(airport)
                    if stale and time.time() - stale[0] <= BOARD_STALE_SECONDS:
                        return {**stale[1], "degraded": True}
                    raise exc
        now = _safe_int((payload or {}).get("time"), default=int(time.time()))
        raw_states = (payload or {}).get("states", [])
        states = raw_states if (payload or {}).get("parsed") else self._parse_states(raw_states)
        board = airport_live.build_board({**meta, "elevation_ft": details["elevation_ft"]}, states, now)
        response = {
            "success": True,
            "airport": airport,
            "time": now,
            "provider": (payload or {}).get("provider") or "opensky",
            "degraded": degraded or bool((payload or {}).get("degraded")),
            **board,
            "generated_at": datetime.now(timezone.utc).isoformat(),
        }
        if len(BOARD_RESPONSE_CACHE) >= 64:
            BOARD_RESPONSE_CACHE.pop(min(BOARD_RESPONSE_CACHE, key=lambda key: BOARD_RESPONSE_CACHE[key][0]), None)
        BOARD_RESPONSE_CACHE[airport] = (time.time(), response)
        return response

    def handle_live_flights(self, lamin, lomin, lamax, lomax, time_param=None, fallback_only=False):
        bbox = (
            _safe_float(lamin),
            _safe_float(lomin),
            _safe_float(lamax),
            _safe_float(lomax),
        )

        if None in bbox:
            raise ValueError("Bounding box values must be valid numbers.")

        lat_min, lon_min, lat_max, lon_max = bbox
        if lat_min < -90 or lat_max > 90 or lon_min < -180 or lon_max > 180:
            raise ValueError("Bounding box is outside valid latitude/longitude ranges.")
        if lat_min >= lat_max or lon_min >= lon_max:
            raise ValueError("Invalid bounding box ordering.")

        time_sec = _safe_int(time_param) if time_param else None
        try:
            states = (
                self._client().get_live_fallback_states(bbox=bbox)
                if fallback_only and time_sec is None
                else self._client().get_states(bbox=bbox, extended=True, time_sec=time_sec)
            )
        except OpenSkyAPIError as exc:
            if not (os.getenv("VERCEL") and time_sec is None and (exc.status_code is None or exc.status_code >= 500 or exc.status_code == 429)):
                raise
            cached = self._cached_live_states_for_bbox(bbox)
            if cached is not None:
                cached_states = cached.get("states", [])
                cached_time = cached.get("time")
                return {
                    "success": True,
                    "time": cached_time,
                    "time_iso": _iso_from_timestamp(cached_time),
                    "count": len(cached_states),
                    "states": cached_states,
                    "degraded": True,
                    "notice": "Live refresh delayed. Showing the last snapshot for this viewport.",
                }
            return {
                "success": True,
                "time": None,
                "time_iso": None,
                "count": 0,
                "states": [],
                "degraded": True,
                "notice": "Live traffic is temporarily unavailable. Keeping the last snapshot when available.",
            }
        parsed_states = self._parse_states(states.get("states", []) if isinstance(states, dict) else [])
        degraded = bool(states.get("degraded")) if isinstance(states, dict) else False
        if not degraded:
            self._cache_live_snapshot(parsed_states, states.get("time") if isinstance(states, dict) else None)

        payload = {
            "success": True,
            "time": states.get("time") if isinstance(states, dict) else None,
            "time_iso": _iso_from_timestamp(states.get("time") if isinstance(states, dict) else None),
            "count": len(parsed_states),
            "states": parsed_states,
        }
        if isinstance(states, dict):
            for key in ("provider", "credit_cost", "refresh_after_seconds", "coverage_tiles", "coverage_complete"):
                if states.get(key) is not None:
                    payload[key] = states[key]
        if degraded:
            payload["degraded"] = True
            payload["notice"] = states.get("notice") or "Live refresh delayed. Showing the last snapshot for this viewport."
        return payload
