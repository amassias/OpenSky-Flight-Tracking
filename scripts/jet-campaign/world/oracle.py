"""Random questions about the whole sky, with the right answer worked out here, without any of Jet's code.

usage: python3 scripts/jet-campaign/world/oracle.py FROZEN_DIR BORDERS.geojson OUT.jsonl [--seed N] [--extra CASES.json]

FROZEN_DIR holds snapshot.json, routes.json, airports.json and types.json as the API served them.
"""
import argparse, json, math, random, re
from collections import Counter

METRO = {"New York": "KJFK KEWR KLGA", "London": "EGLL EGKK EGSS EGGW EGLC EGMC", "Paris": "LFPG LFPO LFOB LFPB", "Tokyo": "RJTT RJAA",
         "Milan": "LIMC LIML LIME", "Rome": "LIRF LIRA", "Istanbul": "LTFM LTFJ", "Chicago": "KORD KMDW", "Washington": "KIAD KDCA KBWI",
         "Los Angeles": "KLAX KBUR KLGB", "San Francisco": "KSFO KOAK", "Miami": "KMIA KFLL", "Dallas": "KDFW KDAL", "Houston": "KIAH KHOU",
         "Sao Paulo": "SBGR SBSP SBKP", "Seoul": "RKSI RKSS", "Osaka": "RJBB RJOO RJBE", "Shanghai": "ZSPD ZSSS", "Beijing": "ZBAA ZBAD",
         "Bangkok": "VTBS VTBD", "Dubai": "OMDB OMDW", "Moscow": "UUEE UUDD UUWW UUBW", "Toronto": "CYYZ CYTZ", "Kuala Lumpur": "WMKK WMSA",
         "Jakarta": "WIII WIHH", "Brussels": "EBBR EBCI", "Stockholm": "ESSA ESSB ESKN", "Oslo": "ENGM ENTO", "Buenos Aires": "SAEZ SABE",
         "Madrid": "LEMD", "Lisbon": "LPPT", "Nice": "LFMN", "Marrakech": "GMMX", "Casablanca": "GMMN", "Doha": "OTHH OTBD", "Singapore": "WSSS",
         "Hong Kong": "VHHH", "Sydney": "YSSY", "Amsterdam": "EHAM", "Frankfurt": "EDDF", "Barcelona": "LEBL", "Geneva": "LSGG", "Athens": "LGAV",
         "Cairo": "HECA", "Montreal": "CYUL", "Boston": "KBOS", "Atlanta": "KATL", "Denver": "KDEN", "Las Vegas": "KLAS", "Seattle": "KSEA KBFI KPAE",
         "Delhi": "VIDP", "Mumbai": "VABB", "Dublin": "EIDW", "Vienna": "LOWW", "Zurich": "LSZH", "Munich": "EDDM", "Algiers": "DAAG", "Tunis": "DTTA",
         "Toulouse": "LFBO", "Lyon": "LFLL", "Bordeaux": "LFBD", "Marseille": "LFML", "Copenhagen": "EKCH", "Berlin": "EDDB", "Bogota": "SKBO",
         "Mexico City": "MMMX MMSM", "Cancun": "MMUN", "Melbourne": "YMML YMAV", "Auckland": "NZAA", "Johannesburg": "FAOR FALA", "Lagos": "DNMM",
         "Honolulu": "PHNL", "Warsaw": "EPWA EPMO", "Prague": "LKPR", "Budapest": "LHBP", "Manchester": "EGCC", "Edinburgh": "EGPH", "Venice": "LIPZ LIPH",
         "Naples": "LIRN", "Palma": "LEPA", "Ibiza": "LEIB", "Malaga": "LEMG", "Porto": "LPPR", "Reykjavik": "BIKF BIRK", "Taipei": "RCTP RCSS", "Manila": "RPLL", "Bali": "WADD"}
METRO |= {"Orlando": "KMCO", "Tel Aviv": "LLBG", "Lima": "SPJC SPIM", "Santiago": "SCEL", "Nairobi": "HKJK", "Addis Ababa": "HAAB", "Vancouver": "CYVR", "Perth": "YPPH", "Hanoi": "VVNB", "Helsinki": "EFHK",
          "Cape Town": "FACT", "Dakar": "GOBD", "Rio de Janeiro": "SBGL SBRJ", "Phuket": "VTSP", "Riyadh": "OERK", "Jeddah": "OEJN", "Colombo": "VCBI", "Bangalore": "VOBL", "Brisbane": "YBBN", "Phoenix": "KPHX", "Abu Dhabi": "OMAA OMAD",
          "Ho Chi Minh City": "VVTS", "Nantes": "LFRS", "Lille": "LFQQ", "Strasbourg": "LFST", "Ajaccio": "LFKJ", "Bastia": "LFKB", "Hamburg": "EDDH", "Dusseldorf": "EDDL", "Seville": "LEZL", "Valencia": "LEVC", "Tenerife": "GCTS GCXO", "Beirut": "OLBA", "Abidjan": "DIAP"}
