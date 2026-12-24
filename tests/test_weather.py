import base64
import gzip
import json
from pathlib import Path
from unittest.mock import MagicMock, patch

import pytest
from fastapi.testclient import TestClient

from api.index import app
from backend import weather
from backend.api_client import OpenSkyAPIError

client = TestClient(app)
FIXTURE = Path(__file__).parent / "fixtures" / "gfs-1p00-u250-20261224T18Z.grib2"
NOW = 1798138800  # 2026-12-24T19:00:00Z


@pytest.fixture(autouse=True)
def empty_cache():
    weather.clear_cache()
    yield
    weather.clear_cache()


def square(west=0, south=0):
    return [{"lon": west + x, "lat": south + y} for x, y in ((0, 0), (2, 0), (2, 2), (0, 2))]


def sigmet(**changes):
    return {"icaoId": "LFPW", "firName": "LFBB BORDEAUX", "seriesId": "4", "hazard": "TURB", "qualifier": "SEV", "base": 24000, "top": 38000,
            "validTimeFrom": NOW - 600, "validTimeTo": NOW + 3600, "geom": "AREA", "coords": square(), "rawSigmet": "LFBB SIGMET 4", "dir": "E", "spd": "20", **changes}


def airmet(**changes):
    return {"tag": "1C", "hazard": "ICE", "severity": "MOD", "geom": "AREA", "base": "FZL", "top": "190", "due_to": "ICE", "product": "ZULU",
            "validTime": "2026-12-24T18:00:00.000Z", "expireTime": NOW + 3600, "coords": [{"lat": str(p["lat"]), "lon": str(p["lon"])} for p in square()], **changes}


# Advisories -----------------------------------------------------------------

def test_sigmet_is_normalised_with_validity_levels_and_raw_text():
    [item] = weather.parse_international_sigmets([sigmet()], NOW)
    assert item["kind"] == "sigmet" and item["hazard"] == "turbulence"
    assert (item["base_ft"], item["top_ft"]) == (24000, 38000)
    assert (item["valid_from"], item["valid_to"]) == (NOW - 600, NOW + 3600)
    assert item["raw"] == "LFBB SIGMET 4"
    ring = item["polygons"][0]
    assert ring[0] == ring[-1] and len(ring) == 5


def test_expired_future_and_shapeless_advisories_are_left_out():
    reports = [sigmet(validTimeTo=NOW), sigmet(validTimeFrom=NOW + 60), sigmet(coords=[]), sigmet(coords=None), sigmet(validTimeTo=None), "junk"]
    assert weather.parse_international_sigmets(reports, NOW) == []


def test_several_areas_and_the_date_line_are_kept_whole():
    crossing = [{"lon": 178, "lat": 0}, {"lon": -178, "lat": 0}, {"lon": -178, "lat": 3}, {"lon": 178, "lat": 3}]
    [item] = weather.parse_international_sigmets([sigmet(geom="AREAS", coords=[square(), crossing])], NOW)
    assert len(item["polygons"]) == 2
    assert [point[0] for point in item["polygons"][1]] == [178, 182, 182, 178, 178]


def test_us_sigmets_and_airmets_share_the_same_shape():
    us = {"icaoId": "KKCI", "seriesId": "12C", "hazard": "CONVECTIVE", "airSigmetType": "SIGMET", "altitudeHi1": 40000, "altitudeLow1": None,
          "validTimeFrom": NOW - 60, "validTimeTo": NOW + 60, "rawAirSigmet": "CONVECTIVE SIGMET 12C", "coords": square()}
    [storm] = weather.parse_us_sigmets([us], NOW)
    [ice] = weather.parse_airmets([airmet()], NOW)
    assert storm["hazard"] == "thunderstorm" and storm["top_ft"] == 40000
    assert ice["kind"] == "airmet" and ice["hazard"] == "icing"
    assert ice["top_ft"] == 19000 and ice["base_ft"] is None and ice["base_label"] == "FZL"
    assert set(storm) == set(ice)


def test_airmets_with_the_same_tag_keep_distinct_altitude_bands():
    reports = [airmet(base="160", top="340"), airmet(base="180", top="420")]
    first, second = weather.parse_airmets(reports, NOW)
    assert first["id"] != second["id"]


