#!/usr/bin/env python3
"""Ask every outside service of SkyTrace for real data and report the ones that are down.

Reads the answer, not only the status code: a service can answer 200 with an error page.
A failure is confirmed by a second try before it counts. Prints a JSON report
{"up": [...], "down": {name: reason}} and, with --report FILE, writes it there.
FlightAware is billed per call, so it is only reached through the site itself.
"""
import argparse
import json
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path
from typing import Callable, NamedTuple, Optional

RETRY_SECONDS = 600
# Some services refuse clients that do not look like a browser.
USER_AGENT = "Mozilla/5.0 (compatible; ServiceCheck/1.0)"
SITE = "https://opensky-flight-tracking.vercel.app"

Check = Callable[[bytes], Optional[str]]
SQUAWK_SERVICE = "adsb.lol (squawks)"
EMERGENCY_CODES = {"7500", "7600", "7700"}
EMPTY_SQUAWK_RUNS = 3



def json_with(key: Optional[str] = None) -> Check:
    def check(body: bytes) -> Optional[str]:
        try:
            payload = json.loads(body)
        except ValueError:
            return "answer is not JSON"
        if key is None:
            return None if payload else "empty answer"
        value = payload.get(key) if isinstance(payload, dict) else None
        return None if value else f"no data in '{key}'"
    return check


def containing(marker: bytes) -> Check:
    return lambda body: None if marker in body else f"answer lacks {marker.decode()}"


def image(body: bytes) -> Optional[str]:
    return None if body.startswith((b"\x89PNG", b"\xff\xd8")) else "answer is not an image"


class Service(NamedTuple):
    name: str
    url: str
    check: Check
    post: Optional[dict] = None
    mirrors: tuple = ()
    # A refusal that only proves the service dislikes scripts, not that it is down.
    refusals: tuple = ()


OVERPASS = '[out:json][timeout:20];way["aeroway"="runway"](48.97,2.45,49.04,2.62);out ids 3;'
WMS = "service=WMS&version=1.3.0&request=GetCapabilities"
SERVICES = [
    Service("adsb.lol (positions)", "https://api.adsb.lol/v2/point/49.0/2.5/100", json_with("ac")),
    Service("adsb.fi (positions)", "https://opendata.adsb.fi/api/v3/lat/49.0/lon/2.5/dist/100", json_with("ac")),
    Service("OpenSky", "https://opensky-network.org/api/states/all?lamin=48&lomin=1&lamax=50&lomax=4", json_with("states")),
    Service("adsbdb (routes)", "https://api.adsbdb.com/v0/callsign/AFR1", json_with("response")),
    Service("vrs-standing-data (routes)", "https://vrs-standing-data.adsb.lol/routes/AF/AFR1.json", json_with()),
    Service("Planespotters (photos)", "https://api.planespotters.net/pub/photos/hex/39856E", containing(b'"photos"'), refusals=(403,)),
    Service("Wikimedia (photos)", "https://commons.wikimedia.org/w/api.php?action=query&meta=siteinfo&format=json", json_with("query")),
    Service("NOAA (météo)", "https://aviationweather.gov/api/data/metar?ids=LFPG&format=json", containing(b"LFPG")),
    Service("RainViewer (radar)", "https://api.rainviewer.com/public/weather-maps.json", json_with("radar")),
    Service("EUMETSAT (nuages)", f"https://view.eumetsat.int/geoserver/msg_fes/wms?{WMS}", containing(b"WMS_Capabilities")),
    Service("EUMETSAT (nuages du monde)", "https://view.eumetsat.int/geoserver/wms?service=WMS&version=1.3.0&request=GetMap&layers=mumi:worldcloudmap_ir108&styles=&crs=EPSG:3857&bbox=0,0,5000000,5000000&width=64&height=64&format=image/png", image),
    Service("EUMETSAT (éclairs)", f"https://view.eumetsat.int/geoserver/mtg_fd/li_afa/wms?{WMS}", containing(b"WMS_Capabilities")),
    Service("NOAA nowCOAST (éclairs)", f"https://nowcoast.noaa.gov/geoserver/observations/lightning_detection/ows?{WMS}", containing(b"WMS_Capabilities")),
    Service("Environnement Canada (radar)", f"https://geo.weather.gc.ca/geomet?{WMS}&layer=RADAR_1KM_RRAI", containing(b"WMS_Capabilities")),
    Service("NOAA GFS (vent et pluie)", "https://noaa-gfs-bdp-pds.s3.amazonaws.com/?list-type=2&max-keys=1&prefix=gfs.", containing(b"<Key>")),
    Service("NOAA (SIGMET)", "https://aviationweather.gov/api/data/isigmet?format=json", json_with()),
    Service("Smithsonian (volcans)", "https://volcano.si.edu/news/WeeklyVolcanoRSS.xml", containing(b"<item>")),
    Service("FAA (retards)", "https://nasstatus.faa.gov/api/airport-status-information", containing(b"<AIRPORT_STATUS_INFORMATION")),
    Service("OpenStreetMap (carte de secours)", "https://tile.openstreetmap.org/5/16/11.png", image),
    Service("EOX (satellite)", "https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless_3857/default/g/5/11/16.jpg", image),
    Service("IGN (orthophotos)", "https://data.geopf.fr/wmts?SERVICE=WMTS&REQUEST=GetTile&VERSION=1.0.0&LAYER=ORTHOIMAGERY.ORTHOPHOTOS&STYLE=normal&TILEMATRIXSET=PM&FORMAT=image/jpeg&TILEMATRIX=14&TILEROW=5636&TILECOL=8298", image),
    Service("Relief (tuiles d'altitude)", "https://s3.amazonaws.com/elevation-tiles-prod/terrarium/5/16/11.png", image),
    Service("OpenFreeMap (carte et plan d'aéroport)", "https://tiles.openfreemap.org/planet", json_with("tiles")),
    Service("Overpass (plan d'aéroport, secours)", "https://overpass-api.de/api/interpreter", json_with("elements"), {"data": OVERPASS},
            mirrors=("https://overpass.private.coffee/api/interpreter", "https://overpass.kumi.systems/api/interpreter")),
    Service("SkyTrace (site)", f"{SITE}/api/health", json_with()),
    Service("SkyTrace (positions en direct)", f"{SITE}/api/live-flights?lamin=48&lomin=1&lamax=50&lomax=4&fallback=true", json_with("states")),
]


