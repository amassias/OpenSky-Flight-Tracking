from datetime import datetime, timezone
from unittest.mock import Mock, patch

import pytest

from backend import server
from backend.api_client import OpenSkyAPIError


def handler():
    subject = object.__new__(server.FlightServerHandler)
    subject.command = "GET"
    return subject


def test_health_reports_loaded_data_and_credential_state():
    with patch.object(server.api_client, "credentials_available", return_value=True):
        payload = handler().handle_health()
    assert payload["success"] is True
    assert payload["airports_loaded"] > 1000
    assert payload["credentials_configured"] is True
    assert "flightaware_configured" in payload


def test_airport_validation_rejects_unknown_codes():
    with pytest.raises(ValueError, match="not found"):
        server._validate_airport_icao("ZZZZ")


def test_flights_normalizes_departures_and_summary():
    raw = [{
        "icao24": "39abcd",
        "callsign": "AFR123 ",
        "firstSeen": 1_750_000_000,
        "lastSeen": 1_750_005_000,
        "estDepartureAirport": "LFPG",
        "estArrivalAirport": "EGLL",
    }]
    fake_client = Mock()
    fake_client.get_departures.return_value = raw
    fake_client.get_states.return_value = {"states": []}

    with patch.object(server, "api_client", fake_client):
        payload = handler().handle_flights("LFPG", "2025-06-15", "departure")

    assert payload["success"] is True
    assert payload["summary"]["total"] == 1
    assert payload["flights"][0]["callsign"] == "AFR123"
    assert payload["flights"][0]["airline_code"] == "AFR"


def test_vercel_history_outage_returns_labelled_live_snapshot(monkeypatch):
    monkeypatch.setenv("VERCEL", "1")
    today = datetime.now(timezone.utc).date().isoformat()
    live_state = [
        "39abcd", "AFR123 ", "France", 1_750_000_000, 1_750_000_001,
        2.55, 49.01, 9_000, False, 210, 95, 0, None, 9_100, "7000", False, 0, 4,
    ]
    fake_client = Mock()
    fake_client.get_departures.side_effect = OpenSkyAPIError("proxy timeout", status_code=502)
    fake_client.get_live_fallback_states.return_value = {"time": 1_750_000_001, "states": [live_state]}

    with patch.object(server, "api_client", fake_client):
        payload = handler().handle_flights("LFPG", today, "departure")

    assert payload["success"] is True
    assert payload["source"] == "live-nearby"
    assert payload["notice"]
    assert payload["summary"]["total"] == 1
    assert payload["flights"][0]["data_source"] == "live-nearby"
    assert payload["flights"][0]["departure_airport"] is None
    fake_client.get_live_fallback_states.assert_called_once()


def test_vercel_history_outage_keeps_past_airport_search_useful(monkeypatch):
    monkeypatch.setenv("VERCEL", "1")
    live_state = [
        "39abcd", "AFR123 ", "France", 1_750_000_000, 1_750_000_001,
        2.55, 49.01, 9_000, False, 210, 95, 0, None, 9_100, "7000", False, 0, 4,
    ]
    fake_client = Mock()
    fake_client.get_arrivals.side_effect = OpenSkyAPIError("history forbidden", status_code=403)
    fake_client.get_live_fallback_states.return_value = {"time": 1_750_000_001, "states": [live_state]}

    with patch.object(server, "api_client", fake_client):
        payload = handler().handle_flights("LFPG", "2025-06-15", "arrival")

    assert payload["source"] == "live-nearby"
    assert payload["summary"]["total"] == 1
    assert "2025-06-15" in payload["notice"]
    assert "not recorded arrivals" in payload["notice"]
    fake_client.get_live_fallback_states.assert_called_once()