def test_upcoming_advisories_start_while_the_feed_is_cached():
    upcoming = sigmet(validTimeFrom=NOW + 60)
    with patch.object(weather, "_download", side_effect=lambda url, **_: json.dumps([upcoming] if "isigmet" in url else []).encode()) as download:
        assert weather.advisories(NOW)["advisories"] == []
        assert len(weather.advisories(NOW + 60)["advisories"]) == 1
        assert download.call_count == len(weather.ADVISORY_FEEDS)


def test_freezing_level_lines_are_not_hazard_areas():
    assert weather.parse_airmets([airmet(hazard="FZLVL", geom="LINE"), airmet(hazard="M_FZLVL")], NOW) == []


def test_one_failing_advisory_feed_leaves_the_others_and_is_named():
    def fetch(url, **_):
        if "gairmet" in url:
            raise weather.WeatherSourceError("timeout")
        return json.dumps([sigmet()] if "isigmet" in url else []).encode()
    with patch.object(weather, "_download", side_effect=fetch):
        result = weather.advisories(NOW)
    assert len(result["advisories"]) == 1
    assert result["unavailable"] == ["airmet"]


def test_no_advisory_feed_at_all_is_an_error_not_an_empty_sky():
    with patch.object(weather, "_download", side_effect=weather.WeatherSourceError("down")):
        with pytest.raises(OpenSkyAPIError):
            weather.advisories(NOW)


def test_cached_advisories_expire_with_their_validity():
    with patch.object(weather, "_download", side_effect=lambda url, **_: json.dumps([sigmet(validTimeTo=NOW + 60)] if "isigmet" in url else []).encode()):
        assert len(weather.advisories(NOW)["advisories"]) == 1
        assert weather.advisories(NOW + 61)["advisories"] == []


# Volcanoes ------------------------------------------------------------------

def volcano_feed(published="Tue, 22 Dec 2026 01:55:24 -0500"):
    return f"""<?xml version="1.0" encoding="ISO-8859-1"?>
<rss version="2.0" xmlns:georss="http://www.georss.org/georss"><channel><pubDate>{published}</pubDate>
<item><title>Great Sitkin (United States) - Report for 17 December-23 December 2026 - Continuing Eruptive Activity</title>
<description>long text</description><guid>https://volcano.si.edu/reports_weekly.cfm#vn_311120</guid><georss:point>52.0760 -176.1300</georss:point></item>
<item><title>No position (Nowhere) - Report for x - New</title></item></channel></rss>""".encode("latin-1")


def test_volcano_report_keeps_position_activity_and_period_only():
    result = weather.parse_volcanoes(volcano_feed(), NOW)
    assert result["volcanoes"] == [{"name": "Great Sitkin", "country": "United States", "activity": "continuing", "latitude": 52.076, "longitude": -176.13,
                                   "url": "https://volcano.si.edu/reports_weekly.cfm#vn_311120"}]
    assert result["period"] == "17 December-23 December 2026"
    assert result["published_at"] == 1797922524


def test_an_abandoned_volcano_report_is_refused():
    with pytest.raises(weather.WeatherSourceError):
        weather.parse_volcanoes(volcano_feed("Tue, 01 Dec 2026 01:55:24 -0500"), NOW)


# Stations -------------------------------------------------------------------

HEADER = ("raw_text,station_id,observation_time,latitude,longitude,temp_c,dewpoint_c,wind_dir_degrees,wind_speed_kt,wind_gust_kt,visibility_statute_mi,"
          "altim_in_hg,wx_string,sky_cover,cloud_base_ft_agl,sky_cover,cloud_base_ft_agl,flight_category")


def test_station_table_keeps_the_newest_recent_report_of_each_station():
    rows = [
        '"METAR LFPG",LFPG,2026-12-24T18:30:00.000Z,49.01,2.55,8,6,240,12,22,6+,29.92,-RA,FEW,1000,BKN,2000,MVFR',
        '"METAR LFPG",LFPG,2026-12-24T18:00:00.000Z,49.01,2.55,9,6,240,12,,6+,29.92,,,,,,VFR',
        '"METAR OLD",OLDD,2026-12-24T12:00:00.000Z,10,10,9,6,240,12,,6+,29.92,,,,,,VFR',
        '"METAR AHEAD",AHED,2026-12-24T22:00:00.000Z,10,10,9,6,240,12,,6+,29.92,,,,,,VFR',
        '"METAR NOPOS",NPOS,2026-12-24T18:30:00.000Z,,,9,6,VRB,2,,6+,29.92,,,,,,VFR',
    ]
    table = weather.parse_stations(gzip.compress("\n".join([HEADER, *rows]).encode()), NOW)
    [station] = [dict(zip(table["fields"], row)) for row in table["stations"]]
    assert station["icao"] == "LFPG" and station["category"] == "MVFR"
    assert station["observed_at"] == NOW - 1800
    assert (station["wind_dir"], station["wind_kt"], station["gust_kt"]) == (240, 12, 22)
    assert station["qnh_hpa"] == 1013 and station["weather"] == "-RA" and station["ceiling_ft"] == 2000 and station["cover"] == "BKN"