# Not drawn at random: named by the questions written elsewhere.
EXTRA = {"Accra": "DGAA", "Kathmandu": "VNKT", "Havana": "MUHA", "Tallinn": "EETN", "Papeete": "NTAA", "Tahiti": "NTAA", "Bamako": "GABS", "Conakry": "GUCY", "Faro": "LPFR", "Quebec City": "CYQB", "Réunion": "FMEE FMEP"}
COUNTRY = {"Spain": "ES", "Japan": "JP", "Italy": "IT", "Germany": "DE", "France": "FR", "Greece": "GR", "Portugal": "PT", "Morocco": "MA", "Turkey": "TR", "Egypt": "EG", "India": "IN", "China": "CN", "Brazil": "BR",
           "Australia": "AU", "Canada": "CA", "Mexico": "MX", "Norway": "NO", "Sweden": "SE", "Algeria": "DZ", "Tunisia": "TN", "Thailand": "TH", "Vietnam": "VN", "United States": "US", "USA": "US", "America": "US", "United Kingdom": "GB", "UK": "GB", "England": "GB",
           "Switzerland": "CH", "Poland": "PL", "Ireland": "IE", "Iceland": "IS", "Croatia": "HR", "Netherlands": "NL", "Belgium": "BE", "Austria": "AT", "Saudi Arabia": "SA", "Indonesia": "ID", "South Korea": "KR", "New Zealand": "NZ", "South Africa": "ZA", "Argentina": "AR",
           "Colombia": "CO", "Peru": "PE", "Chile": "CL", "Kenya": "KE", "Philippines": "PH", "Malaysia": "MY", "Pakistan": "PK", "Iran": "IR", "Denmark": "DK", "Finland": "FI", "Romania": "RO", "Senegal": "SN", "Madagascar": "MG", "Greenland": "GL", "Mongolia": "MN", "Kazakhstan": "KZ", "Ukraine": "UA", "Russia": "RU", "United Arab Emirates": "AE", "Qatar": "QA"}
FRENCH = {"London": "Londres", "Rome": "Rome", "Lisbon": "Lisbonne", "Geneva": "Genève", "Athens": "Athènes", "Cairo": "Le Caire", "Vienna": "Vienne", "Algiers": "Alger", "Brussels": "Bruxelles", "Moscow": "Moscou", "Beijing": "Pékin", "Dubai": "Dubaï",
          "Montreal": "Montréal", "Barcelona": "Barcelone", "Copenhagen": "Copenhague", "Seoul": "Séoul", "Singapore": "Singapour", "Warsaw": "Varsovie", "Venice": "Venise", "Spain": "l'Espagne", "Japan": "le Japon", "Italy": "l'Italie", "Germany": "l'Allemagne", "France": "la France",
          "Greece": "la Grèce", "Portugal": "le Portugal", "Morocco": "le Maroc", "Turkey": "la Turquie", "Egypt": "l'Égypte", "India": "l'Inde", "China": "la Chine", "Brazil": "le Brésil", "Australia": "l'Australie", "Canada": "le Canada", "Mexico": "le Mexique", "Algeria": "l'Algérie",
          "United States": "les États-Unis", "Thailand": "la Thaïlande", "Europe": "l'Europe", "Africa": "l'Afrique", "Asia": "l'Asie", "South America": "l'Amérique du Sud", "Atlantic Ocean": "l'Atlantique", "Mediterranean Sea": "la Méditerranée", "Norway": "la Norvège", "Sweden": "la Suède", "Ireland": "l'Irlande", "Iceland": "l'Islande"}