def test_history_fallback_reuses_recent_live_snapshot_when_provider_blips(monkeypatch):
    monkeypatch.setenv("VERCEL", "1")
    live_state = [
        "39abcd", "AFR123 ", "France", 1_750_000_000, 1_750_000_001,
        2.55, 49.01, 9_000, False, 210, 95, 0, None, 9_100, "7000", False, 0, 4,
    ]
    fake_client = Mock()
    fake_client.get_states.return_value = {"time": 1_750_000_001, "states": [live_state]}
    fake_client.get_departures.side_effect = OpenSkyAPIError("history timeout", status_code=502)
    service = handler()

    with patch.object(server, "api_client", fake_client):
        live_payload = service.handle_live_flights(48.7, 2.1, 49.3, 3.0)
        fake_client.get_states.side_effect = OpenSkyAPIError("live provider timeout", status_code=503)
        fake_client.get_live_fallback_states.side_effect = OpenSkyAPIError("live provider timeout", status_code=503)
        history_payload = service.handle_flights("LFPG", "2026-09-09", "departure")

    assert live_payload["count"] == 1
    assert history_payload["source"] == "live-nearby"
    assert history_payload["summary"]["total"] == 1
    assert fake_client.get_states.call_count == 1
    fake_client.get_live_fallback_states.assert_called_once()


def test_live_flights_validates_bounds():
    with pytest.raises(ValueError, match="ordering"):
        handler().handle_live_flights(50, 3, 49, 2)


def test_live_flights_normalizes_state_vectors():
    state = ["39abcd", "AFR123 ", "France", 100, 101, 2.5, 49.0, 9000, False, 230, 90, 0, None, 9100, "1234", False, 0, 4]
    fake_client = Mock()
    fake_client.get_states.return_value = {"time": 101, "states": [state]}
    with patch.object(server, "api_client", fake_client):
        payload = handler().handle_live_flights(48, 2, 50, 3)
    assert payload["count"] == 1
    assert payload["states"][0]["callsign"] == "AFR123"
    assert payload["states"][0]["category"] == 4
    assert payload["states"][0]["data_source"] == "live-nearby"


def test_live_flights_exposes_provider_and_aircraft_profile_metadata():
    state = [
        "39abcd", "AFR123 ", "France", 100, 101, 2.5, 49.0, 9000, False, 230, 90, 0,
        None, 9100, "1234", False, 0, "A5",
        {"registration": "F-HABC", "aircraft_type": "A359", "aircraft_owner": "Air France", "messages": 1234},
    ]
    fake_client = Mock()
    fake_client.get_states.return_value = {
        "time": 101,
        "states": [state],
        "provider": "opensky",
        "credit_cost": 2,
        "refresh_after_seconds": 60,
    }
    with patch.object(server, "api_client", fake_client):
        payload = handler().handle_live_flights(48, 2, 50, 3)

    assert payload["provider"] == "opensky"
    assert payload["credit_cost"] == 2
    assert payload["refresh_after_seconds"] == 60
    assert payload["states"][0]["registration"] == "F-HABC"
    assert payload["states"][0]["aircraft_type"] == "A359"


def test_flight_info_resolves_live_route_from_callsign_when_history_is_empty():
    live_state = [
        "39abcd", "AFR123 ", "France", 100, 101, 2.7, 49.1, 8400, False, 220, 72, 0,
        None, 8500, "7000", False, 0, 4,
    ]
    fake_client = Mock()
    fake_client.get_states.return_value = {"states": [live_state]}
    fake_client.get_flights_by_aircraft.return_value = []
    fake_client.get_callsign_route.return_value = {
        "callsign": "AFR123",
        "airline_code": "AFR",
        "airline_name": "Air France",
        "departure_airport": "LFPG",
        "departure_airport_name": "Charles de Gaulle International Airport",
        "arrival_airport": "RKSI",
        "arrival_airport_name": "Incheon International Airport",
        "route_source": "callsign",
        "route_provider": "ADSBDB",
    }

    with patch.object(server, "api_client", fake_client):
        payload = handler().handle_flight_info("39abcd")

    assert payload["callsign"] == "AFR123"
    assert payload["departure_airport"] == "LFPG"
    assert payload["arrival_airport"] == "RKSI"
    assert payload["route_source"] == "callsign"
    assert payload["route_provider"] == "ADSBDB"
    fake_client.get_callsign_route.assert_called_once_with("AFR123")