def test_a_compressed_table_cannot_expand_without_limit():
    with patch.object(weather, "MAX_UNPACKED_BYTES", 1000), pytest.raises(weather.WeatherSourceError):
        weather.parse_stations(gzip.compress(b"x" * 100_000), NOW)


# Model grids ----------------------------------------------------------------

def test_decodes_a_real_gfs_message():
    # Expected values are the wind Open-Meteo gave for the same model hour, turned into the eastward component.
    grid = weather.decode_grib(FIXTURE.read_bytes())
    assert (grid.nx, grid.ny, grid.step) == (360, 181, 1.0)
    at = lambda lat, lon: grid.values[(90 - lat) * 360 + lon % 360]
    for lat, lon, expected in ((48, 2, 5.6), (45, -72, 48.7), (-30, 100, 35.4), (40, -75, 43.7), (-45, 0, 38.9)):
        assert at(lat, lon) == pytest.approx(expected, abs=1), (lat, lon)
    assert max(grid.values) < 130 and min(grid.values) > -80


@pytest.mark.parametrize("payload", [b"", b"<html>denied</html>", FIXTURE.read_bytes()[:3000]])
def test_a_broken_message_is_an_error(payload):
    with pytest.raises(weather.WeatherSourceError):
        weather.decode_grib(payload)


def test_forecast_steps_use_the_hour_nearest_now_and_fall_back_to_older_runs():
    steps = weather.forecast_steps(NOW)
    assert steps[0] == (1798113600, 6)  # 12Z run, valid 18Z
    assert {run + hour * 3600 for run, hour in steps} == {1798135200}
    assert [hour for _, hour in steps] == [6, 12, 18, 24]


INDEX = "\n".join([
    "1:0:d=2026122412:HGT:250 mb:6 hour fcst:", "2:100:d=2026122412:UGRD:250 mb:6 hour fcst:", "3:53308:d=2026122412:VGRD:250 mb:6 hour fcst:",
    "4:106516:d=2026122412:PRATE:surface:6 hour fcst:", "5:159724:d=2026122412:PRATE:surface:0-6 hour ave fcst:"])


def test_wind_grid_names_its_run_level_and_valid_time():
    def fetch(url, **options):
        return INDEX.encode() if url.endswith(".idx") else FIXTURE.read_bytes()
    with patch.object(weather, "_download", side_effect=fetch) as download:
        result = weather.grid("wind", "FL340", NOW)
        weather.grid("wind", "FL340", NOW + 60)
    assert [call.kwargs.get("byte_range") for call in download.call_args_list] == [None, (100, 53307), (53308, 106515)]
    assert (result["run_at"], result["valid_at"], result["level"]) == (1798113600, 1798135200, {"id": "FL340", "hpa": 250})
    assert len(base64.b64decode(result["planes"]["u"])) == 360 * 181


def test_an_older_run_is_used_when_the_newest_is_not_published():
    def fetch(url, **options):
        if "/12/atmos/" in url:
            raise weather.WeatherSourceError("404")
        return INDEX.encode() if url.endswith(".idx") else FIXTURE.read_bytes()
    with patch.object(weather, "_download", side_effect=fetch):
        assert weather.grid("wind", "FL340", NOW)["run_at"] == 1798113600 - 6 * 3600


