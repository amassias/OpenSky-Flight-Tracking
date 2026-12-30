#!/usr/bin/env python3
"""
Data loader for airports and airlines
Loads ICAO airports and airline names from CSV files
"""
import csv
import json
import os
import re
import sys
import unicodedata
from functools import lru_cache
from typing import Dict, List, Optional, Sequence, Tuple

# Cache pour éviter de recharger les fichiers à chaque fois
_airports_cache = None
_airlines_cache = None

LIVE_AIRLINE_CALLSIGN = re.compile(r"^([A-Z]{3})[0-9]")

def load_airports() -> Dict[str, Dict[str, str]]:
    """
    Charge tous les aéroports depuis iata-icao.csv
    Retourne un dict: {ICAO: {name, city, country, iata, lat, lon}}
    """
    global _airports_cache
    if _airports_cache is not None:
        return _airports_cache
    
    airports = {}
    # Look for airports CSV in the new data/ folder (relative to this file)
    csv_path = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'data', 'iata-icao.csv')
    
    if not os.path.exists(csv_path):
        print(f"Warning: {csv_path} not found", file=sys.stderr)
        return airports
    
    try:
        with open(csv_path, 'r', encoding='utf-8') as f:
            reader = csv.DictReader(f)
            for row in reader:
                icao = row.get('icao', '').strip()
                if icao and icao != '':  # Ignorer les lignes sans ICAO
                    airport_name = row.get('airport', '').strip()
                    iata = row.get('iata', '').strip()
                    country = row.get('country_code', '').strip()
                    region = row.get('region_name', '').strip()
                    
                    # Créer un nom d'affichage : "Airport Name (IATA) - City, Country"
                    display_name = airport_name
                    if iata:
                        display_name = f"{airport_name} ({iata})"
                    if region:
                        display_name = f"{display_name} - {region}, {country}"
                    elif country:
                        display_name = f"{display_name} - {country}"
                    
                    airports[icao] = {
                        'name': airport_name,
                        'iata': iata,
                        'display_name': display_name,
                        'country': country,
                        'region': region,
                        'latitude': row.get('latitude', ''),
                        'longitude': row.get('longitude', '')
                    }
        
        metadata_path = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'data', 'airport-metadata.json')
        if os.path.exists(metadata_path):
            with open(metadata_path, encoding='utf-8') as metadata_file:
                for icao, details in json.load(metadata_file)['airports'].items():
                    if icao in airports:
                        airports[icao].update(details)
        _airports_cache = airports
        print(f"✅ Loaded {len(airports)} airports from {csv_path}", file=sys.stderr)
        
    except Exception as e:
        print(f"Error loading airports: {e}", file=sys.stderr)
    
    return airports


def load_airlines() -> Dict[str, str]:
    """
    Charge les compagnies aériennes depuis 'Airlines data'
    Retourne un dict: {ICAO_CODE: Airline_Name}
    Le fichier a ce format CSV:
    id,name,alias,iata,icao,callsign,country,active
    """
    global _airlines_cache
    if _airlines_cache is not None:
        return _airlines_cache
    
    airlines = {}
    # Look for airlines CSV in the new data/ folder (relative to this file)
    csv_path = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'data', 'Airlines data')
    
    if not os.path.exists(csv_path):
        print(f"Warning: {csv_path} not found", file=sys.stderr)
        return airlines
    
    try:
        with open(csv_path, 'r', encoding='utf-8') as f:
            reader = csv.reader(f)
            for row in reader:
                if len(row) >= 5:
                    airline_name = row[1].strip()
                    icao_code = row[4].strip()
                    
                    # Ignorer les entrées sans code ICAO valide
                    if icao_code and icao_code not in ['\\N', '', 'N/A']:
                        airlines[icao_code] = airline_name
        
        # The sourced current assignments also supply names to live/API results.
        # Retain the legacy catalogue for operators outside this snapshot.
        corrections_path = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'data', 'airline-code-corrections.json')
        if os.path.exists(corrections_path):
            with open(corrections_path, encoding='utf-8') as source:
                for record in json.load(source):
                    for operator in record['icao']:
                        airlines[operator] = record.get('operator_names', {}).get(operator, record['name'])

        _airlines_cache = airlines
        print(f"✅ Loaded {len(airlines)} airlines from {csv_path}", file=sys.stderr)
        
    except Exception as e:
        print(f"Error loading airlines: {e}", file=sys.stderr)
    
    return airlines


