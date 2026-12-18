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
