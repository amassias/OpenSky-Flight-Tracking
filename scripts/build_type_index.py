#!/usr/bin/env python3
"""Build data/type-index.json.gz, the aircraft of each ICAO type code, from data/aircraft-history/.

The live world feed carries no aircraft type, so a worldwide search by type starts from the airframes.

Usage:
    python3 scripts/build_type_index.py
"""

import gzip
import json
import re
from collections import Counter, defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SHARDS = ROOT / "data" / "aircraft-history"
OUT = ROOT / "data" / "type-index.json.gz"
TYPE_CODE = re.compile(r"^[A-Z0-9]{2,4}$")


def build() -> dict:
    """{type code: [maker, "icao24 icao24 ..."]}."""
    aircraft, makers = defaultdict(list), defaultdict(Counter)
    for path in sorted(SHARDS.glob("???.json.gz")):
        with gzip.open(path, "rt", encoding="utf-8") as handle:
            for icao24, record in json.load(handle).items():
                code = (record.get("c") or "").upper()
                if not TYPE_CODE.match(code):
                    continue
                aircraft[code].append(icao24)
                if record.get("m"):
                    makers[code][record["m"]] += 1
    return {
        code: [makers[code].most_common(1)[0][0] if makers[code] else "", " ".join(sorted(codes))]
        for code, codes in sorted(aircraft.items())
    }


def main() -> None:
    index = build()
    # A fixed timestamp keeps a rebuild of the same data byte for byte identical.
    OUT.write_bytes(gzip.compress(json.dumps(index, separators=(",", ":")).encode(), 9, mtime=0))
    print(f"{len(index)} types, {OUT.stat().st_size / 1e6:.1f} MB")


if __name__ == "__main__":
    main()