def live_airline(callsign: Optional[str]) -> Tuple[Optional[str], Optional[str]]:
    """Identify a catalogued operator from an airline-style callsign."""
    match = LIVE_AIRLINE_CALLSIGN.match(str(callsign or "").strip().upper())
    if not match:
        return None, None
    code = match.group(1)
    name = load_airlines().get(code)
    return (code, name) if name else (None, None)


def get_airport_name(icao: str) -> str:
    """Retourne le nom d'affichage d'un aéroport depuis son code ICAO"""
    airports = load_airports()
    return airports.get(icao, {}).get('display_name', icao)


def get_airline_name(icao_code: str) -> str:
    """Retourne le nom de la compagnie depuis son code ICAO (3 lettres du callsign)"""
    airlines = load_airlines()
    return airlines.get(icao_code, icao_code)


# French names of cities the catalogue only knows in English.
CITY_ALIASES = {
    "londres": "london", "geneve": "geneva", "bruxelles": "brussels", "barcelone": "barcelona", "lisbonne": "lisbon",
    "francfort": "frankfurt", "venise": "venice", "athenes": "athens",
    "vienne": "vienna", "varsovie": "warsaw", "copenhague": "copenhagen", "moscou": "moscow", "le caire": "cairo",
    "singapour": "singapore", "pekin": "beijing", "bale": "basel", "edimbourg": "edinburgh",
    "alger": "algiers", "la havane": "havana",
    "mexico": "mexico city", "nouvelle orleans": "new orleans", "philadelphie": "philadelphia", "le cap": "cape town",
    "marrakech": "marrakesh", "tanger": "tangier", "louxor": "luxor", "beyrouth": "beirut", "damas": "damascus",
    "bagdad": "baghdad", "teheran": "tehran", "abou dabi": "abu dhabi", "riyad": "riyadh", "djeddah": "jeddah",
    "mascate": "muscat", "manille": "manila", "bombay": "mumbai", "calcutta": "kolkata", "katmandou": "kathmandu",
    "addis abeba": "addis ababa", "johannesbourg": "johannesburg", "la nouvelle orleans": "new orleans",
    "genes": "genoa", "bologne": "bologna", "palerme": "palermo", "catane": "catania", "salonique": "thessaloniki",
    "cracovie": "krakow", "salzbourg": "salzburg", "bucarest": "bucharest", "anvers": "antwerp", "berne": "bern",
    "hambourg": "hamburg", "hanovre": "hannover", "saint petersbourg": "st petersburg", "kiev": "kyiv",
    "saragosse": "zaragoza", "grenade": "granada", "saint jacques de compostelle": "santiago de compostela",
    "corfou": "corfu", "santorin": "santorini", "madere": "funchal", "majorque": "palma de mallorca",
    "minorque": "menorca", "grande canarie": "gran canaria",
}
# The airport people mean when a city has several large ones and none is in the popular list.
MAIN_AIRPORTS = ("LIMC", "KORD", "KIAH", "UUEE", "RJBB", "ZSPD", "SBGR", "SAEZ", "VTBS", "CYYZ", "KDFW", "KSFO", "LTFM", "FAOR", "EBBR", "LEBL")
AIRPORT_SIZES = ("large_airport", "medium_airport", "small_airport")
_search_index = None


def _fold(text) -> str:
    """Lower case, no accents, single spaces between words."""
    plain = "".join(c for c in unicodedata.normalize("NFD", text or "") if not unicodedata.combining(c))
    return " ".join(re.sub(r"[^a-z0-9]+", " ", plain.lower()).split())


def _airport_search_index():
    global _search_index
    if _search_index is None:
        _search_index = [
            (icao, _fold(icao), _fold(data["iata"]), _fold(data.get("city")), _fold(data["name"]),
             _fold(f"{data['display_name']} {data['country']} {data['region']} {data.get('city') or ''}"), data)
            for icao, data in load_airports().items()
        ]
    return _search_index


