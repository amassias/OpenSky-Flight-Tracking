"""One rolling history for the published world and the current-flight fallback."""
import json
import time
from unittest.mock import Mock

import pytest

from backend.api_client import OpenSkyAPIError, OpenSkyClient
from backend.position_history import RETAIN_SECONDS, update_history

NOW = 1_800_000_000


def state(at, *, code="abc123", callsign="TEST42 ", ground=False, altitude=3000.6):
    return [code, callsign, "France", at, NOW, 2.123456, 48, altitude, ground, 200, 90]


def publish(previous, output, at, *rows):
    update_history({"time": at, "states": rows}, previous, output)
    return json.loads((output / "history-3.json").read_text())


def test_publication_samples_position_time_and_prunes_absent_aircraft(tmp_path):
    previous, output = tmp_path / "old", tmp_path / "new"
    previous.mkdir()
    output.mkdir()
    old_at = NOW - RETAIN_SECONDS - 1
    seed = publish(output, previous, old_at, state(old_at, code="aaaaa3"), state(old_at))
    assert "aaaaa3" in seed
    first = state(NOW - 302, code="ABC123")
    publish(previous, output, NOW - 300, first)
    publish(output, previous, NOW - 240, first, state(NOW - 240, code="bbbbbb", altitude=None))
    result = publish(previous, output, NOW, state(NOW - 1), state(NOW - 600, code="cccccc"))
    assert result == {"abc123": [
        [NOW - 302, 48, 2.1235, 3001, 90, False, "TEST42"],
        [NOW - 1, 48, 2.1235, 3001, 90, False, "TEST42"],
    ]}
    assert not (output / "history-c.json").exists()


def test_publication_keeps_a_leg_boundary_even_inside_the_sample_interval(tmp_path):
    old, new = tmp_path / "old", tmp_path / "new"
    old.mkdir()
    new.mkdir()
    publish(new, old, NOW - 300, state(NOW - 301, ground=True))
    result = publish(old, new, NOW - 240, state(NOW - 241))
    assert [point[5] for point in result["abc123"]] == [True, False]


def test_fallback_is_last_and_reuses_history_when_opensky_is_paused(monkeypatch, tmp_path):
    monkeypatch.setenv("VERCEL", "1")
    monkeypatch.setattr("time.time", lambda: NOW)
    old, new = tmp_path / "old", tmp_path / "new"
    old.mkdir()
    new.mkdir()
    publish(new, old, NOW - 900, state(NOW - 901, callsign="OLD42"))
    publish(old, new, NOW - 600, state(NOW - 601))
    history = publish(new, old, NOW - 300, state(NOW - 301))
    client = OpenSkyClient()
    failure = OpenSkyAPIError("timed out", status_code=504)
    response = Mock()
    response.json.return_value = history
    steps = Mock()
    steps.public.side_effect = failure
    steps.opensky.side_effect = failure
    steps.history.return_value = response
    client._get_public_track = steps.public
    client._make_request = steps.opensky
    client.session.get = steps.history

    result = client.get_track("ABC123", 0, "test42")
    assert result["source"] == "skytrace-history"
    assert result["trace_kind"] == "recent"
    assert result["path"] == [
        [NOW - 601, 48, 2.1235, 3001, 90, False],
        [NOW - 301, 48, 2.1235, 3001, 90, False],
    ]
    assert [step[0] for step in steps.mock_calls if step[0] in {"public", "opensky", "history"}] == [
        "public", "opensky", "history",
    ]
    assert steps.opensky.call_args.kwargs["timeout_sec"] <= 2
    assert "history-3.json" in steps.history.call_args.args[0]
    assert client.get_track("abc123", 0, "TEST42") == result
    assert client.get_track("abc123", NOW - 300) == {}
    with pytest.raises(OpenSkyAPIError):
        client.get_track("abc123", 0, "OTHER42")
    steps.opensky.assert_called_once()
    steps.history.assert_called_once()


def test_opensky_success_takes_priority_over_history(monkeypatch):
    monkeypatch.setenv("VERCEL", "1")
    client = OpenSkyClient()
    client._get_public_track = Mock(return_value={})
    now = int(time.time())
    path = [[now - 300, 48, 2, 3000, 90, False], [now - 10, 48.1, 2.1, 3100, 91, False]]
    client._make_request = Mock(return_value={"icao24": "abc123", "path": path})
    client.session.get = Mock()

    assert client.get_track("abc123", 0)["source"] == "opensky"
    client.session.get.assert_not_called()


def test_an_unknown_callsign_after_takeoff_cannot_reuse_the_previous_legs_callsign(monkeypatch, tmp_path):
    monkeypatch.setattr(time, "time", lambda: NOW)
    old, new = tmp_path / "old", tmp_path / "new"
    old.mkdir()
    new.mkdir()
    publish(new, old, NOW - 900, state(NOW - 901, ground=True))
    publish(old, new, NOW - 600, state(NOW - 601, callsign=None))
    tracks = publish(new, old, NOW - 300, state(NOW - 301, callsign=None))
    client = OpenSkyClient()
    client.session.get = Mock()
    client.session.get.return_value.json.return_value = tracks

    assert client._get_history_track("abc123", "TEST42") == {}
    assert client._get_history_track("abc123", "")["callsign"] == ""