def test_flight_info_uses_browser_callsign_before_slow_opensky_sources():
    fake_client = Mock()
    fake_client.get_callsign_route.return_value = {
        "callsign": "AFR123",
        "airline_code": "AFR",
        "airline_name": "Air France",
        "departure_airport": "LFPG",
        "departure_airport_name": "Charles de Gaulle International Airport",
        "arrival_airport": "RKSI",
        "arrival_airport_name": "Incheon International Airport",
        "route_source": "callsign",
        "route_provider": "ADSBDB",
    }

    with patch.object(server, "api_client", fake_client):
        payload = handler().handle_flight_info("39abcd", "AFR123")

    assert payload["route_source"] == "callsign"
    fake_client.get_states.assert_not_called()
    fake_client.get_flights_by_aircraft.assert_not_called()


def test_flight_info_uses_flightaware_route_and_operations_when_other_routes_are_empty():
    fake_client = Mock()
    fake_client.get_aircraft_profile.return_value = None
    fake_client.get_callsign_route.return_value = None
    fake_client.get_flightaware_details.return_value = {
        "provider": "FlightAware",
        "ident": "AFR123",
        "status": "En Route",
        "origin": {"code_icao": "LFPG", "name": "Paris Charles de Gaulle"},
        "destination": {"code_icao": "EGLL", "name": "London Heathrow"},
        "progress_percent": 58,
        "scheduled_out": datetime.fromtimestamp(server.time.time() - 3600, timezone.utc).isoformat(),
        "estimated_in": "2026-09-12T10:00:00Z",
        "registration": "F-HTYA",
    }

    with patch.object(server, "api_client", fake_client):
        payload = handler().handle_flight_info("39abcd", "AFR123")

    # Without a transponder profile the tail is only the scheduled aircraft.
    assert payload["registration"] == "F-HTYA"
    assert payload["registration_source"] == "schedule"
    assert payload["route_source"] == "flightaware"
    assert payload["route_provider"] == "FlightAware"
    assert payload["departure_airport"] == "LFPG"
    assert "Charles de Gaulle" in payload["departure_airport_name"]
    assert payload["arrival_airport"] == "EGLL"
    assert "Heathrow" in payload["arrival_airport_name"]
    assert payload["flightaware"]["progress_percent"] == 58
    fake_client.get_flightaware_details.assert_called_once_with("AFR123", None)


def test_vercel_live_provider_outage_returns_degraded_success(monkeypatch):
    monkeypatch.setenv("VERCEL", "1")
    fake_client = Mock()
    fake_client.get_states.side_effect = OpenSkyAPIError("provider timeout", status_code=503)

    with patch.object(server, "api_client", fake_client):
        payload = handler().handle_live_flights(48, 2, 49, 3)

    assert payload["success"] is True
    assert payload["degraded"] is True
    assert payload["count"] == 0
    assert payload["states"] == []
    assert payload["notice"]


def test_progressive_live_tile_bypasses_slow_opensky_proxy(monkeypatch):
    monkeypatch.setenv("VERCEL", "1")
    fake_client = Mock()
    fake_client.get_live_fallback_states.return_value = {"time": 1_750_000_001, "states": []}

    with patch.object(server, "api_client", fake_client):
        payload = handler().handle_live_flights(48, 2, 49, 3, fallback_only=True)

    assert payload["success"] is True
    fake_client.get_live_fallback_states.assert_called_once_with(bbox=(48.0, 2.0, 49.0, 3.0))
    fake_client.get_states.assert_not_called()