# Words around a place name: they say nothing about which airport is meant.
_FILLERS = set("airport airports aeroport aeroports aeroporto flughafen international intl city ville the of to a de du des d la le les l".split())


# A typo rarely falls on the first letter, unless it sounds the same.
_SAME_SOUND = ({"c", "k"}, {"i", "y"}, {"c", "s"}, {"g", "j"}, {"v", "w"}, {"f", "p"})


def _typos(asked: str, name: str) -> Optional[int]:
    """Edits between a mistyped word and a name (swapped letters count once), or None when they are too far apart."""
    allowed = 0 if len(asked) < 4 else 1 if len(asked) < 9 else 2
    if asked == name:
        return 0
    if not allowed or (asked[0] != name[0] and {asked[0], name[0]} not in _SAME_SOUND) or abs(len(asked) - len(name)) > allowed:
        return None
    before, row = [], list(range(len(name) + 1))
    for i, letter in enumerate(asked, 1):
        older, before, row = before, row, [i]
        for j, other in enumerate(name, 1):
            cost = min(before[j] + 1, row[j - 1] + 1, before[j - 1] + (letter != other))
            if i > 1 and j > 1 and letter == name[j - 2] and asked[i - 2] == other:
                cost = min(cost, older[j - 2] + 1)
            row.append(cost)
        if min(row) > allowed:
            return None
    return row[-1] if row[-1] <= allowed else None


@lru_cache(maxsize=None)
def _sound(word: str) -> str:
    """How a name is heard, roughly: "bordo" and "bordeaux", "nise" and "nice" are the same."""
    for pattern, letters in ((r"eaux?|aux?", "o"), (r"ph", "f"), (r"y", "i"), (r"c(?=[eis])", "s"), (r"qu|ck|c", "k"), (r"z", "s"), (r"(?<=.)h", ""), (r"(.)\1+", r"\1"), (r"(?<=...)[xstde]$", "")):
        word = re.sub(pattern, letters, word)
    return word


def _distance(asked: str, name: str) -> Optional[int]:
    """0 for the same word, 1 when it only sounds the same, 2 for each typo."""
    edits = _typos(asked, name)
    if edits == 0:
        return 0
    if len(asked) >= 4 and len(name) >= 4 and _sound(asked) == _sound(name):
        return 1
    return None if edits is None else 2 * edits


@lru_cache(maxsize=512)
def _similar_airports(wanted: str, popular: Tuple[str, ...]) -> Tuple[Tuple[str, str], ...]:
    """Airports with scheduled flights whose name is `wanted` with a few typos: "close" when one stands out, else "similar"."""
    words = [word for word in wanted.split() if word not in _FILLERS]
    if not any(len(word) >= 4 for word in words):
        return ()
    asked = " ".join(words)
    # A mistyped French name leads to the English one the catalogue has.
    aliases = [(edits, alias) for alias in CITY_ALIASES if (edits := _distance(asked, alias)) is not None]
    if aliases:
        words = [word for word in CITY_ALIASES[min(aliases)[1]].split() if word not in _FILLERS]
    joined, preferred, found = "".join(words if aliases else wanted.split()), [*popular, *MAIN_AIRPORTS], []
    seen: Dict[Tuple[str, str], Optional[int]] = {}

    def typos(word, name):
        if (word, name) not in seen:
            seen[word, name] = _distance(word, name)
        return seen[word, name]

    for icao, _, _, city, name, _, data in _airport_search_index():
        if not data.get("scheduled_service"):
            continue
        names = f"{city} {name}".split()
        edits = [min((d for other in names if (d := typos(word, other)) is not None), default=None) for word in words]
        if None in edits:
            # "charledegaule", "newyork": the words were run together.
            pairs = [d for i in range(len(names)) for n in (1, 2, 3) if (d := typos(joined, "".join(names[i:i + n]))) is not None] if len(joined) >= 7 else []
            if not pairs:
                continue
            edits = [min(pairs)]
        # "meteo" is not Detroit Metro: a short word counts when the name starts with it, or for an airport everybody knows.
        leads = any(typos(words[0], part.split()[0]) is not None for part in (city, name) if part)
        if len(joined) < 7 and not leads and icao not in preferred:
            continue
        size = data.get("airport_type")
        found.append(((sum(edits), AIRPORT_SIZES.index(size) if size in AIRPORT_SIZES else len(AIRPORT_SIZES)),
                      preferred.index(icao) if icao in preferred else len(preferred), not leads, icao))
    if not found:
        return ()
    found.sort()
    best = [row for row in found if row[0] == found[0][0]]
    # A city's main airport stands for it, as in an exact search; two different cities do not.
    sure = len(best) == 1 or best[0][1] < best[1][1]
    # So few letters fit too many names: only an airport everybody knows is certain.
    if len(joined) < 6 and best[0][1] == len(preferred) and best[0][0][0] > 1:
        sure = False
    return tuple((icao, "close" if sure and n == 0 else "similar") for n, (_, _, _, icao) in enumerate(found))