AIRLINES = {"AFR": "Air France", "BAW": "British Airways", "DLH": "Lufthansa", "UAE": "Emirates", "QTR": "Qatar Airways", "THY": "Turkish Airlines", "RYR": "Ryanair", "KLM": "KLM", "DAL": "Delta", "UAL": "United", "AAL": "American Airlines", "SIA": "Singapore Airlines",
            "QFA": "Qantas", "IBE": "Iberia", "SWR": "Swiss", "TAP": "TAP", "ETD": "Etihad", "ETH": "Ethiopian", "RAM": "Royal Air Maroc", "ANA": "ANA", "JAL": "Japan Airlines", "KAL": "Korean Air", "CPA": "Cathay Pacific", "ACA": "Air Canada", "VLG": "Vueling", "IGO": "IndiGo", "AIC": "Air India", "JBU": "JetBlue", "FDX": "FedEx"}
TYPES = {"A380": "A388", "A320": "A320 A20N", "A350": "A359 A35K", "B747": "B744 B748", "B777": "B772 B773 B77L B77W", "B787": "B788 B789 B78X", "B737": "B737 B738 B739 B38M B39M"}
CARGO = "FDX UPS GTI CLX BCS CKS ABX NCA CKK GEC BOX DHK DHX DAE MPH ATN SQC ABW CAO CSS CYZ TAY ABR CJT PAC MNB KYE WGN AJT MSX ICV LCO".split()
SEAS = {"Atlantic Ocean": [(0, 68, -60, -6), (9, 47, -82, -60), (18, 31, -98, -82), (-60, 0, -50, 10)], "Mediterranean Sea": [(31, 44, -5, 36)]}

ap = argparse.ArgumentParser()
for name in ("frozen", "borders", "out"): ap.add_argument(name)
ap.add_argument("--seed", type=int, default=30); ap.add_argument("--count", type=int, default=200); ap.add_argument("--extra")
args = ap.parse_args()
read = lambda name: json.load(open(f"{args.frozen}/{name}.json"))
snap, routes, types = read("snapshot"), read("routes")["routes"], read("types")
airports = {a["icao"]: a for a in read("airports")}
iata = {a["iata"]: a["icao"] for a in airports.values() if a.get("iata")}
aircraft = [dict(zip(snap["fields"], row)) for row in snap["aircraft"]]
# The feed keeps some positions for hours: past a quarter of an hour they no longer say where an aircraft is.
aircraft = [a for a in aircraft if not a["on_ground"] and a["latitude"] is not None and (a["fix_age"] or 0) <= 900]

land = {}
continent = {}
for f in json.load(open(args.borders))["features"]:
    p, g = f["properties"], f["geometry"]
    code = p["ISO_A2_EH"] if p["ISO_A2_EH"] != "-99" else p["ISO_A2"]
    continent[code] = p["CONTINENT"]
    land.setdefault(code, []).extend(g["coordinates"] if g["type"] == "MultiPolygon" else [g["coordinates"]])

def crosses(ring, lat, lon):
    inside = False
    for (x1, y1, *_), (x2, y2, *_) in zip(ring, ring[1:] + ring[:1]):
        if (y1 > lat) != (y2 > lat) and lon < (x2 - x1) * (lat - y1) / (y2 - y1) + x1: inside = not inside
    return inside

boxes = {id(poly): (min(y for _, y, *_ in poly[0]), max(y for _, y, *_ in poly[0]), min(x for x, *_ in poly[0]), max(x for x, *_ in poly[0])) for polys in land.values() for poly in polys}

def within(poly, lat, lon):
    south, north, west, east = boxes[id(poly)]
    return south <= lat <= north and west <= lon <= east

def above(code, lat, lon): return any(within(poly, lat, lon) and crosses(poly[0], lat, lon) and not any(crosses(h, lat, lon) for h in poly[1:]) for poly in land.get(code, []))

def where(a):
    if "land" not in a: a["land"] = next((c for c in land if above(c, a["latitude"], a["longitude"])), None)
    return a["land"]

CONTINENTS = {"Europe", "Africa", "Asia", "North America", "South America", "Oceania"}

def place(name):
    # Turkey and Russia are in two continents: Jet leaves them out of Asia, and says so in regions.ts.
    if name == "Asia": return lambda icao: continent.get(airports.get(icao, {}).get("country")) == "Asia" and airports[icao]["country"] not in ("TR", "RU")
    if name in CONTINENTS: return lambda icao: continent.get(airports.get(icao, {}).get("country")) == name
    if name in COUNTRY: return lambda icao: airports.get(icao, {}).get("country") == COUNTRY[name]
    codes = {iata[name]} if name in iata and len(name) == 3 else set((METRO.get(name) or EXTRA[name]).split())
    return lambda icao: icao in codes

