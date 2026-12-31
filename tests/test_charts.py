from backend.charts import approaches


def test_only_matching_public_approaches():
    row = dict(name="ILS 08", url="https://example.org/a.pdf", category="APP")
    data = dict(icao_code="LFPG", charts=dict(APP=[row, row, dict(row, url="javascript:x")], SID=[row]))
    assert approaches(data, "LFPG") == [dict(name="ILS 08", url=row["url"])]
    assert approaches(data, "EGLL") == []
    assert approaches({}, "LFPG") == []


def test_invalid_response_is_not_cached_as_missing(monkeypatch):
    from backend import charts
    monkeypatch.setenv("SKYLINK_API_KEY", "test")
    replies = iter([{"error_msg": "busy"}, {"icao_code": "LFPG", "charts": {}}])

    class Response:
        status_code = 200

        def raise_for_status(self):
            pass

        def json(self):
            return next(replies)

    monkeypatch.setattr(charts.requests, "get", lambda *a, **kw: Response())
    charts._fetch.cache_clear()
    assert charts.airport_charts("LFPG") is None
    assert charts.airport_charts("LFPG") == []
    charts._fetch.cache_clear()


def test_provider_404_is_cached(monkeypatch):
    from backend import charts
    monkeypatch.setenv("SKYLINK_API_KEY", "test")
    calls = []

    def missing(*args, **kwargs):
        calls.append(1)
        response = charts.requests.Response()
        response.status_code = 404
        return response

    monkeypatch.setattr(charts.requests, "get", missing)
    charts._fetch.cache_clear()
    assert charts.airport_charts("KJFK") == []
    assert charts.airport_charts("KJFK") == []
    assert len(calls) == 1
    charts._fetch.cache_clear()
