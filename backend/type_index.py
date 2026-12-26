"""Which airframes are of a type: reads data/type-index.json.gz (scripts/build_type_index.py)."""

import gzip
import json
import os
import re
from functools import lru_cache
from typing import Dict

PATH = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "data", "type-index.json.gz")
TERM = re.compile(r"^[A-Z0-9-]{2,12}$")
MAX_TERMS = 12


@lru_cache(maxsize=1)
def _index() -> Dict[str, list]:
    with gzip.open(PATH, "rt", encoding="utf-8") as handle:
        return json.load(handle)


def aircraft_of(types: str) -> Dict[str, str]:
    """{icao24: type code} for comma-separated type codes, their common start ("A35") or a maker ("AIRBUS")."""
    terms = [term.strip().upper() for term in str(types or "").split(",") if term.strip()]
    if not terms or len(terms) > MAX_TERMS or not all(TERM.match(term) for term in terms):
        raise ValueError("Enter aircraft type codes, separated by commas.")
    found = {}
    for code, (maker, codes) in _index().items():
        # Type codes have four characters at most: anything longer names a maker.
        if any(code.startswith(term) if len(term) <= 4 else term in maker.upper() for term in terms):
            found.update(dict.fromkeys(codes.split(), code))
    return found