def dist(a, b):
    p, q = math.radians(a[0]), math.radians(b[0])
    h = math.sin((q - p) / 2) ** 2 + math.cos(p) * math.cos(q) * math.sin(math.radians(b[1] - a[1]) / 2) ** 2
    return 2 * 6371 * math.asin(math.sqrt(h))

def course(a, b):
    p, q, d = math.radians(a[0]), math.radians(b[0]), math.radians(b[1] - a[1])
    return math.degrees(math.atan2(math.sin(d) * math.cos(q), math.cos(p) * math.sin(q) - math.sin(p) * math.cos(q) * math.cos(d))) % 360

def leg(a):
    """The leg flown, as stated in ADR 0025: within max(300 km, 30 %) of the direct line, and not flying away from it."""
    if "leg" in a: return a["leg"]
    a["leg"] = None
    stops = routes.get((a["callsign"] or "").strip(), "").split("-")
    at, best = (a["latitude"], a["longitude"]), None
    for i in range(len(stops) - 1):
        p, q = airports.get(stops[i]), airports.get(stops[i + 1])
        if not p or not q or p["latitude"] is None or q["latitude"] is None:
            if len(stops) == 2: a["leg"] = (stops, 0)
            continue
        p, q = (p["latitude"], p["longitude"]), (q["latitude"], q["longitude"])
        direct, done, left = dist(p, q), dist(p, at), dist(at, q)
        extra = done + left - direct
        off = 0 if a["true_track"] is None else abs((a["true_track"] - course(at, q) + 180) % 360 - 180)
        if extra > max(300, direct * .3) or (off > 110 and done > 150 and left > 150): continue
        score = extra / (direct + 100) + off / 180
        if best is None or score < best[0]: best = (score, i)
    if best: a["leg"] = (stops, best[1])
    return a["leg"]

def flies(a, start, end):
    if not leg(a): return False
    stops, i = leg(a)
    if start and end: return any(start(s) for s in stops[:i + 1]) and any(end(s) for s in stops[i + 1:])
    return start(stops[i]) if start else end(stops[i + 1]) if end else True

def answer(want):
    out = []
    start, end = (place(want[k]) if want.get(k) else None for k in ("from", "to"))
    if want.get("over") and want["over"] not in SEAS and want["over"] not in COUNTRY and want["over"] not in CONTINENTS: raise KeyError(want["over"])
    named = {code for code, name in snap["airline_names"].items() if want.get("airline") in AIRLINES and AIRLINES[want["airline"]].lower() in name.lower()}
    wider = 0
    for a in aircraft:
        sign = (a["callsign"] or "").strip()
        family = want.get("airline") and sign[:3] in named
        if want.get("airline") and not family and not re.match(want["airline"] + r"\d", sign): continue
        if want.get("cargo") and sign[:3] not in CARGO and not re.search("cargo|freight", snap["airline_names"].get(sign[:3], ""), re.I): continue
        if want.get("type") and types.get(a["icao24"]) not in TYPES[want["type"]].split(): continue
        if (start or end) and not (flies(a, start, end) or (want.get("either") and flies(a, end, start))): continue
        over = want.get("over")
        if over in SEAS and not (any(s <= a["latitude"] <= n and w <= a["longitude"] <= e for s, n, w, e in SEAS[over]) and where(a) is None): continue
        if over in COUNTRY and where(a) != COUNTRY[over]: continue
        if over in CONTINENTS and continent.get(where(a)) != over: continue
        # "Air Canada" may include Air Canada Jazz: both counts are right.
        if family and sign[:3] != want["airline"]: wider += 1
        else: out.append(a)
    if want.get("top"):
        if want["top"] == "airlines":
            tally = Counter((a["callsign"] or "").strip()[:3] for a in out if re.match(r"[A-Z]{3}\d", a["callsign"] or ""))
            return {"first": snap["airline_names"].get(tally.most_common(1)[0][0], "?") if tally else None}
        tally = Counter()
        for a in out:
            if leg(a):
                stops, i = leg(a)
                tally.update(([stops[i]] if want["top"] != "destinations" else []) + ([stops[i + 1]] if want["top"] != "origins" else []))
        return {"first": airports.get(tally.most_common(1)[0][0], {}).get("iata") if tally else None}
    sort = want.get("sort")
    if sort in ("longest", "shortest"):
        legs = [(dist(*((airports[s]["latitude"], airports[s]["longitude"]) for s in (leg(a)[0][leg(a)[1]], leg(a)[0][leg(a)[1] + 1]))), a["callsign"].strip()) for a in out if leg(a) and all(s in airports for s in leg(a)[0])]
        return {"anyOf": [sign for _, sign in sorted(legs, reverse=sort == "longest")[:4]]}
    if sort in ("highest", "fastest"):
        key = "baro_altitude" if sort == "highest" else "velocity"
        return {"anyOf": [a["callsign"].strip() for a in sorted(out, key=lambda a: -(a[key] or 0))[:12]]}
    if sort == "largest": return {"anyOf": [a["callsign"].strip() for a in out if types.get(a["icao24"]) in ("A388", "A225", "A124", "B748")]}
    return {"count": len(out), **({"upTo": len(out) + wider} if wider else {})}

