"""#27: a missed publication is detected from the observation time, and recovery clears it."""
from scripts.check_global_snapshot import problem

NOW = 1_800_000_000


def snapshot(age, **changes):
    return {"success": True, "count": 11_000, "time": NOW - age, **changes}


def test_fresh_missed_and_recovered_publications():
    assert problem(snapshot(300), NOW) is None
    assert "1800 seconds old" in problem(snapshot(1800), NOW)
    assert problem(snapshot(60), NOW) is None


def test_unusable_answers_are_problems():
    for payload in (None, {}, snapshot(0, success=False), snapshot(0, count=0), snapshot(0, time="now"), snapshot(-120)):
        assert problem(payload, NOW)
