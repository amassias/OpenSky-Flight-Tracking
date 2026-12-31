from backend.charts import approaches


def test_only_matching_public_approaches():
    row = dict(name="ILS 08", url="https://example.org/a.pdf", category="APP")
    data = dict(icao_code="LFPG", charts=dict(APP=[row, row, dict(row, url="javascript:x")], SID=[row]))
    assert approaches(data, "LFPG") == [dict(name="ILS 08", url=row["url"])]
    assert approaches(data, "EGLL") == []
    assert approaches({}, "LFPG") == []
