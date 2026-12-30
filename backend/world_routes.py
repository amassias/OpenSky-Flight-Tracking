"""Where the world's aircraft are going, published beside each Global snapshot.

OpenSky gives positions and callsigns, never routes. The open VRS standing data
(CC0, https://github.com/vradarserver/standing-data) gives the usual route of a
callsign. The publisher joins both once for everybody, so finding "a flight from
Paris to New York" costs no paid page. See docs/adr/0025-jet-world-routes.md.

    python -m backend.world_routes snapshot.json previous_dir output_dir routes.csv
"""
import csv
import json
import math
import re
import sys
import time
from pathlib import Path

import requests

ROUTES_URL = "https://vrs-standing-data.adsb.lol/routes.csv"
FILENAME = "routes.json"
REFRESH_SECONDS = 3600
# The usual routes of an airline change with the seasons, not with the hour.
KEEP_SECONDS = 24 * 3600
# Below this the file is a truncated download: the real one has over 600,000 rows.
MIN_ROUTES = 100_000
CRUISE_METRES = 6_000
CRUISE_METRES_PER_SECOND = 225
# Headwinds, a longer track and the approach.
LATE_SECONDS = 3600
LOST_LIMIT_SECONDS = 12 * 3600
MAX_LOST = 3_000


def refresh_index(path: Path, now=None, get=requests.get):
    """Download the route file when the copy is over an hour old. False: no copy recent enough to use."""
    now = time.time() if now is None else now
    age = now - path.stat().st_mtime if path.exists() else float("inf")
    # By the clock hour, like the key of the cache it is kept in: a copy saved under this hour stays good for it.
    if age < REFRESH_SECONDS and path.stat().st_mtime // REFRESH_SECONDS == now // REFRESH_SECONDS:
        return True
    try:
        response = get(ROUTES_URL, timeout=30, headers={"User-Agent": "SkyTrace/2.0 (+https://github.com/amassias/OpenSky-Flight-Tracking)"})
        response.raise_for_status()
        if response.content.count(b"\n") < MIN_ROUTES:
            raise ValueError("the route file is truncated")
        path.write_bytes(response.content)
        return True
    except (requests.RequestException, ValueError, OSError) as error:
        print(f"Route file not refreshed: {error}", file=sys.stderr)
        return age < KEEP_SECONDS


def read_index(path: Path, wanted):
    """The ICAO airports of each wanted callsign, in order."""
    found = {}
    with path.open(encoding="utf-8-sig", newline="") as handle:
        for row in csv.DictReader(handle):
            if row["Callsign"] in wanted and re.fullmatch(r"[A-Z0-9]{3,4}(-[A-Z0-9]{3,4})+", row["AirportCodes"] or ""):
                found[row["Callsign"]] = row["AirportCodes"]
    return found


def _airborne(snapshot):
    """{icao24: [callsign, time, lat, lon, altitude, heading]} of the aircraft in the air."""
    flying = {}
    for row in snapshot.get("states") or []:
        if not isinstance(row, list) or len(row) < 11 or row[8] or not isinstance(row[0], str):
            continue
        callsign = "".join((row[1] or "").upper().split())
        if all(isinstance(value, (int, float)) for value in (row[3], row[5], row[6])):
            flying[row[0].lower()] = [callsign, int(row[3]), round(row[6], 2), round(row[5], 2), row[7], row[10]]
    return flying


def distance_metres(a, b):
    lat1, lon1, lat2, lon2 = map(math.radians, (*a, *b))
    h = math.sin((lat2 - lat1) / 2) ** 2 + math.cos(lat1) * math.cos(lat2) * math.sin((lon2 - lon1) / 2) ** 2
    return 2 * 6_371_000 * math.asin(min(1, math.sqrt(h)))


def _still_flying(entry, airports, now):
    """Whether an aircraft that is no longer heard can still be on its way to its last airport."""
    _, _, route, heard, lat, lon = entry
    end = airports.get(route.split("-")[-1])
    if not end or now - heard > LOST_LIMIT_SECONDS:
        return False
    return now < heard + distance_metres((lat, lon), end) / CRUISE_METRES_PER_SECOND + LATE_SECONDS


def build(snapshot, previous_snapshot, previous, index_path: Path, airports):
    """The document to publish. `airports` maps an ICAO code to its (latitude, longitude)."""
    now, flying = snapshot["time"], _airborne(snapshot)
    before = _airborne(previous_snapshot or {})
    present = {row[0].lower() for row in snapshot["states"] if isinstance(row, list) and row and isinstance(row[0], str)}
    index = read_index(index_path, {row[0] for row in (*flying.values(), *before.values())})
    lost = {entry[0]: entry for entry in (previous or {}).get("lost") or []}
    for code, (callsign, heard, lat, lon, altitude, _) in before.items():
        # Out of reach at cruise height: over an ocean or a region without receivers. Lower down it has landed.
        if callsign in index and isinstance(altitude, (int, float)) and altitude > CRUISE_METRES:
            lost[code] = [code, callsign, index[callsign], heard, lat, lon]
    kept = [entry for code, entry in lost.items() if code not in present and _still_flying(entry, airports, now)]
    kept.sort(key=lambda entry: -entry[3])
    return {
        "time": now,
        "airborne": len(flying),
        "routes": {row[0]: index[row[0]] for row in flying.values() if row[0] in index},
        "lost_fields": ["icao24", "callsign", "route", "last_heard", "latitude", "longitude"],
        "lost": kept[:MAX_LOST],
    }


def _read(path: Path):
    try:
        return json.loads(path.read_text())
    except (OSError, ValueError):
        return None


def main(snapshot_path, previous_dir, output_dir, index_path):
    from backend.data_loader import load_airports

    index_path = Path(index_path)
    if not refresh_index(index_path):
        print("No recent route file: publishing without routes.", file=sys.stderr)
        return 0
    airports = {}
    for icao, item in load_airports().items():
        try:
            airports[icao] = (float(item["latitude"]), float(item["longitude"]))
        except (KeyError, TypeError, ValueError):
            continue
    previous_dir = Path(previous_dir)
    document = build(_read(Path(snapshot_path)), _read(previous_dir / "snapshot.json"), _read(previous_dir / FILENAME), index_path, airports)
    Path(output_dir, FILENAME).write_text(json.dumps(document, separators=(",", ":")), encoding="utf-8")
    print(f"World routes: {len(document['routes'])} of {document['airborne']} airborne, {len(document['lost'])} out of reach")
    return 0


if __name__ == "__main__":
    sys.exit(main(*sys.argv[1:]))
