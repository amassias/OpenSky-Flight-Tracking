"""Flight-detail endpoints (route, merged flight info, recorded track), split out of the HTTP handler.

A mixin: `self._client()` is supplied by the handler, so the module has no global client of its own
and tests can still replace the one in `backend.server`.
"""
import os
import re
import time
from concurrent.futures import ThreadPoolExecutor

from backend.api_client import OpenSkyAPIError
from backend.flight_logic import (
    _extract_current_flight_leg,
    _iso_from_timestamp,
    _operations_match_current_flight,
    _describe_aircraft_type,
    _safe_int,
    _validate_icao24,
)


class FlightDetailMixin:
    def handle_flight_route(self, callsign):
        ident = str(callsign or "").strip().upper()
        if not re.fullmatch(r"[A-Z0-9]{2,8}", ident):
            raise ValueError("Invalid callsign.")
        route = self._client().get_callsign_route(ident)
        return {"success": True, "callsign": ident, **(route or {})}

    def handle_flight_info(self, icao24, callsign_param=""):
        code = _validate_icao24(icao24)
        provided_callsign = (callsign_param or "").strip()

        current_state = None
        callsign_route = None
        flightaware = None
        route_queried = False
        flightaware_queried = False

        # A map click already gives us the callsign. Profile, route and
        # operational details are independent network lookups, so resolve them
        # together instead of making the drawer wait for their combined time.
        if provided_callsign:
            route_queried = True
            flightaware_queried = True
            with ThreadPoolExecutor(max_workers=3) as executor:
                profile_future = executor.submit(self._client().get_aircraft_profile, code)
                route_future = executor.submit(self._client().get_callsign_route, provided_callsign)
                operations_future = executor.submit(self._client().get_flightaware_details, provided_callsign, None)
                try:
                    profile_response = profile_future.result()
                    profile_row = profile_response.get("state") if isinstance(profile_response, dict) else None
                    if isinstance(profile_row, list):
                        current_state = self._state_row_to_object(profile_row)
                except Exception:
                    current_state = None
                try:
                    candidate_route = route_future.result()
                    callsign_route = candidate_route if isinstance(candidate_route, dict) else None
                except Exception:
                    callsign_route = None
                try:
                    candidate_operations = operations_future.result()
                    flightaware = candidate_operations if isinstance(candidate_operations, dict) else None
                except Exception:
                    flightaware = None
        else:
            try:
                profile_response = self._client().get_aircraft_profile(code)
                profile_row = profile_response.get("state") if isinstance(profile_response, dict) else None
                if isinstance(profile_row, list):
                    current_state = self._state_row_to_object(profile_row)
            except Exception:
                current_state = None

        # For an on-demand live lookup, the selected state already contains the
        # telemetry shown by the UI. Only ask OpenSky when the profile lookup
        # could not return a current state and the browser did not provide a
        # callsign (the latter is the fast path for map clicks).
        flights = []
        if not provided_callsign and current_state is None:
            try:
                states = self._client().get_states(icao24_list=[code], extended=True)
                if states and states.get("states"):
                    current_state = self._state_row_to_object(states["states"][0])
            except OpenSkyAPIError:
                # Route enrichment should still be useful when the live provider
                # is unavailable. Historical flight data and the callsign resolver are
                # independent sources and can fill the details panel separately.
                pass

            end_time = int(time.time())
            # Keep the interval to 24h to avoid spilling over >2 day partitions.
            begin_time = end_time - 24 * 3600
            try:
                flights = self._client().get_flights_by_aircraft(code, begin_time, end_time)
            except OpenSkyAPIError:
                flights = []

        most_recent = None
        if flights:
            flights_sorted = sorted(flights, key=lambda f: _safe_int(f.get("lastSeen"), 0))
            most_recent = flights_sorted[-1]

        historical_callsign = ((most_recent or {}).get("callsign") or "").strip()
        current_callsign = (current_state or {}).get("callsign", "").strip()
        callsign = provided_callsign or current_callsign or historical_callsign

        if callsign and not callsign_route and not route_queried:
            try:
                callsign_route = self._client().get_callsign_route(callsign)
            except Exception:
                # A third-party route resolver is an enrichment only; it must
                # never turn a valid aircraft selection into an API error.
                callsign_route = None
        if not isinstance(callsign_route, dict):
            callsign_route = None

        # FlightAware is the operational enrichment source connected to the
        # user's Hermes flight-tracker skill. Keep it strictly on this
        # selection endpoint: map polling never calls it, and the client/server
        # caches keep repeat opens inside a conservative free-plan cadence.
        if callsign and not flightaware_queried:
            try:
                candidate = self._client().get_flightaware_details(
                    callsign,
                    (current_state or {}).get("registration"),
                )
                if isinstance(candidate, dict):
                    flightaware = candidate
            except Exception:
                # Operational enrichment is optional. A FlightAware timeout or
                # quota response must never hide the live ADS-B details.
                flightaware = None

        # A route for the current operational episode outranks a usual
        # callsign route. Reject yesterday's flight or a different airframe.
        operations_match = _operations_match_current_flight(flightaware, callsign, current_state)
        if flightaware:
            flightaware = {**flightaware, "matches_current_flight": operations_match}
        if not operations_match:
            flightaware = None

        historical_departure = (most_recent.get("estDepartureAirport") if most_recent else None) or None
        historical_arrival = (most_recent.get("estArrivalAirport") if most_recent else None) or None
        route_departure = (callsign_route or {}).get("departure_airport")
        route_arrival = (callsign_route or {}).get("arrival_airport")
        flightaware_origin = (flightaware or {}).get("origin") if isinstance((flightaware or {}).get("origin"), dict) else {}
        flightaware_destination = (flightaware or {}).get("destination") if isinstance((flightaware or {}).get("destination"), dict) else {}
        flightaware_departure = flightaware_origin.get("code_icao") or flightaware_origin.get("code") or flightaware_origin.get("code_iata")
        flightaware_arrival = flightaware_destination.get("code_icao") or flightaware_destination.get("code") or flightaware_destination.get("code_iata")
        departure_airport = flightaware_departure or historical_departure or route_departure
        arrival_airport = flightaware_arrival or historical_arrival or route_arrival

        if flightaware_departure or flightaware_arrival:
            complete = bool(flightaware_departure and flightaware_arrival)
            route_source = "flightaware" if complete else "mixed"
            route_provider = "FlightAware" if complete else "FlightAware + route fallback"
        elif historical_departure or historical_arrival:
            missing_from_history = not historical_departure or not historical_arrival
            if missing_from_history and callsign_route:
                route_source = "mixed"
                route_provider = "OpenSky + ADSBDB"
            elif missing_from_history and flightaware:
                route_source = "mixed"
                route_provider = "OpenSky + FlightAware"
            else:
                route_source = "opensky"
                route_provider = "OpenSky"
        elif callsign_route:
            route_source = "callsign"
            route_provider = callsign_route.get("route_provider")
        elif flightaware:
            route_source = "flightaware"
            route_provider = "FlightAware"
        else:
            route_source = "unknown"
            route_provider = None

        def route_name(airport_code, key):
            if not airport_code:
                callsign_name = (callsign_route or {}).get(key)
                if callsign_name:
                    return callsign_name
                airport = flightaware_origin if key == "departure_airport_name" else flightaware_destination
                return airport.get("name") or airport.get("city")
            local_name = self._airport_name(airport_code)
            route_key = "departure_airport" if key == "departure_airport_name" else "arrival_airport"
            external_name = (callsign_route or {}).get(key) if (callsign_route or {}).get(route_key) == airport_code else None
            if external_name and local_name == str(airport_code).upper():
                return external_name
            airport = flightaware_origin if key == "departure_airport_name" else flightaware_destination
            flightaware_name = airport.get("name") or airport.get("city")
            if flightaware_name and local_name == str(airport_code).upper():
                return flightaware_name
            return local_name

        resolved_aircraft_type = (current_state or {}).get("aircraft_type") or (flightaware or {}).get("aircraft_type")
        resolved_registration = (current_state or {}).get("registration") or (flightaware or {}).get("registration")
        # The transponder's registration identifies the physical airframe.
        # FlightAware's tail is the aircraft *scheduled* for this flight number,
        # which differs after an aircraft swap, so the client must not treat it
        # as the airframe's identity (label a photo with it, or look one up).
        registration_source = (
            "adsb" if (current_state or {}).get("registration")
            else "schedule" if resolved_registration
            else None
        )
        resolved_aircraft_description = (current_state or {}).get("aircraft_description") or _describe_aircraft_type(resolved_aircraft_type)

        payload = {
            "success": True,
            "icao24": code,
            "callsign": callsign,
            "airline_code": (callsign_route or {}).get("airline_code") or ("".join(ch for ch in callsign[:3] if ch.isalpha()).upper() if callsign else ""),
            "airline_name": (callsign_route or {}).get("airline_name") or "",
            "departure_airport": departure_airport,
            "departure_airport_name": route_name(departure_airport, "departure_airport_name"),
            "arrival_airport": arrival_airport,
            "arrival_airport_name": route_name(arrival_airport, "arrival_airport_name"),
            "first_seen": _safe_int((most_recent or {}).get("firstSeen")),
            "last_seen": _safe_int((most_recent or {}).get("lastSeen")),
            "first_seen_iso": _iso_from_timestamp((most_recent or {}).get("firstSeen")),
            "last_seen_iso": _iso_from_timestamp((most_recent or {}).get("lastSeen")),
            "route_source": route_source,
            "route_provider": route_provider,
            "departure_latitude": (callsign_route or {}).get("departure_latitude") if departure_airport == (callsign_route or {}).get("departure_airport") else None,
            "departure_longitude": (callsign_route or {}).get("departure_longitude") if departure_airport == (callsign_route or {}).get("departure_airport") else None,
            "arrival_latitude": (callsign_route or {}).get("arrival_latitude") if arrival_airport == (callsign_route or {}).get("arrival_airport") else None,
            "arrival_longitude": (callsign_route or {}).get("arrival_longitude") if arrival_airport == (callsign_route or {}).get("arrival_airport") else None,
            "live_state": current_state,
            "flightaware": flightaware,
            "registration": resolved_registration,
            "registration_source": registration_source,
            "aircraft_type": resolved_aircraft_type,
            "aircraft_description": resolved_aircraft_description,
        }

        if current_state:
            payload.update(
                {
                    "latitude": current_state.get("latitude"),
                    "longitude": current_state.get("longitude"),
                    "baro_altitude": current_state.get("baro_altitude"),
                    "geo_altitude": current_state.get("geo_altitude"),
                    "velocity": current_state.get("velocity"),
                    "true_track": current_state.get("true_track"),
                    "vertical_rate": current_state.get("vertical_rate"),
                    "on_ground": current_state.get("on_ground"),
                    "status": "on_ground" if current_state.get("on_ground") is True else "airborne" if current_state.get("on_ground") is False else "unknown",
                }
            )
            for key in (
                "registration", "aircraft_type", "aircraft_description", "aircraft_owner",
                "aircraft_year", "aircraft_category", "emergency", "military", "nav_qnh",
                "nav_altitude_mcp", "nav_heading", "nav_modes", "messages", "rssi",
                "seen_seconds", "seen_position_seconds", "nic", "rc", "nac_p", "nac_v",
                "sil", "sil_type", "source", "squawk", "category", "last_contact", "time_position",
            ):
                if current_state.get(key) is not None:
                    payload[key] = current_state[key]

        return payload

    def _track_for_candidate_times(self, icao24, candidate_times, callsign="", *, history_only=False):
        seen = set()
        attempted = []
        best_empty = {}
        last_error = None
        options = {"callsign": callsign} if callsign else {}
        if history_only:
            options["history_only"] = True

        for raw_time in candidate_times:
            t = _safe_int(raw_time, default=None)
            if t is None or t < 0:
                continue
            if t in seen:
                continue
            seen.add(t)
            attempted.append(t)

            try:
                track = self._client().get_track(icao24, t, **options) or {}
            except OpenSkyAPIError as exc:
                # Try remaining timestamps, but preserve a provider outage as
                # an error so the browser can retry rather than hide the chart.
                last_error = exc
                continue
            except Exception:
                # Unexpected error (e.g. non-dict response) — skip this timestamp
                continue

            # Guard against non-dict responses (e.g. plain-text error pages)
            if not isinstance(track, dict):
                continue

            if track.get("path"):
                return track, attempted, t
            if not best_empty:
                best_empty = track

        if last_error is not None:
            raise last_error
        return best_empty, attempted, None

    def handle_track(self, icao24, time_param, callsign="", *, history_only=False):
        code = _validate_icao24(icao24)
        track_time = 0 if time_param in (None, "") else _safe_int(time_param)
        if track_time is None:
            raise ValueError("time must be an integer Unix timestamp")

        # A serverless ADS-B trace is the latest airframe trace, not an
        # archive for the requested flight. Never use it for historical dates.
        if os.getenv("VERCEL") and track_time != 0:
            return {"success": True, "track": {}, "path_count": 0,
                    "message": "Historical tracks are unavailable from the serverless deployment.",
                    "attempted_times": []}

        # Do not borrow another flight's timestamp when this trace is missing.
        track_data, attempted_times, resolved_time = self._track_for_candidate_times(
            code, [track_time], callsign, history_only=history_only,
        )
        path = (track_data or {}).get("path") or []
        expected_callsign = "".join(str(callsign or "").upper().split())
        actual_callsign = "".join(str((track_data or {}).get("callsign") or "").upper().split())
        actual_code = str((track_data or {}).get("icao24") or code).lower()
        valid_times = [p[0] for p in path if isinstance(p, (list, tuple)) and p and isinstance(p[0], (int, float))]
        wrong_identity = actual_code != code or (expected_callsign and actual_callsign and expected_callsign != actual_callsign)
        wrong_time = bool(path) and (not valid_times or (
            time.time() - max(valid_times) > 15 * 60 or max(valid_times) > time.time() + 60
            if track_time == 0 else not min(valid_times) - 15 * 60 <= track_time <= max(valid_times) + 60
        ))
        if wrong_identity or wrong_time:
            return {"success": True, "track": {}, "path_count": 0,
                    "message": "No matching track for this flight. An earlier flight's trace was excluded.",
                    "attempted_times": attempted_times}

        if not track_data or not track_data.get("path"):
            return {
                "success": True,
                "track": track_data or {},
                "path_count": 0,
                "message": "No track data available for this request.",
                "attempted_times": attempted_times,
            }

        full_path = track_data.get("path", [])
        leg_start = track_data.get("leg_start")
        if track_time == 0 and isinstance(leg_start, (int, float)):
            full_path = [p for p in full_path if p[0] >= leg_start]
        path = _extract_current_flight_leg(full_path, include_departure_fix=track_time == 0)
        current_leg_track = dict(track_data)
        current_leg_track["path"] = path
        if track_time == 0 and path and (len(path[0]) < 6 or path[0][5] is not True):
            current_leg_track["trace_kind"] = "recent"
        current_leg_track["emergency_events"] = [event for event in track_data.get("emergency_events", [])
            if path and event.get("last_seen", 0) >= path[0][0]
            and (not expected_callsign or "".join(str(event.get("callsign") or "").upper().split()) == expected_callsign)]
        if path:
            current_leg_track["startTime"] = path[0][0]
            current_leg_track["endTime"] = path[-1][0]
        altitudes = [p[3] for p in path if len(p) > 3 and p[3] is not None]

        summary = {
            "path_count": len(path),
            "start_time": current_leg_track.get("startTime"),
            "end_time": current_leg_track.get("endTime"),
            "start_time_iso": _iso_from_timestamp(current_leg_track.get("startTime")),
            "end_time_iso": _iso_from_timestamp(current_leg_track.get("endTime")),
            "duration_seconds": (
                _safe_int(current_leg_track.get("endTime"), 0) - _safe_int(current_leg_track.get("startTime"), 0)
                if current_leg_track.get("startTime") is not None and current_leg_track.get("endTime") is not None
                else None
            ),
            "max_altitude_m": max(altitudes) if altitudes else None,
            "min_altitude_m": min(altitudes) if altitudes else None,
        }

        return {
            "success": True,
            "track": current_leg_track,
            "summary": summary,
            "path_count": len(path),
            "resolved_time": resolved_time,
            "attempted_times": attempted_times,
        }
