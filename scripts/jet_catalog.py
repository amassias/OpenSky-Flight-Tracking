"""Build Jet's index of airline operators: ICAO code to country and name.

Run python3 scripts/jet_catalog.py after changing the airline catalogues.

The country comes from data/airline-operator-countries.json when the operator is listed there (new
airlines, reassigned codes and rows whose country is unusable), otherwise from "Airlines data".
An operator whose sources disagree is left out: Jet then says that it does not know.
"""
import csv
import json
import re
import unicodedata
from collections import defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / "data"
OUTPUT = ROOT / "src/features/jet/operators.json"
GENERIC = set("air airline airlines airways aviation cargo de express international linhas lineas aereas of the".split())


def _words(name):
    plain = unicodedata.normalize("NFD", name).encode("ascii", "ignore").decode().lower()
    return set(re.findall("[a-z0-9]+", plain)) - GENERIC


def operator_catalog():
    countries = json.loads((DATA / "airline-countries.json").read_text(encoding="utf-8"))
    listed = json.loads((DATA / "airline-operator-countries.json").read_text(encoding="utf-8"))
    current = {code: record.get("operator_names", {}).get(code, record["name"])
               for record in json.loads((DATA / "airline-code-corrections.json").read_text(encoding="utf-8"))
               for code in record["icao"]}
    rows = defaultdict(list)
    with (DATA / "Airlines data").open(encoding="utf-8") as source:
        for row in csv.reader(source):
            if len(row) > 7 and re.fullmatch("[A-Z]{3}", row[4]):
                rows[row[4]].append((row[1].strip(), countries.get(row[6].strip()), row[7] == "Y"))
    catalog = {}
    for code in sorted({*rows, *current, *listed}):
        if code in listed:
            country, name = listed[code]["country"], listed[code].get("name") or current.get(code)
        elif code in current:
            # The code may have changed hands since: the row must be about the same company.
            name = current[code]
            found = {row[1] for row in rows[code] if _words(row[0]) & _words(name)} - {None}
            country = found.pop() if len(found) == 1 else None
        else:
            active = [row for row in rows[code] if row[2]]
            found = {row[1] for row in active}
            country, name = (active[0][1], active[0][0]) if len(found) == 1 else (None, None)
        if country and name:
            catalog[code] = [country, name]
    return catalog


if __name__ == "__main__":
    OUTPUT.write_text(json.dumps(operator_catalog(), ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")
