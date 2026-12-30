"""The published routes: who goes where, and who is out of reach over an ocean."""
import os

import pytest
import requests

from backend import world_routes
from backend.world_routes import build, read_index, refresh_index

AIRPORTS = {"LFPG": (49.0, 2.55), "KJFK": (40.64, -73.78), "LFMN": (43.66, 7.2)}
NOW = 1_800_000_000


def state(code, callsign, lat, lon, altitude=11000, ground=False, at=NOW):
    return [code, callsign, "", at, at, lon, lat, altitude, ground, 230, 270]


@pytest.fixture
def index(tmp_path):
    path = tmp_path / "routes.csv"
    path.write_text("\ufeffCallsign,Code,Number,AirlineCode,AirportCodes\nAFR22,AFR,22,AFR,LFPG-KJFK\nAFR7,AFR,7,AFR,KJFK-LFPG\nAFR99,AFR,99,AFR,LFPG\n", encoding="utf-8")
    return path


def test_joins_airborne_callsigns_only(index):
    document = build({"time": NOW, "states": [state("a00001", "AFR22 ", 50, -5), state("a00002", "AFR7", 49, 2.5, 100, True), state("a00003", "GLIDER", 1, 1)]}, None, None, index, AIRPORTS)
    assert document["routes"] == {"AFR22": "LFPG-KJFK"}
    assert document["airborne"] == 2 and document["lost"] == []


def test_a_route_needs_two_airports(index):
    assert read_index(index, {"AFR22", "AFR99"}) == {"AFR22": "LFPG-KJFK"}


def test_remembers_an_aircraft_lost_over_the_ocean_until_it_is_due(index):
    before = {"time": NOW - 120, "states": [state("a00001", "AFR7", 48, -52, at=NOW - 120), state("a00004", "AFR22", 49.1, 2.6, 900, at=NOW - 120)]}
    first = build({"time": NOW, "states": []}, before, None, index, AIRPORTS)
    # The one at 900 m has landed.
    assert first["lost"] == [["a00001", "AFR7", "KJFK-LFPG", NOW - 120, 48, -52]]
    later = build({"time": NOW + 3 * 3600, "states": []}, None, first, index, AIRPORTS)
    assert len(later["lost"]) == 1
    assert build({"time": NOW + 7 * 3600, "states": []}, None, first, index, AIRPORTS)["lost"] == []
    # Heard again, even on the ground: no longer lost.
    assert build({"time": NOW + 60, "states": [state("a00001", "AFR7", 49, 2.5, 0, True)]}, None, first, index, AIRPORTS)["lost"] == []


def test_keeps_the_last_route_file_for_a_day_when_the_source_fails(index, capsys):
    def down(*_, **__):
        raise requests.ConnectionError("down")

    os.utime(index, (NOW - 7200, NOW - 7200))
    assert refresh_index(index, NOW, down) is True
    assert refresh_index(index, NOW + world_routes.KEEP_SECONDS, down) is False
    assert refresh_index(index, NOW - 7000, lambda *_, **__: pytest.fail("fresh enough")) is True


def test_a_copy_kept_under_an_hour_was_downloaded_in_that_hour(index):
    hour = NOW // 3600 * 3600
    os.utime(index, (hour - 60, hour - 60))
    asked = []

    def down(*_, **__):
        asked.append(1)
        raise requests.ConnectionError("down")

    # A minute old, but saved again under the new hour it would soon be downloaded on every run.
    assert refresh_index(index, hour + 60, down) is True
    assert asked == [1]


def test_refuses_a_truncated_route_file(index):
    class Short:
        content = b"Callsign\n"

        def raise_for_status(self):
            pass

    os.utime(index, (NOW - 7200, NOW - 7200))
    before = index.read_bytes()
    assert refresh_index(index, NOW, lambda *_, **__: Short()) is True
    assert index.read_bytes() == before