def test_flight_info_expands_b738_type_code_to_aircraft_name():
    fake_client = Mock()
    fake_client.get_aircraft_profile.return_value = {
        "state": [
            "39abcd", "AFR123", "France", 1, 1, 2.5, 49.0, 9000, False,
            210, 90, 0, None, 9100, "7000", False, 0, 4,
            {"aircraft_type": "B738", "registration": "F-TEST"},
        ]
    }
    fake_client.get_callsign_route.return_value = None
    fake_client.get_flightaware_details.return_value = None

    with patch.object(server, "api_client", fake_client):
        payload = handler().handle_flight_info("39abcd", "AFR123")

    assert payload["aircraft_type"] == "B738"
    assert payload["aircraft_description"] == "Boeing 737-800"


def test_vercel_live_provider_outage_reuses_recent_viewport_snapshot(monkeypatch):
    monkeypatch.setenv("VERCEL", "1")
    live_state = [
        "39abcd", "AFR123 ", "France", 1_750_000_000, 1_750_000_001,
        2.55, 49.01, 9_000, False, 210, 95, 0, None, 9_100, "7000", False, 0, 4,
    ]
    fake_client = Mock()
    fake_client.get_states.return_value = {"time": 1_750_000_001, "states": [live_state]}
    service = handler()

    with patch.object(server, "api_client", fake_client):
        fresh = service.handle_live_flights(48.7, 2.1, 49.3, 3.0)
        fake_client.get_states.side_effect = OpenSkyAPIError("provider timeout", status_code=503)
        degraded = service.handle_live_flights(48.7, 2.1, 49.3, 3.0)

    assert fresh["count"] == 1
    assert degraded["success"] is True
    assert degraded["degraded"] is True
    assert degraded["count"] == 1
    assert degraded["states"][0]["icao24"] == "39abcd"
    assert "last snapshot" in degraded["notice"]


def test_track_returns_graceful_empty_result():
    fake_client = Mock()
    fake_client.get_track.return_value = {}
    fake_client.get_flights_by_aircraft.return_value = []
    with patch.object(server, "api_client", fake_client):
        payload = handler().handle_track("39abcd", "0")
    assert payload["success"] is True
    assert payload["path_count"] == 0
    assert "No track data" in payload["message"]


def test_historical_track_returns_immediately_on_vercel(monkeypatch):
    monkeypatch.setenv("VERCEL", "1")
    fake_client = Mock()
    with patch.object(server, "api_client", fake_client):
        payload = handler().handle_track("39abcd", "1750000000")
    assert payload["success"] is True
    assert payload["path_count"] == 0
    assert "serverless" in payload["message"]
    fake_client.get_track.assert_not_called()


def test_live_states_name_the_airline_from_airline_style_callsigns():
    rows = [
        ["4caf2b", "RYR70GE ", "Ireland", 1, 1, 2.5, 49.0, 11000, False, 230, 90, 0, None, 11100, "1000", False, 0, 3],
        ["39abcd", "FHABC", "France", 1, 1, 2.6, 49.1, 900, False, 60, 90, 0, None, 950, "7000", False, 0, 2],
    ]
    parsed = handler()._parse_states(rows)
    assert parsed[0]["airline_code"] == "RYR"
    assert parsed[0]["airline_name"]
    assert "airline_name" not in parsed[1]


def test_health_reports_live_map_without_opensky_credentials(monkeypatch):
    monkeypatch.delenv("VERCEL", raising=False)
    fake_client = Mock()
    fake_client.credentials_available.return_value = False
    with patch.object(server, "api_client", fake_client):
        payload = handler().handle_health()
    assert payload["live_available"] is True
    assert payload["credentials_configured"] is False


def test_map_catalog_includes_non_popular_airports_and_valid_coordinates():
    airports = handler().handle_get_map_airports()
    assert len(airports) > len(server.POPULAR_AIRPORTS)
    assert any(item["icao"] not in server.POPULAR_AIRPORTS for item in airports)
    assert len({item["icao"] for item in airports}) == len(airports)
    assert all(-90 <= item["latitude"] <= 90 and -180 <= item["longitude"] <= 180 for item in airports)


