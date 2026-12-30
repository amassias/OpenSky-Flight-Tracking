"""#27: a missed publication is detected from the observation time, and recovery clears it."""
from scripts.check_global_snapshot import problem

NOW = 1_800_000_000


def snapshot(age, **changes):
    return {"success": True, "count": 1, "time": NOW - age,
            "fields": ["latitude", "icao24", "longitude"], "aircraft": [[48, "abc123", 2]], **changes}


def test_fresh_missed_and_recovered_publications():
    assert problem(snapshot(300), NOW) is None
    assert "1800 seconds old" in problem(snapshot(1800), NOW)
    assert problem(snapshot(60), NOW) is None


def test_unusable_answers_are_problems():
    for payload in (None, {}, snapshot(0, success=False), snapshot(0, count=0), snapshot(0, time="now"), snapshot(-120)):
        assert problem(payload, NOW)


def test_report_requires_an_accurately_counted_usable_position():
    assert problem(snapshot(0, fields=[]), NOW)
    assert problem(snapshot(0, count=2), NOW)
    assert problem(snapshot(0, aircraft=[[91, "abc123", 2]]), NOW)
    assert problem(snapshot(0, aircraft=[[True, "abc123", 2]]), NOW)
    assert problem(snapshot(0, time=True), NOW)
    assert problem(snapshot(0, count=2, aircraft=[None, [48, "abc123", 2]]), NOW) is None


def test_the_columns_the_app_reads_are_checked_too():
    columns = snapshot(0, aircraft=None, columns=[[48, 91], ["abc123", "def456"], [2, 3]], count=2)
    assert problem(columns, NOW) is None
    assert problem({**columns, "count": 3}, NOW)
    assert problem({**columns, "columns": [[], [], []]}, NOW)
