"""ICAO type code to model name, from the bundled catalogue."""
import json
from pathlib import Path

AIRCRAFT_TYPES = json.loads((Path(__file__).resolve().parent.parent / "data" / "aircraft-types.json").read_text())