def test_vercel_map_airports_route_returns_cacheable_catalogue():
    from fastapi.testclient import TestClient
    from api.index import app

    response = TestClient(app).get("/api/map-airports")
    assert response.status_code == 200
    assert len(response.json()) > 1000
    assert response.headers["cache-control"] == "public, max-age=86400"


@pytest.mark.parametrize("trace_code,trace_callsign,age", [
    ("39abcd", "AFR123", 86400),  # same callsign yesterday
    ("39abcd", "AFR999", 10),     # same airframe on another flight
    ("4caf2b", "AFR123", 10),     # another airframe
])
def test_live_track_rejects_another_flight(trace_code, trace_callsign, age):
    now = 1_800_000_000
    fake_client = Mock()
    fake_client.get_track.return_value = {
        "icao24": trace_code, "callsign": trace_callsign,
        "path": [[now - age - 60, 49, 2, 1000, 90, False], [now - age, 49.1, 2.1, 2000, 90, False]],
    }
    with patch.object(server, "api_client", fake_client), patch.object(server.time, "time", return_value=now):
        payload = handler().handle_track("39abcd", "0", "AFR123")
    assert payload["path_count"] == 0
    assert payload["track"] == {}
    fake_client.get_flights_by_aircraft.assert_not_called()


def test_missing_historical_track_never_falls_back_to_another_flight():
    fake_client = Mock()
    fake_client.get_track.side_effect = [{}, {"path": [[1_800_000_000, 49, 2, 1000, 90, False]]}]
    with patch.object(server, "api_client", fake_client):
        payload = handler().handle_track("39abcd", "1750000000", "AFR123")
    assert payload["path_count"] == 0
    fake_client.get_track.assert_called_once_with("39abcd", 1_750_000_000, callsign="AFR123")
    fake_client.get_flights_by_aircraft.assert_not_called()


def test_live_track_works_without_opensky_proxy_on_vercel(monkeypatch):
    monkeypatch.setenv("VERCEL", "1")
    monkeypatch.delenv("OPEN_SKY_PROXY_SECRET", raising=False)
    now = 1_800_000_000
    fake_client = Mock()
    fake_client.get_track.return_value = {"icao24": "39abcd", "callsign": "AFR123", "path": [
        [now - 120, 49, 2, 1000, 90, False], [now - 10, 49.1, 2.1, 2000, 90, False],
    ]}
    with patch.object(server, "api_client", fake_client), patch.object(server.time, "time", return_value=now):
        payload = handler().handle_track("39abcd", "0", "AFR123")
    assert payload["path_count"] == 2
    assert payload["track"]["callsign"] == "AFR123"


def test_track_drops_previous_legs_and_their_emergency_events():
    now = 1_800_000_000
    fake_client = Mock()
    fake_client.get_track.return_value = {"icao24": "39abcd", "callsign": "AFR123", "leg_start": now - 200, "path": [
        [now - 5000, 49, 2, 9000, 90, False], [now - 200, 50, 3, 1000, 90, False], [now - 10, 50.1, 3.1, 2000, 90, False],
    ], "emergency_events": [
        {"code": "7700", "callsign": "AFR123", "first_seen": now-5000, "last_seen": now-4900, "ended_at": now-4800},
        {"code": "7600", "callsign": "AFR123", "first_seen": now-150, "last_seen": now-100, "ended_at": None},
    ]}
    with patch.object(server, "api_client", fake_client), patch.object(server.time, "time", return_value=now):
        payload = handler().handle_track("39abcd", 0, "AFR123")
    assert payload["path_count"] == 2
    assert [event["code"] for event in payload["track"]["emergency_events"]] == ["7600"]


