from backend.global_snapshot import snapshot_emergencies

SNAPSHOT = {"time": 1000, "fields": ["icao24", "callsign", "squawk", "fix_age"],
            "aircraft": [["aaaaaa", "TAM9050", "7500", 10], ["bbbbbb", "AFR1", "1000", 0], ["cccccc", "JTL222", "7700", 0]]}


def test_lists_the_squawks_the_feed_does_not_have():
    found = snapshot_emergencies(lambda: SNAPSHOT, {"cccccc"}, now=1060)
    assert [(a["callsign"], a["last_contact"]) for a in found] == [("TAM9050", 990)]


def test_ignores_an_old_snapshot():
    assert snapshot_emergencies(lambda: SNAPSHOT, set(), now=2000) == []


def test_keeps_a_snapshot_a_few_minutes_old_with_its_own_time():
    found = snapshot_emergencies(lambda: SNAPSHOT, set(), now=1600)
    assert [a["time_position"] for a in found] == [990, 1000]