def search_airports(query: str, limit: int = 50, popular: Sequence[str] = ()) -> List[Tuple[str, str]]:
    """(ICAO, match) of the airports matching a code, name, city, region or country, best first.

    `match` is "code", "name" or "partial"; when nothing has that name, mistyped names follow as "close" or "similar".
    """
    wanted = _fold(query)
    wanted = CITY_ALIASES.get(wanted, wanted)
    if not wanted:
        return []
    words = wanted.split()
    preferred = [*popular, *MAIN_AIRPORTS]
    found = []
    for icao, icao_key, iata_key, city, name, everything, data in _airport_search_index():
        named = f" {city} {name} "
        if wanted in (icao_key, iata_key):
            tier = 0
        elif f"{city} ".startswith(wanted + " ") or f"{name} ".startswith(wanted + " "):
            tier = 1
        elif all(f" {word} " in named for word in words):
            tier = 2
        elif f" {wanted}" in named:
            tier = 3
        elif wanted in everything or wanted in icao_key or wanted in iata_key:
            tier = 4
        else:
            continue
        size = data.get("airport_type")
        found.append((
            tier,
            AIRPORT_SIZES.index(size) if size in AIRPORT_SIZES else len(AIRPORT_SIZES),
            preferred.index(icao) if icao in preferred else len(preferred),
            not data.get("scheduled_service"),
            not data["iata"],
            len(found),
            (icao, "code" if tier == 0 else "name" if tier <= 2 else "partial"),
        ))
    found.sort()
    hits = [row[-1] for row in found]
    if not found or found[0][0] > 2:
        # Letters found inside other words are worth less than the name with a typo.
        known = _similar_airports(wanted, tuple(popular))
        rest = [hit for hit in hits if hit[0] not in dict(known)]
        # While a name is being typed, those that begin with it come before a doubtful correction.
        hits = [*rest, *known] if rest and found[0][0] == 3 and known[:1] and known[0][1] != "close" else [*known, *rest]
    return hits[:limit]


if __name__ == "__main__":
    # Test du module
    print("\n=== Test du chargement des données ===\n")
    
    airports = load_airports()
    print(f"Nombre d'aéroports chargés: {len(airports)}")
    
    airlines = load_airlines()
    print(f"Nombre de compagnies chargées: {len(airlines)}")
    
    print("\n=== Exemples d'aéroports ===")
    test_icao = ['LFPG', 'EGLL', 'KJFK', 'OMDB', 'RJTT']
    for icao in test_icao:
        if icao in airports:
            print(f"{icao}: {airports[icao]['display_name']}")
    
    print("\n=== Exemples de compagnies ===")
    test_airlines = ['AFR', 'BAW', 'UAL', 'DLH', 'UAE']
    for code in test_airlines:
        print(f"{code}: {get_airline_name(code)}")
    
    print("\n=== Recherche d'aéroports (Paris) ===")
    results = search_airports('Paris', limit=10)
    for icao, name in results:
        print(f"{icao}: {name}")