def test_current_trace_keeps_observed_departure_ground_fix():
    now = 1_800_000_000
    arrival = [now - 900, 49, 2, 0, 90, True]
    taxi = [now - 600, 49.001, 2, 0, 90, True]
    takeoff = [now - 570, 49.01, 2, 150, 90, False]
    climb = [now - 10, 50.1, 3.1, 4500, 90, False]
    fake_client = Mock()
    fake_client.get_track.return_value = {
        "icao24": "39abcd", "callsign": "AFR123", "trace_kind": "full",
        "path": [[now - 1000, 49, 2, 1000, 90, False], arrival, taxi, takeoff, climb],
    }
    with patch.object(server, "api_client", fake_client), patch.object(server.time, "time", return_value=now):
        payload = handler().handle_track("39abcd", 0, "AFR123")
    assert payload["track"]["path"] == [taxi, takeoff, climb]
    assert payload["summary"]["start_time"] == taxi[0]


def test_matching_operational_route_outranks_the_usual_callsign_route():
    now = server.time.time()
    fake = Mock()
    fake.get_aircraft_profile.return_value = {"state": ["3949eb", "AFR531", "France", now, now, 2, 49, 9000, False, 220, 90, 0, None, 9000, "1000", False, 0, 4, {"registration": "F-GSPL"}]}
    fake.get_callsign_route.return_value = {"departure_airport": "DIAP", "arrival_airport": "DNMM", "departure_airport_name": "Abidjan", "route_provider": "ADSBDB"}
    fake.get_flightaware_details.return_value = {"provider": "FlightAware", "queried_ident": "AFR531", "registration": "F-GSPL", "actual_out": datetime.fromtimestamp(now-3600,timezone.utc).isoformat(), "origin": {"code_icao": "SCEL", "name": "Santiago"}, "destination": {"code_icao": "LFPG", "name": "Paris"}}
    with patch.object(server,"api_client",fake):
        result = handler().handle_flight_info("3949eb","AFR531")
    assert (result["departure_airport"],result["arrival_airport"]) == ("SCEL","LFPG")
    assert result["route_source"] == "flightaware"
    assert result["flightaware"]["matches_current_flight"] is True
    assert "Abidjan" not in result["departure_airport_name"]


@pytest.mark.parametrize("change", [
    {"atc_ident": "AFR999"}, {"registration": "F-OTHER"},
    {"actual_out": "2020-01-01T00:00:00Z"}, {"actual_in": "2026-01-01T00:00:00Z"},
    {"actual_out": None},
])
def test_operational_episode_matching_rejects_other_flights(change):
    now = server.time.time()
    operations = {"queried_ident":"AFR531","registration":"F-GSPL","actual_out":datetime.fromtimestamp(now-3600,timezone.utc).isoformat(),**change}
    assert not server._operations_match_current_flight(operations,"AFR531",{"callsign":"AFR531","registration":"F-GSPL","on_ground":False},now)


def test_track_provider_failure_is_retryable_not_empty_success():
    fake_client = Mock()
    fake_client.get_track.side_effect = OpenSkyAPIError("Trace provider unavailable", status_code=503)
    with patch("backend.server.api_client", fake_client):
        with pytest.raises(OpenSkyAPIError):
            handler().handle_track("39abcd", "0", "AFR123")


def test_vercel_track_outage_returns_503_to_browser():
    from fastapi.testclient import TestClient
    from api.index import app

    with patch.object(server.api_client, "get_track", side_effect=OpenSkyAPIError("Trace provider unavailable", status_code=503)):
        response = TestClient(app).get("/api/track", params={"icao24": "39abcd", "time": 0, "callsign": "AFR123"})
    assert response.status_code == 503
    assert response.json()["success"] is False


def test_real_trace_parser_reaches_browser_with_matching_identity(monkeypatch):
    import time
    from backend.api_client import OpenSkyClient
    from fastapi.testclient import TestClient
    from api.index import app

    monkeypatch.setenv("VERCEL", "1")
    client = OpenSkyClient()
    upstream = Mock(status_code=200)
    upstream.json.return_value = {"timestamp": time.time() - 60, "trace": [
        [0, 49, 2, 10000, 200, 90, 0, 0, {"flight": "AFR123", "squawk": "1000"}],
        [60, 49.1, 2.1, 11000, 200, 90],
    ]}
    client.session.get = Mock(return_value=upstream)
    with patch.object(server, "api_client", client):
        response = TestClient(app).get("/api/track", params={"icao24": "39abcd", "time": 0, "callsign": "AFR123"})
    assert response.status_code == 200
    assert response.json()["track"]["icao24"] == "39abcd"
    assert response.json()["path_count"] == 2


