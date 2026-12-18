#!/usr/bin/env python3
"""Ask every outside service of SkyTrace for real data and report the ones that are down.

Reads the answer, not only the status code: a service can answer 200 with an error page.
A failure is confirmed by a second try before it counts. Prints a JSON report
{"up": [...], "down": {name: reason}} and, with --report FILE, writes it there.
FlightAware is billed per call, so it is only reached through the site itself.
"""
import json
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from typing import Callable, NamedTuple, Optional

RETRY_SECONDS = 600
# Some services refuse clients that do not look like a browser.
USER_AGENT = "Mozilla/5.0 (compatible; ServiceCheck/1.0)"
SITE = "https://opensky-flight-tracking.vercel.app"

Check = Callable[[bytes], Optional[str]]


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
    Service("DWD (nuages)", f"https://maps.dwd.de/geoserver/dwd/wms?{WMS}", containing(b"WMS_Capabilities")),
    Service("FAA (retards)", "https://nasstatus.faa.gov/api/airport-status-information", containing(b"<AIRPORT_STATUS_INFORMATION")),
    Service("OpenStreetMap (carte)", "https://tile.openstreetmap.org/5/16/11.png", image),
    Service("NASA (satellite)", "https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/1.0.0/WMTSCapabilities.xml", containing(b"Capabilities")),
    Service("Relief (tuiles d'altitude)", "https://s3.amazonaws.com/elevation-tiles-prod/terrarium/5/16/11.png", image),
    Service("OpenFreeMap (plan d'aéroport)", "https://tiles.openfreemap.org/planet", json_with("tiles")),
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


if __name__ == "__main__":
    report = run()
    text = json.dumps(report, ensure_ascii=False, indent=2)
    print(text)
    if "--report" in sys.argv:
        with open(sys.argv[sys.argv.index("--report") + 1], "w", encoding="utf-8") as handle:
            handle.write(text)
