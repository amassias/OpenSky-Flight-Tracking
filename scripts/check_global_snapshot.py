#!/usr/bin/env python3
"""Fail when production does not serve a recent world snapshot.

Run by .github/workflows/check-global-snapshot.yml. The age comes from the snapshot's observation
time, so a publisher that stopped is detected even though the API still answers.
"""
import json
import re
import sys
import time
from typing import Any, Optional
from urllib.request import urlopen

URL = "https://opensky-flight-tracking.vercel.app/api/global-snapshot"
# Two missed publications at the 15-minute cadence.
MAX_AGE_SECONDS = 30 * 60


def has_usable_positions(snapshot: dict) -> bool:
    fields, aircraft, columns = snapshot.get("fields"), snapshot.get("aircraft"), snapshot.get("columns")
    if isinstance(columns, list) and columns and all(isinstance(column, list) for column in columns):
        aircraft = [list(row) for row in zip(*columns)]
    count = snapshot.get("count")
    if not isinstance(fields, list) or not isinstance(aircraft, list) or type(count) is not int or count <= 0 or count != len(aircraft):
        return False
    try:
        code, latitude, longitude = (fields.index(name) for name in ("icao24", "latitude", "longitude"))
    except ValueError:
        return False
    for row in aircraft:
        if not isinstance(row, list) or len(row) <= max(code, latitude, longitude):
            continue
        if (isinstance(row[code], str) and re.fullmatch(r"[0-9a-f]{6}", row[code], re.IGNORECASE)
                and type(row[latitude]) in (int, float) and -90 <= row[latitude] <= 90
                and type(row[longitude]) in (int, float) and -180 <= row[longitude] <= 180):
            return True
    return False


def problem(snapshot: Any, now: float) -> Optional[str]:
    """Why this answer is not a recent world snapshot, or None when it is."""
    if not isinstance(snapshot, dict) or snapshot.get("success") is not True or type(snapshot.get("time")) is not int:
        return "the response has no usable world snapshot"
    if not has_usable_positions(snapshot):
        return "the world snapshot has no usable aircraft positions or an inconsistent count"
    age = int(now - snapshot["time"])
    return None if -60 <= age < MAX_AGE_SECONDS else f"the world snapshot is {age} seconds old"


def check(url: str) -> int:
    try:
        with urlopen(url, timeout=20) as response:
            snapshot = json.load(response)
    except (ValueError, OSError) as exc:
        print(f"::error::Global snapshot check failed: {exc}")
        return 1
    reason = problem(snapshot, time.time())
    if reason:
        print(f"::error::Global snapshot check failed: {reason}")
        return 1
    print(f"Global snapshot: {snapshot['count']} aircraft, {int(time.time() - snapshot['time'])} seconds old.")
    return 0


def main(url: str = URL) -> int:
    """The rows of the public API, then the columns the app itself asks for."""
    return max([check(url), check(f"{url}?layout=columns")])


if __name__ == "__main__":
    sys.exit(main(*sys.argv[1:]))
