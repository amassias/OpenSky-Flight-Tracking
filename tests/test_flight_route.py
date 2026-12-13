from unittest.mock import patch

import pytest
from backend.server import FlightServerHandler


def test_route_is_independent_of_profile_and_operations():
    handler = object.__new__(FlightServerHandler)
    with patch("backend.server.api_client.get_callsign_route", return_value={"route_source": "callsign", "departure_latitude": 49}), patch("backend.server.api_client.get_aircraft_profile") as profile, patch("backend.server.api_client.get_flightaware_details") as operations:
        assert handler.handle_flight_route("afr123")["departure_latitude"] == 49
        profile.assert_not_called()
        operations.assert_not_called()
    with pytest.raises(ValueError):
        handler.handle_flight_route("../invalid")
