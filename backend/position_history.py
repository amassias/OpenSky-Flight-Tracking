"""Rolling, sharded position history from the published OpenSky snapshots."""
import json
import math
import re
import sys
import time
from collections import OrderedDict
from pathlib import Path
from threading import Lock

import requests

from backend.flight_logic import _extract_current_flight_leg

HISTORY_ORIGIN = (
    "https://raw.githubusercontent.com/amassias/OpenSky-Flight-Tracking/refs/heads/data/global-snapshot"
)
SHARDS = "0123456789abcdef"
RETAIN_SECONDS = 75 * 60
TRACE_SECONDS = 60 * 60
MAX_FIX_AGE = 15 * 60
SAMPLE_SECONDS = 210
MAX_SHARD_BYTES = 768 * 1024


def _hex(value):
    return isinstance(value, str) and re.fullmatch(r"[0-9a-f]{6}", value)


def _number(value):
    return type(value) in (int, float) and math.isfinite(value)


def _callsign(value):
    return "".join(value.upper().split()) if isinstance(value, str) else ""


def _valid_point(point, earliest, latest):
    return (
        isinstance(point, list) and len(point) == 7
        and all(_number(value) for value in point[:3])
        and earliest <= point[0] <= latest
        and -90 <= point[1] <= 90 and -180 <= point[2] <= 180
        and all(value is None or _number(value) for value in point[3:5])
        and type(point[5]) is bool and isinstance(point[6], str)
    )


def update_history(snapshot, previous: Path, output: Path):
    now = snapshot["time"]
    additions = {shard: {} for shard in SHARDS}
    for row in snapshot["states"]:
        if not isinstance(row, list) or len(row) < 11:
            continue
        code, callsign, _, at, _, lon, lat, altitude, ground, _, heading = row[:11]
        code = code.lower() if isinstance(code, str) else ""
        point = [at, lat, lon, altitude, heading, ground, _callsign(callsign)]
        if not _hex(code) or not _valid_point(point, now - 300, now + 60):
            continue
        point[:5] = [
            int(at), round(lat, 4), round(lon, 4),
            round(altitude) if altitude is not None else (0 if ground else None),
            round(heading) if heading is not None else None,
        ]
        latest = additions[code[-1]].get(code)
        if latest is None or latest[0] < point[0]:
            additions[code[-1]][code] = point

    total_points = total_bytes = 0
    for shard in SHARDS:
        filename = f"history-{shard}.json"
        source = previous / filename
        saved = json.loads(source.read_text()) if source.exists() else {}
        tracks = {}
        for code, points in saved.items():
            kept = [p for p in points if _valid_point(p, now - RETAIN_SECONDS, now + 60)]
            if kept:
                tracks[code] = kept
        for code, fix in additions[shard].items():
            points = tracks.setdefault(code, [])
            if not points or (
                fix[0] > points[-1][0]
                and (fix[0] - points[-1][0] >= SAMPLE_SECONDS or fix[5:] != points[-1][5:])
            ):
                points.append(fix)
        # Keep the freshest aircraft if a shard hits its byte limit.
        entries, size = [], 2
        for code, points in sorted(tracks.items(), key=lambda item: (-item[1][-1][0], item[0])):
            entry = json.dumps(code) + ":" + json.dumps(points, separators=(",", ":"), ensure_ascii=True)
            extra = len(entry) + bool(entries)
            if size + extra > MAX_SHARD_BYTES:
                break
            entries.append(entry)
            size += extra
            total_points += len(points)
        if entries:
            (output / filename).write_text("{" + ",".join(entries) + "}", encoding="ascii")
            total_bytes += size
    return total_points, total_bytes


def _current_trace(code, callsign, points, now):
    if not isinstance(points, list):
        return {}
    points = sorted(
        (p for p in points if _valid_point(p, now - TRACE_SECONDS, now + 60)),
        key=lambda p: p[0],
    )
    if not points or points[-1][0] < now - MAX_FIX_AGE:
        return {}
    leg_start, observed = 0, ""
    for index, point in enumerate(points):
        if point[6]:
            if observed and observed != point[6]:
                leg_start = index
            observed = point[6]
    leg = _extract_current_flight_leg(points[leg_start:])
    observed = next((point[6] for point in reversed(leg) if point[6]), "")
    if len(leg) < 2 or (callsign and _callsign(callsign) != observed):
        return {}
    path = [point[:6] for point in leg]
    return {
        "icao24": code, "callsign": observed,
        "startTime": path[0][0], "endTime": path[-1][0], "path": path,
        "source": "skytrace-history", "trace_kind": "recent",
    }


class PublishedPositionHistory:
    def __init__(self):
        self._shard_locks = {shard: Lock() for shard in SHARDS}
        self._cache = OrderedDict()
        self._cache_lock = Lock()

    def get(self, session, code, callsign):
        if not _hex(code):
            return {}
        shard = code[-1]
        with self._shard_locks[shard]:
            tracks = self._get_shard(session, shard)
        return _current_trace(code, callsign, tracks.get(code), time.time())

    def _get_shard(self, session, shard):
        with self._cache_lock:
            cached = self._cache.get(shard)
            if cached and time.monotonic() < cached[0]:
                self._cache.move_to_end(shard)
                return cached[1]
        try:
            response = session.get(f"{HISTORY_ORIGIN}/history-{shard}.json", timeout=(1, 2))
            response.raise_for_status()
            tracks = response.json()
        except (requests.RequestException, ValueError):
            tracks = None
        loaded = isinstance(tracks, dict)
        tracks = tracks if loaded else {}
        with self._cache_lock:
            self._cache[shard] = (time.monotonic() + (60 if loaded else 20), tracks)
            self._cache.move_to_end(shard)
            while len(self._cache) > 4:
                self._cache.popitem(last=False)
        return tracks


if __name__ == "__main__":
    snapshot_path, previous_path, output_path = map(Path, sys.argv[1:])
    count, size = update_history(json.loads(snapshot_path.read_text()), previous_path, output_path)
    print(f"Position history: {count} fixes, {size} bytes across up to {len(SHARDS)} files")