def test_grid_never_serves_a_forecast_for_another_time_when_the_source_is_down():
    with patch.object(weather, "_download", side_effect=lambda url, **_: INDEX.encode() if url.endswith(".idx") else FIXTURE.read_bytes()):
        weather.grid("wind", "FL340", NOW)
    with patch.object(weather, "_download", side_effect=weather.WeatherSourceError("down")):
        assert weather.grid("wind", "FL340", NOW + 3 * 3600 // 2)["valid_at"] == 1798135200
        with pytest.raises(OpenSkyAPIError):
            weather.grid("wind", "FL340", NOW + 4 * 3600)


@pytest.mark.parametrize("field,level", [("wind", "FL999"), ("wind", ""), ("temperature", "FL340")])
def test_unknown_grids_are_refused_before_any_request(field, level):
    with patch.object(weather, "_download") as download, pytest.raises(ValueError):
        weather.grid(field, level, NOW)
    download.assert_not_called()


# Download limits and routes -------------------------------------------------

class Response:
    def __init__(self, status=200, chunks=(b"abc",)):
        self.status_code, self.chunks = status, chunks

    def iter_content(self, _size):
        yield from self.chunks

    def __enter__(self):
        return self

    def __exit__(self, *_):
        return False


def test_download_stops_at_the_size_limit_and_checks_the_status():
    with patch.object(weather._session, "get", return_value=Response(chunks=[b"x" * 600] * 3)), pytest.raises(weather.WeatherSourceError):
        weather._download("https://example.org", limit=1000)
    with patch.object(weather._session, "get", return_value=Response(status=503)), pytest.raises(weather.WeatherSourceError):
        weather._download("https://example.org")
    # NOAA has nothing to report.
    with patch.object(weather._session, "get", return_value=Response(status=204, chunks=[])):
        assert weather._download("https://example.org") == b""
    # A server that ignores the range would send the whole file.
    with patch.object(weather._session, "get", return_value=Response(status=200)), pytest.raises(weather.WeatherSourceError):
        weather._download("https://example.org", byte_range=(0, 2))
    with patch.object(weather._session, "get", return_value=Response()) as get:
        assert weather._download("https://example.org") == b"abc"
    assert get.call_args.kwargs["timeout"] and get.call_args.kwargs["headers"]["User-Agent"] == "SkyTrace/1.0"


def test_weather_routes_are_shared_by_the_cdn_and_validate_their_input():
    with patch.object(weather, "advisories", return_value={"advisories": []}), patch.object(weather, "volcanoes", return_value={"volcanoes": []}), \
         patch.object(weather, "stations", return_value={"stations": []}), patch.object(weather, "grid", return_value={"planes": {}}) as grid:
        for path in ("advisories", "volcanoes", "stations", "grid?field=wind&level=FL340"):
            response = client.get(f"/api/weather-{path}")
            assert response.status_code == 200 and response.json()["success"] is True
            assert "s-maxage" in response.headers["cache-control"]
    assert grid.call_args.args == ("wind", "FL340")
    assert client.get("/api/weather-grid", params={"field": "wind", "level": "nope"}).status_code == 400


def test_weather_routes_report_an_upstream_failure():
    with patch.object(weather, "_download", side_effect=weather.WeatherSourceError("down")):
        response = client.get("/api/weather-volcanoes")
    assert response.status_code == 503 and response.json()["success"] is False


def test_a_broken_grib_file_cannot_ask_for_more_points_than_the_grid():
    message = bytearray(FIXTURE.read_bytes())
    offset = 16
    while message[offset + 4] != 5:
        offset += int.from_bytes(message[offset:offset + 4], "big")
    message[offset + 31:offset + 35] = b"\xff\xff\xff\xff"
    with pytest.raises(weather.WeatherSourceError):
        weather.decode_grib(bytes(message))


def test_the_forecast_search_stops_before_the_function_limit():
    clock = iter([0, 0, 15, 30, 45, 60])
    with patch.object(weather, "_download", side_effect=weather.WeatherSourceError("slow")) as download, \
         patch.object(weather.time, "monotonic", side_effect=lambda: next(clock)), pytest.raises(weather.WeatherSourceError):
        weather._load_fields("1p00", ["UGRD:300 mb"], NOW)
    assert download.call_count == 2


def test_a_forecast_download_cannot_keep_streaming_after_the_deadline():
    response = MagicMock(status_code=200)
    response.iter_content.return_value = iter([b"first chunk", b"late chunk"])
    response.__enter__.return_value = response
    with patch.object(weather._session, "get", return_value=response), \
         patch.object(weather.time, "monotonic", side_effect=[0, 0, 10, 21]), \
         pytest.raises(weather.WeatherSourceError, match="deadline"):
        weather._download("https://example.test/gfs", deadline=20)
