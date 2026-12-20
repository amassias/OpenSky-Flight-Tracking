import json

from scripts import check_services as services


def test_json_check_requires_the_expected_key_and_content():
    check = services.json_with("ac")
    assert check(b'{"ac": [{"hex": "abc"}]}') is None
    assert check(b'{"ac": []}') == "no data in 'ac'"
    assert check(b'<html>runtime error</html>') == "answer is not JSON"


def test_overpass_answering_200_with_an_error_page_is_down():
    assert services.json_with("elements")(b"<?xml version='1.0'?><html>runtime error</html>") == "answer is not JSON"


def test_image_and_text_checks():
    assert services.image(b"\x89PNG\r\n\x1a\n rest") is None
    assert services.image(b"<ServiceException/>") == "answer is not an image"
    assert services.containing(b"WMS_Capabilities")(b"<WMS_Capabilities/>") is None


def test_a_service_is_down_only_after_two_failures_in_a_row():
    flaky, broken = services.SERVICES[0], services.SERVICES[1]
    answers = {flaky.name: iter(["timeout", None]), broken.name: iter(["HTTP 503", "HTTP 503"])}
    waits = []
    report = services.run([flaky, broken], lambda service: next(answers[service.name]), waits.append)
    assert report == {"up": [flaky.name], "down": {broken.name: "HTTP 503"}}
    assert waits == [services.RETRY_SECONDS]


def test_one_working_mirror_is_enough(monkeypatch):
    service = next(item for item in services.SERVICES if item.mirrors)
    monkeypatch.setattr(services, "ask", lambda _service, url: None if "coffee" in url else "HTTP 406")
    assert services.probe(service) is None


def test_every_service_of_the_architecture_is_listed():
    names = " ".join(service.name for service in services.SERVICES)
    for expected in ("adsb.lol", "adsb.fi", "OpenSky", "adsbdb", "vrs-standing-data", "Planespotters", "Wikimedia",
                     "NOAA", "RainViewer", "EUMETSAT", "DWD", "FAA", "OpenStreetMap", "NASA", "Relief", "OpenFreeMap", "Overpass", "SkyTrace"):
        assert expected in names


def test_empty_squawk_feed_opens_an_incident_after_three_comparable_runs():
    report = {"up": [], "down": {}}
    state = check_emergency_sample(report, 0)
    assert state == {"adsb_lol": 0, "global_snapshot": 2, "streak": 1}
    assert not report["down"]
    state = check_emergency_sample(report, state["streak"])
    assert state["streak"] == 2
    assert not report["down"]
    state = check_emergency_sample(report, state["streak"])
    assert state["streak"] == 3
    assert "adsb.lol (squawks)" in report["down"]
    assert "0" in report["down"]["adsb.lol (squawks)"]
    assert "2" in report["down"]["adsb.lol (squawks)"]


def test_empty_skies_and_unavailable_sources_break_the_streak_without_claiming_recovery():
    for snapshot in ({"time": 1000, "fields": ["squawk", "icao24"], "aircraft": []}, {}, {"time": -1000, "fields": ["squawk", "icao24"], "aircraft": [["7700", "abc123"]]}):
        report = {"up": [], "down": {}}
        state = check_emergency_sample(report, 2, snapshot=snapshot)
        assert state["streak"] == 0
        assert report == {"up": [], "down": {}}


def test_nonempty_squawk_feed_marks_the_incident_as_recovered():
    report = {"up": [], "down": {}}
    state = check_emergency_sample(report, 3, squawks=[{"hex": "abc123", "squawk": "7700", "seen": 1}], snapshot={})
    assert state == {"adsb_lol": 1, "global_snapshot": None, "streak": 0}
    assert report == {"up": ["adsb.lol (squawks)"], "down": {}}


def check_emergency_sample(report, streak, *, squawks=(), snapshot=None):
    if snapshot is None:
        snapshot = {"time": 1000, "fields": ["squawk", "icao24"], "aircraft": [
            ["7600", "abc123"], [7700, "abc124"], ["1200", "abc125"],
        ]}

    def ask(service, _url):
        payload = {"now": 1000, "ac": list(squawks)} if service.name == "adsb.lol (squawks)" else snapshot
        return service.check(json.dumps(payload).encode())

    return services.check_emergency_sources(report, streak, ask_once=ask, now=1000)