def ask(service: Service, url: str) -> Optional[str]:
    data = urllib.parse.urlencode(service.post).encode() if service.post else None
    request = urllib.request.Request(url, data=data, headers={"User-Agent": USER_AGENT})
    try:
        with urllib.request.urlopen(request, timeout=45) as response:
            return service.check(response.read())
    except urllib.error.HTTPError as error:
        return None if error.code in service.refusals else f"HTTP {error.code}"
    except Exception as error:  # a timeout or a refused connection is what we are looking for
        return type(error).__name__


def probe(service: Service) -> Optional[str]:
    """Why the service is not usable right now, or None. One working mirror is enough."""
    reason = None
    for url in (service.url, *service.mirrors):
        reason = ask(service, url)
        if reason is None:
            return None
    return reason


def run(services=SERVICES, ask_once=probe, wait=time.sleep) -> dict:
    """A failure counts only when a second try, later, fails too."""
    failed = [service for service in services if ask_once(service) is not None]
    if failed:
        wait(RETRY_SECONDS)
    down = {service.name: reason for service in failed if (reason := ask_once(service)) is not None}
    return {"up": [service.name for service in services if service.name not in down], "down": down}


def _squawk_aircraft(payload, now):
    aircraft = payload["ac"]
    feed_time = float(payload["now"])
    if feed_time > 10_000_000_000:
        feed_time /= 1000
    if not isinstance(aircraft, list) or not abs(now - feed_time) <= 120:
        raise ValueError("invalid or stale squawk feed")
    return {
        row["hex"].lower() for row in aircraft
        if isinstance(row, dict) and isinstance(row.get("hex"), str)
        and str(row.get("squawk")) in EMERGENCY_CODES
        and type(row.get("seen")) in (int, float) and 0 <= row["seen"] <= 60
    }


def _snapshot_emergencies(payload, now):
    if payload.get("success") is False or not -60 <= now - payload["time"] < 30 * 60:
        raise ValueError("invalid or stale world snapshot")
    fields, aircraft = payload["fields"], payload["aircraft"]
    if not isinstance(fields, list) or not isinstance(aircraft, list):
        raise ValueError("invalid world snapshot")
    squawk, icao = fields.index("squawk"), fields.index("icao24")
    return {
        row[icao].lower() for row in aircraft
        if isinstance(row, list) and len(row) > max(squawk, icao)
        and isinstance(row[icao], str) and str(row[squawk]) in EMERGENCY_CODES
    }


def _emergency_count(name, url, aircraft_from, ask_once):
    count = None

    def check(body):
        nonlocal count
        try:
            count = len(aircraft_from(json.loads(body)))
        except (ValueError, KeyError, TypeError, AttributeError) as error:
            return str(error)
        return None

    reason = ask_once(Service(name, url, check), url)
    if reason is not None:
        print(f"{name}: {reason}", file=sys.stderr)
        return None
    return count


def check_emergency_sources(report, previous_streak, *, ask_once=ask, now=None):
    """Compare fresh observations and update the usual incident report."""
    now = time.time() if now is None else now
    squawk = _emergency_count(
        SQUAWK_SERVICE, f"https://api.adsb.lol/v2/sqk/7500,7600,7700?_={int(now)}",
        lambda body: _squawk_aircraft(body, now), ask_once,
    )
    world = _emergency_count(
        "SkyTrace (global snapshot)", f"{SITE}/api/global-snapshot",
        lambda body: _snapshot_emergencies(body, now), ask_once,
    )
    streak = previous_streak + 1 if squawk == 0 and world is not None and world > 0 else 0
    if streak >= EMPTY_SQUAWK_RUNS:
        report["down"][SQUAWK_SERVICE] = (
            f"adsb.lol : {squawk} signal, snapshot mondial : {world}, "
            f"écart constaté pendant {streak} exécutions consécutives"
        )
    elif squawk is not None and squawk > 0:
        report["up"].append(SQUAWK_SERVICE)
    return {"adsb_lol": squawk, "global_snapshot": world, "streak": streak}


def read_streak(path):
    if path is not None:
        try:
            streak = json.loads(path.read_text(encoding="utf-8"))["streak"]
            if type(streak) is int and streak >= 0:
                return streak
        except (OSError, ValueError, KeyError, TypeError):
            pass
    return 0


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--report", type=Path)
    parser.add_argument("--emergency-state", type=Path)
    args = parser.parse_args()
    report = run()
    emergency = check_emergency_sources(report, read_streak(args.emergency_state))
    report["emergencies"] = emergency
    if args.emergency_state:
        args.emergency_state.write_text(json.dumps(emergency), encoding="utf-8")
    text = json.dumps(report, ensure_ascii=False, indent=2)
    print(text)
    if args.report:
        args.report.write_text(text, encoding="utf-8")