rnd = random.Random(args.seed)
AIRPORTS = ["JFK", "CDG", "LHR", "DXB", "SIN", "FRA", "AMS", "HND", "LAX", "ORD", "MAD", "FCO", "GVA", "NCE", "ORY", "BCN", "LIS", "IST", "ATL", "YUL"]
CITIES = [c for c in METRO if c not in ("Palma", "Bali", "Porto", "Santiago", "Valencia", "Perth", "Nice")]
FR = lambda c: re.sub(r"^(?:l'|la |le |les )", "", FRENCH.get(c, c))
def to_fr(c): 
    f = FRENCH.get(c, c)
    if c in COUNTRY or c in CONTINENTS: return "aux " + f[4:] if f.startswith("les ") else "au " + f[3:] if f.startswith("le ") else "en " + FR(c)
    return "à " + f
def of_fr(c):
    f = FRENCH.get(c, c)
    return "des " + f[4:] if f.startswith("les ") else "du " + f[3:] if f.startswith("le ") and c in COUNTRY else ("d'" if f[0] in "AEIOÉ" else "de ") + f

def typo(text):
    words = text.split(" ")
    at = [i for i, w in enumerate(words) if len(w) > 5 and w.isalpha()]
    if at:
        i = rnd.choice(at); w = words[i]; k = rnd.randrange(1, len(w) - 2)
        words[i] = rnd.choice([w[:k] + w[k + 1:], w[:k] + w[k + 1] + w[k] + w[k + 2:], w[:k] + w[k] + w[k:]])
    return " ".join(words)

# Pairs of the list that have a flight in the air: at random, most would have none.
CITY_OF = {icao: c for c in CITIES for icao in METRO[c].split()}
BUSY = sorted({(CITY_OF[a["leg"][0][0]], CITY_OF[a["leg"][0][-1]]) for a in aircraft if leg(a) and a["leg"][0][0] in CITY_OF and a["leg"][0][-1] in CITY_OF and CITY_OF[a["leg"][0][0]] != CITY_OF[a["leg"][0][-1]]})

PAIR_EN = ["find a flight {a} to {b}", "flights from {a} to {b}", "is anyone flying from {a} to {b} right now", "{a} to {b}", "any planes going from {a} to {b}?", "how many flights {a} {b} in the air", "show me a {a} - {b} flight", "planes heading to {b} from {a}"]
PAIR_FR = ["trouve un vol {A} {B}", "vols de {A} à {B}", "y a un avion qui va de {A} à {B} là ?", "{A} vers {B}", "combien d'avions entre {A} et {B}", "un vol {A} - {B} en ce moment", "je cherche un vol au départ {ofA} pour {B}", "avions partis {ofA} vers {B}"]
cases = []
def add(q, want, **more):
    if rnd.random() < .3 and not more.get("then"): q = typo(q)
    if rnd.random() < .3: q = q.lower()
    cases.append({"q": q, "want": want, **more})

