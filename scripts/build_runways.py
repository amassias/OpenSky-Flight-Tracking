"""Split OurAirports' runways.csv (public domain) into small files the map can load on demand.

Usage: python scripts/build_runways.py path/to/runways.csv
"""

import csv
import json
import math
import re
import sys
from pathlib import Path

OUTPUT = Path(__file__).resolve().parent.parent / "public" / "data" / "runways"
IDENT = re.compile(r"^[A-Z0-9-]{3,8}$")


def cell_name(latitude, longitude):
    """Name of the 10 degree square holding this point."""
    return f"{math.floor(latitude / 10)}_{math.floor(longitude / 10)}"


def _coordinate(value, limit):
    try:
        number = float(value)
    except (TypeError, ValueError):
        return None
    return round(number, 5) if -limit <= number <= limit else None


def runway_cells(rows):
    """{cell: {airport: [[name, lon1, lat1, lon2, lat2], ...]}} for open runways with both ends."""
    cells = {}
    for row in rows:
        ident = (row.get("airport_ident") or "").strip().upper()
        ends = [_coordinate(row.get(f"{end}_{axis}_deg"), limit)
                for end in ("le", "he") for axis, limit in (("longitude", 180), ("latitude", 90))]
        if row.get("closed") == "1" or not IDENT.match(ident) or None in ends:
            continue
        name = "/".join(part for part in (row.get("le_ident"), row.get("he_ident")) if part)[:9]
        cells.setdefault(cell_name(ends[1], ends[0]), {}).setdefault(ident, []).append([name, *ends])
    return cells


def main(source):
    with open(source, newline="", encoding="utf-8") as handle:
        cells = runway_cells(csv.DictReader(handle))
    OUTPUT.mkdir(parents=True, exist_ok=True)
    for old in OUTPUT.glob("*.json"):
        old.unlink()
    for name, airports in cells.items():
        (OUTPUT / f"{name}.json").write_text(json.dumps(airports, separators=(",", ":"), sort_keys=True), encoding="utf-8")
    print(f"{sum(len(a) for a in cells.values())} airports in {len(cells)} files")


if __name__ == "__main__":
    main(sys.argv[1])
