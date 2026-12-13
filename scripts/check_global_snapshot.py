#!/usr/bin/env python3
"""Fail when production does not serve a recent world snapshot.

Run by .github/workflows/check-global-snapshot.yml. The age comes from the snapshot's observation
time, so a publisher that stopped is detected even though the API still answers.
"""
import json
import sys
import time
from typing import Any, Optional
from urllib.request import urlopen

URL = "https://opensky-flight-tracking.vercel.app/api/global-snapshot"
# Two missed publications at the 15-minute cadence.
MAX_AGE_SECONDS = 30 * 60


def problem(snapshot: Any, now: float) -> Optional[str]:
    """Why this answer is not a recent world snapshot, or None when it is."""
    if not isinstance(snapshot, dict) or not snapshot.get("success") or not snapshot.get("count") or not isinstance(snapshot.get("time"), int):
        return "the response has no usable world snapshot"
    age = int(now - snapshot["time"])
    return None if -60 <= age < MAX_AGE_SECONDS else f"the world snapshot is {age} seconds old"


def main(url: str = URL) -> int:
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


if __name__ == "__main__":
    sys.exit(main(*sys.argv[1:]))