for n in range(args.count):
    fr = n % 2 == 1; roll = n % 20
    if roll < 7:
        a, b = rnd.sample(AIRPORTS if roll == 0 else CITIES, 2)
        if roll in (2, 3, 4): a, b = rnd.choice(BUSY)
        frame = rnd.choice(PAIR_FR if fr else PAIR_EN)
        want = {"from": a, "to": b, **({"either": True} if "entre" in frame else {})}
        q = frame.format(a=a, b=b, A=FRENCH.get(a, a), B=FRENCH.get(b, b), ofA=of_fr(a))
        if roll == 6:
            c = rnd.choice([x for x in CITIES if x not in (a, b)])
            then, wanted = rnd.choice([("et dans l'autre sens ?" if fr else "and the other way around?", {"from": b, "to": a}), (f"et depuis {FRENCH.get(c, c)} ?" if fr else f"what about from {c}?", {"from": c, "to": b})])
            want.pop("either", None)
            add((PAIR_FR[1] if fr else PAIR_EN[1]).format(a=a, b=b, A=FRENCH.get(a, a), B=FRENCH.get(b, b)), want, then=then, thenWant=wanted)
        elif roll == 5: add(q, want, outage=True)
        else: add(q, want)
    elif roll < 10:
        b = rnd.choice(CITIES + list(FRENCH)[19:32] + ["Europe", "Africa"])
        if b not in METRO and b not in COUNTRY and b not in CONTINENTS: b = "Spain"
        if roll == 9: add(rnd.choice([f"avions qui partent {of_fr(b)}", f"vols au départ {of_fr(b)}"]) if fr else rnd.choice([f"flights leaving {b}", f"planes that took off from {b}"]), {"from": b})
        else: add(rnd.choice([f"quels avions vont {to_fr(b)}", f"vols vers {FRENCH.get(b, b)}"]) if fr else rnd.choice([f"which planes are flying to {b}", f"flights to {b}", f"who's going to {b} right now"]), {"to": b})
    elif roll < 13:
        o = rnd.choice(["Spain", "Japan", "Italy", "Germany", "Greece", "Morocco", "Turkey", "India", "Brazil", "Australia", "Canada", "Europe", "Africa", "South America", "Atlantic Ocean", "Mediterranean Sea"])
        f = FRENCH[o]; de = "du " + f[3:] if f.startswith("le ") else "de " + f
        add(rnd.choice([f"avions au-dessus {de}", f"combien d'avions survolent {f}", f"qu'est-ce qui vole au dessus {de} ?"]) if fr else rnd.choice([f"planes over {o.replace(' Ocean', '').replace(' Sea', '')}", f"how many aircraft are above {o}", f"what's flying over {o} now"]).replace("over Atl", "over the Atl").replace("above Atl", "above the Atl").replace("over Med", "over the Med").replace("above Med", "above the Med"), {"over": o})
    elif roll < 15:
        code, name = rnd.choice(list(AIRLINES.items()))
        add(rnd.choice([f"combien d'avions {name} en vol", f"vols {name} dans le monde"]) if fr else rnd.choice([f"how many {name} planes are flying", f"{name} flights in the air worldwide"]), {"airline": code})
    elif roll < 18:
        code, name = rnd.choice(list(AIRLINES.items())); b = rnd.choice(CITIES + ["Spain", "Japan", "Italy", "United States", "Morocco", "India"])
        add(rnd.choice([f"un vol {name} pour {FRENCH.get(b, b)}", f"{name} vers {FR(b)}"]) if fr else rnd.choice([f"any {name} flying to {b}", f"{name} to {b}", f"is {name} going to {b} at the moment?"]), {"airline": code, "to": b})
    elif roll == 18:
        t = rnd.choice(list(TYPES)); say = t.replace("B7", "7")
        add(f"combien de {say} en vol dans le monde" if fr else f"how many {say} in the air worldwide", {"type": t})
    else:
        en, french, want = rnd.choice([("which airline has the most planes in the air", "quelle compagnie a le plus d'avions en vol", {"top": "airlines"}), ("busiest airport in the world right now", "les aéroports les plus fréquentés en ce moment", {"top": "airports"}),
                                       ("where is Emirates flying to", "où vole Emirates en ce moment", {"top": "destinations", "airline": "UAE"}), ("which airlines fly to Tokyo", "quelles compagnies vont à Tokyo", {"top": "airlines", "to": "Tokyo"})])
        add(french if fr else en, want)

if args.extra:
    for item in json.load(open(args.extra)):
        want = {k: v for k, v in item["intent"].items() if v not in (None, "", False)}
        cases.append({"q": item["q"], "want": want, "by": "codex"})

kept = 0
with open(args.out, "w") as out:
    for i, case in enumerate(cases):
        try:
            case["right"] = answer(case["want"])
            if case.get("then"): case["thenRight"] = answer(case["thenWant"])
        except KeyError as unknown: print("not in the oracle:", unknown, case["q"]); continue
        out.write(json.dumps({"id": i, **case}, ensure_ascii=False) + "\n"); kept += 1
print(kept, "questions")