def request_path(path):
    instance = handler()
    instance.path = path
    with patch.object(instance, "send_error_response") as error, \
         patch.object(server.http.server.SimpleHTTPRequestHandler, "do_GET") as files, \
         patch.object(server, "FRONTEND_DIST_DIR", "/nonexistent"):
        instance.do_GET()
    files.assert_not_called()
    return error.call_args.args[0]


def test_project_files_are_never_served():
    assert request_path("/.env") == 404
    assert request_path("/backend/server.py") == 404
    assert request_path("/static/../.env") == 403


def test_an_unreadable_trace_time_is_refused():
    with pytest.raises(ValueError, match="integer"):
        handler().handle_track("39abcd", "yesterday")


def test_expired_map_snapshot_is_not_reused():
    instance = handler()
    old = {"cached_at": 1.0, "time": 1, "states": [{"icao24": "39abcd", "latitude": 48.0, "longitude": 2.0}]}
    instance._live_snapshot_cache, instance._live_snapshot_history = old, [old]
    assert instance._cached_live_states_for_bbox((47, 1, 49, 3)) is None


def test_history_cache_stays_bounded_whatever_the_answer():
    from backend import api_handlers
    with patch.dict(api_handlers.HISTORY_RESPONSE_CACHE, clear=True):
        for index in range(200):
            api_handlers._remember_history(index, index, {})
        assert len(api_handlers.HISTORY_RESPONSE_CACHE) == 128 and 199 in api_handlers.HISTORY_RESPONSE_CACHE


@pytest.mark.parametrize("path, status, body", [
    ("/airline-logos/AB.png", 200, b"logo"),
    ("/some/route", 200, b"shell"),
    # A page in place of a missing picture would look like a picture that loaded.
    ("/airline-logos/none.png", 404, None),
    ("/%2e%2e/secret.txt", 403, None),
])
@pytest.mark.parametrize("method", ["GET", "HEAD"])
def test_the_built_site_is_served_with_its_own_files(tmp_path, path, status, body, method):
    site = tmp_path / "dist"
    (site / "airline-logos").mkdir(parents=True)
    (tmp_path / "secret.txt").write_text("secret")
    (site / "index.html").write_text("shell")
    (site / "airline-logos" / "AB.png").write_bytes(b"logo")
    subject = handler()
    subject.path = path
    subject.command = method
    subject.wfile = Mock()
    with patch.object(server, "FRONTEND_DIST_DIR", str(site)), patch.object(subject, "send_response") as answer, \
         patch.object(subject, "send_header"), patch.object(subject, "end_headers"):
        getattr(subject, f"do_{method}")()
    assert answer.call_args.args[0] == status
    if method == "HEAD":
        subject.wfile.write.assert_not_called()
    elif body:
        subject.wfile.write.assert_called_once_with(body)


@pytest.mark.parametrize("status", [401, 403])
def test_refused_history_shows_live_traffic_outside_vercel_too(monkeypatch, status):
    monkeypatch.delenv("VERCEL", raising=False)
    client = Mock()
    client.get_departures.side_effect = OpenSkyAPIError("refused", status_code=status)
    subject = handler()
    with patch.object(server, "api_client", client), patch.object(subject, "_live_nearby_flights", return_value=[]):
        payload = subject.handle_flights("LFPO", "2026-10-08", "departure")
    assert payload["source"] == "unavailable"


def test_local_weather_outage_matches_the_public_api():
    subject = handler()
    with patch.object(subject, "handle_weather_volcanoes", side_effect=OpenSkyAPIError("Unavailable", 503)), \
         patch.object(subject, "send_error_response") as error:
        subject._handle_api_request("/api/weather-volcanoes", {})
    assert error.call_args.args[0] == 503
