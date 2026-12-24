"""Weather layers of the map, from free sources that need no key.

* SIGMET, US SIGMET and G-AIRMET areas, and the METAR table of every reporting
  station: NOAA Aviation Weather Center (public domain, no CORS).
* Weekly list of active volcanoes: Smithsonian Global Volcanism Program / USGS.
* Wind and precipitation forecast: NOAA GFS, read one GRIB2 message at a time
  from the public S3 bucket and reduced to one byte per grid point.

Every answer carries the time it was observed or is valid for. An answer that
is too old is an error, never a current value.
"""

import base64
import csv
import io
import json
import logging
import re
import struct
import threading
import time
import xml.etree.ElementTree as ET
import zlib
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass
from datetime import datetime, timezone
from email.utils import parsedate_to_datetime
from hashlib import sha256
from typing import Any, Callable, Dict, List, Optional, Tuple

import requests

from backend.errors import OpenSkyAPIError

USER_AGENT = "SkyTrace/1.0"
AWC = "https://aviationweather.gov"
VOLCANO_FEED = "https://volcano.si.edu/news/WeeklyVolcanoRSS.xml"
GFS_BUCKET = "https://noaa-gfs-bdp-pds.s3.amazonaws.com"

ADVISORY_TTL = 180
STATION_TTL = 300
VOLCANO_TTL = 6 * 3600
GRID_TTL = 1800

STATION_MAX_AGE = 2 * 3600
VOLCANO_MAX_AGE = 14 * 86400
# No new run is tried after this long. With the last one's downloads at 8 s each, the answer stays under the 60 s of a Vercel function.
GRID_SEARCH_SECONDS = 20
GRID_MAX_DRIFT = 3 * 3600
GRID_STEP = 3 * 3600
# GFS files for the first hours are complete about three and a half hours after the run.
GRID_PUBLICATION_DELAY = int(3.5 * 3600)

MAX_DOWNLOAD_BYTES = 4_000_000
MAX_UNPACKED_BYTES = 12_000_000

# Pressure level closest to each flight level in the standard atmosphere.
WIND_LEVELS = {"FL050": 850, "FL100": 700, "FL180": 500, "FL240": 400, "FL300": 300, "FL340": 250, "FL390": 200, "FL450": 150}

_session = requests.Session()


class WeatherSourceError(Exception):
    """A provider did not answer, or answered with something unusable."""


def _download(url: str, *, limit: int = MAX_DOWNLOAD_BYTES, timeout: float = 15, byte_range: Optional[Tuple[int, int]] = None, deadline: Optional[float] = None) -> bytes:
    def remaining_time():
        remaining = timeout if deadline is None else deadline - time.monotonic()
        if remaining <= 0:
            raise WeatherSourceError("download deadline exceeded")
        return min(timeout, remaining)

    headers = {"User-Agent": USER_AGENT}
    if byte_range:
        headers["Range"] = f"bytes={byte_range[0]}-{byte_range[1]}"
    try:
        with _session.get(url, headers=headers, timeout=remaining_time(), stream=True) as response:
            remaining_time()
            # NOAA answers 204 when a list has nothing in it.
            if response.status_code == 204 and not byte_range:
                return b""
            if response.status_code != (206 if byte_range else 200):
                raise WeatherSourceError(f"HTTP {response.status_code}")
            body = bytearray()
            for chunk in response.iter_content(65536):
                remaining_time()
                body += chunk
                if len(body) > limit:
                    raise WeatherSourceError("answer larger than expected")
            return bytes(body)
    except requests.RequestException as exc:
        raise WeatherSourceError(type(exc).__name__) from exc


# Cache: one entry per key, loaded once at a time.

_cache: Dict[str, Tuple[float, Any]] = {}
_locks: Dict[str, threading.Lock] = {}
_cache_guard = threading.Lock()


def clear_cache() -> None:
    with _cache_guard:
        _cache.clear()


def _cached(key: str, ttl: float, now: float, load: Callable[[], Any]) -> Any:
    with _cache_guard:
        lock = _locks.setdefault(key, threading.Lock())
    with lock:
        hit = _cache.get(key)
        if hit and hit[0] > now:
            return hit[1]
        value = load()
        _cache[key] = (now + ttl, value)
        return value


def _unavailable(source: str) -> OpenSkyAPIError:
    return OpenSkyAPIError(f"{source} is not available right now.", 503)


def _number(value: Any) -> Optional[float]:
    try:
        number = float(value)
    except (TypeError, ValueError):
        return None
    return number if number == number and abs(number) != float("inf") else None


def _epoch(value: Any) -> Optional[int]:
    if isinstance(value, (int, float)):
        return int(value)
    try:
        return int(datetime.fromisoformat(str(value).replace("Z", "+00:00")).timestamp())
    except ValueError:
        return None


# ---------------------------------------------------------------------------
# SIGMET and AIRMET
# ---------------------------------------------------------------------------

HAZARDS = {
    "TS": "thunderstorm", "TSGR": "thunderstorm", "CONVECTIVE": "thunderstorm", "TURB": "turbulence", "TURB-HI": "turbulence", "TURB-LO": "turbulence",
    "ICE": "icing", "MTW": "mountain_wave", "VA": "volcanic_ash", "TC": "tropical_cyclone", "DS": "dust", "SS": "dust", "IFR": "low_visibility",
    "MT_OBSC": "mountain_obscuration", "SFC_WND": "surface_wind", "LLWS": "wind_shear",
}


def _ring(points: Any) -> Optional[List[List[float]]]:
    """A closed ring of [longitude, latitude], continuous across the 180° meridian."""
    ring: List[List[float]] = []
    for point in points if isinstance(points, list) else []:
        lon, lat = (_number(point.get("lon")), _number(point.get("lat"))) if isinstance(point, dict) else (None, None)
        if lon is None or lat is None or not -90 <= lat <= 90 or not -360 <= lon <= 360:
            return None
        if ring:
            lon += 360 * round((ring[-1][0] - lon) / 360)
        ring.append([round(lon, 3), round(lat, 3)])
    if len(ring) < 3:
        return None
    if ring[0] != ring[-1]:
        ring.append(list(ring[0]))
    return ring if len(ring) >= 4 else None


def _advisory(*, kind, identifier, region, hazard, qualifier, base_ft, top_ft, base_label, valid_from, valid_to, coords, raw, now):
    if valid_from is None or valid_to is None or valid_from >= valid_to:
        return None
    if now is not None and not valid_from <= now < valid_to:
        return None
    areas = coords if isinstance(coords, list) and coords and isinstance(coords[0], list) else [coords]
    polygons = [ring for ring in map(_ring, areas) if ring]
    if not polygons:
        return None
    identity = json.dumps([hazard, qualifier, base_ft, top_ft, base_label, valid_to, polygons], separators=(",", ":"))
    digest = sha256(identity.encode()).hexdigest()[:16]
    return {
        "id": f"{kind}:{identifier}:{valid_from}:{digest}", "kind": kind, "region": region, "hazard": HAZARDS.get(str(hazard).upper(), "other"),
        "qualifier": qualifier, "base_ft": base_ft, "top_ft": top_ft, "base_label": base_label,
        "valid_from": valid_from, "valid_to": valid_to, "raw": raw, "polygons": polygons,
    }


def _feet(value: Any) -> Optional[int]:
    number = _number(value)
    return None if number is None else int(number)


def _parse(reports: Any, convert: Callable[[dict, Optional[float]], Optional[dict]], now: Optional[float]) -> List[dict]:
    if not isinstance(reports, list):
        raise WeatherSourceError("unexpected answer")
    return [item for item in (convert(report, now) for report in reports if isinstance(report, dict)) if item]


def parse_international_sigmets(reports: Any, now: Optional[float]) -> List[dict]:
    return _parse(reports, lambda r, at: _advisory(
        kind="sigmet", identifier=f"{r.get('icaoId')}-{r.get('firId')}-{r.get('seriesId')}", region=r.get("firName"), hazard=r.get("hazard"),
        qualifier=r.get("qualifier"), base_ft=_feet(r.get("base")), top_ft=_feet(r.get("top")), base_label=None,
        valid_from=_epoch(r.get("validTimeFrom")), valid_to=_epoch(r.get("validTimeTo")), coords=r.get("coords"), raw=r.get("rawSigmet"),
        now=at), now)


def parse_us_sigmets(reports: Any, now: Optional[float]) -> List[dict]:
    return _parse(reports, lambda r, at: _advisory(
        kind="sigmet", identifier=f"US-{r.get('seriesId')}", region="United States", hazard=r.get("hazard"), qualifier=None,
        base_ft=_feet(r.get("altitudeLow1")), top_ft=_feet(r.get("altitudeHi1")), base_label=None,
        valid_from=_epoch(r.get("validTimeFrom")), valid_to=_epoch(r.get("validTimeTo")), coords=r.get("coords"), raw=r.get("rawAirSigmet"),
        now=at), now)


def parse_airmets(reports: Any, now: Optional[float]) -> List[dict]:
    """US G-AIRMET. Levels are in hundreds of feet, or a word such as SFC or FZL."""
    def hundreds(value):
        number = _number(value)
        return None if number is None else int(number * 100)

    def convert(r, at):
        if r.get("hazard") in ("FZLVL", "M_FZLVL") or r.get("geom") != "AREA":
            return None
        base = r.get("base")
        surface = base == "SFC"
        return _advisory(
            kind="airmet", identifier=f"{r.get('product')}-{r.get('hazard')}-{r.get('tag')}", region="United States", hazard=r.get("hazard"),
            qualifier=r.get("severity"), base_ft=0 if surface else hundreds(base), top_ft=hundreds(r.get("top")),
            base_label=base if base and not surface and hundreds(base) is None else None,
            valid_from=_epoch(r.get("validTime")), valid_to=_epoch(r.get("expireTime")), coords=r.get("coords"), raw=r.get("due_to"), now=at)
    return _parse(reports, convert, now)


ADVISORY_FEEDS = {
    "sigmet": ("isigmet", parse_international_sigmets),
    "us_sigmet": ("airsigmet", parse_us_sigmets),
    "airmet": ("gairmet", parse_airmets),
}


def advisories(now: Optional[float] = None) -> Dict[str, Any]:
    """Areas in force now. A feed that fails is named in `unavailable`; if all fail, so does the call."""
    now = now or time.time()

    def load_feed(name):
        endpoint, parse = ADVISORY_FEEDS[name]

        def load():
            try:
                reports = json.loads(_download(f"{AWC}/api/data/{endpoint}?format=json") or b"[]")
            except ValueError as exc:
                raise WeatherSourceError("unreadable answer") from exc
            return int(now), parse(reports, None)
        try:
            return _cached(f"advisories:{name}", ADVISORY_TTL, now, load)
        except WeatherSourceError as exc:
            logging.warning("Weather feed %s failed: %s", endpoint, exc)
            return None

    with ThreadPoolExecutor(max_workers=len(ADVISORY_FEEDS)) as pool:
        feeds = dict(zip(ADVISORY_FEEDS, pool.map(load_feed, ADVISORY_FEEDS)))
    answered = [feed for feed in feeds.values() if feed]
    if not answered:
        raise _unavailable("NOAA Aviation Weather Center")
    return {
        "advisories": [item for _, items in answered for item in items if item["valid_from"] <= now < item["valid_to"]],
        "checked_at": min(checked for checked, _ in answered),
        "unavailable": [name for name, feed in feeds.items() if not feed],
        "source": "NOAA Aviation Weather Center",
    }


# ---------------------------------------------------------------------------
# Volcanoes
# ---------------------------------------------------------------------------

_VOLCANO_TITLE = re.compile(r"^(?P<name>.+) \((?P<country>[^()]+)\) - Report for (?P<period>.+?) - (?P<activity>.+)$")
_GEORSS_POINT = "{http://www.georss.org/georss}point"


def parse_volcanoes(document: bytes, now: float) -> Dict[str, Any]:
    if b"<!DOCTYPE" in document or b"<!ENTITY" in document:
        raise WeatherSourceError("unexpected document")
    try:
        root = ET.fromstring(document)
        published = int(parsedate_to_datetime(root.findtext("channel/pubDate") or "").timestamp())
    except (ET.ParseError, TypeError, ValueError) as exc:
        raise WeatherSourceError("unreadable report") from exc
    if now - published > VOLCANO_MAX_AGE:
        raise WeatherSourceError("report too old")
    volcanoes_, period = [], None
    for item in root.iter("item"):
        title = _VOLCANO_TITLE.match(" ".join((item.findtext("title") or "").split()))
        position = [_number(part) for part in (item.findtext(_GEORSS_POINT) or "").split()]
        if not title or len(position) != 2 or None in position:
            continue
        period = period or title["period"]
        url = item.findtext("guid") or ""
        volcanoes_.append({
            "name": title["name"], "country": title["country"], "activity": "new" if title["activity"].lower().startswith("new") else "continuing",
            "latitude": position[0], "longitude": position[1], "url": url if url.startswith("https://volcano.si.edu/") else "https://volcano.si.edu/reports_weekly.cfm",
        })
    if not volcanoes_:
        raise WeatherSourceError("empty report")
    return {"volcanoes": volcanoes_, "period": period, "published_at": published, "source": "Smithsonian Global Volcanism Program / USGS"}


def volcanoes(now: Optional[float] = None) -> Dict[str, Any]:
    now = now or time.time()
    try:
        return _cached("volcanoes", VOLCANO_TTL, now, lambda: parse_volcanoes(_download(VOLCANO_FEED), now))
    except WeatherSourceError as exc:
        logging.warning("Volcano report failed: %s", exc)
        raise _unavailable("The volcano report") from exc


# ---------------------------------------------------------------------------
# Stations
# ---------------------------------------------------------------------------

# From clear to hidden, so the greatest one sums up the sky.
SKY_COVERS = ["CLR", "SKC", "NCD", "NSC", "CAVOK", "FEW", "SCT", "BKN", "OVC", "OVX"]
STATION_FIELDS = ["icao", "latitude", "longitude", "category", "observed_at", "wind_dir", "wind_kt", "gust_kt", "visibility_sm",
                  "temperature_c", "dewpoint_c", "qnh_hpa", "weather", "ceiling_ft", "cover"]


def _unzip(document: bytes) -> bytes:
    unpacker = zlib.decompressobj(wbits=31)
    try:
        text = unpacker.decompress(document, MAX_UNPACKED_BYTES)
    except zlib.error as exc:
        raise WeatherSourceError("unreadable table") from exc
    if unpacker.unconsumed_tail or not unpacker.eof:
        raise WeatherSourceError("table larger than expected or cut short")
    return text


def parse_stations(document: bytes, now: float) -> Dict[str, Any]:
    """The newest report of each station, as rows matching `fields`. Reports over two hours old are left out."""
    rows = csv.reader(io.StringIO(_unzip(document).decode("utf-8", "replace")))
    header: List[str] = next((row for row in rows if "station_id" in row), [])
    needed = ("station_id", "observation_time", "latitude", "longitude", "flight_category")
    if any(name not in header for name in needed):
        raise WeatherSourceError("unexpected table")
    column = {name: header.index(name) for name in reversed(header)}
    covers = [index for index, name in enumerate(header) if name == "sky_cover"]
    latest: Dict[str, list] = {}
    for row in rows:
        if len(row) != len(header):
            continue
        cell = lambda name: row[column[name]] if name in column else ""  # noqa: E731
        observed, lat, lon, icao = _epoch(cell("observation_time")), _number(cell("latitude")), _number(cell("longitude")), cell("station_id")
        if observed is None or lat is None or lon is None or not icao or not -600 <= now - observed <= STATION_MAX_AGE:
            continue
        if icao in latest and latest[icao][4] >= observed:
            continue
        ceilings = [_number(row[index + 1]) for index in covers if row[index] in ("BKN", "OVC", "OVX") and index + 1 < len(row)]
        pressure = _number(cell("altim_in_hg"))
        latest[icao] = [
            icao, round(lat, 3), round(lon, 3), cell("flight_category") or None, observed, _number(cell("wind_dir_degrees")),
            _number(cell("wind_speed_kt")), _number(cell("wind_gust_kt")), cell("visibility_statute_mi") or None, _number(cell("temp_c")),
            _number(cell("dewpoint_c")), round(pressure * 33.8639) if pressure else None, cell("wx_string") or None,
            min((height for height in ceilings if height is not None), default=None),
            max((row[index] for index in covers if row[index] in SKY_COVERS), key=SKY_COVERS.index, default=None),
        ]
    if not latest:
        raise WeatherSourceError("no recent report")
    stations_ = list(latest.values())
    return {"fields": STATION_FIELDS, "stations": stations_, "newest_at": max(row[4] for row in stations_), "source": "NOAA Aviation Weather Center"}


def stations(now: Optional[float] = None) -> Dict[str, Any]:
    now = now or time.time()
    try:
        return _cached("stations", STATION_TTL, now, lambda: parse_stations(_download(f"{AWC}/data/cache/metars.cache.csv.gz"), now))
    except WeatherSourceError as exc:
        logging.warning("Station table failed: %s", exc)
        raise _unavailable("NOAA Aviation Weather Center") from exc


# ---------------------------------------------------------------------------
# GRIB2
# ---------------------------------------------------------------------------

@dataclass
class Grid:
    """Values row by row from 90°N, each row eastward from 0°."""
    nx: int
    ny: int
    step: float
    values: List[float]


def _unpack(data: bytes, bits: int, count: int) -> List[int]:
    """`count` big-endian unsigned integers of `bits` bits each."""
    if bits == 0:
        return [0] * count
    length = (count * bits + 7) // 8
    if len(data) < length:
        raise WeatherSourceError("field cut short")
    if bits == 8:
        return list(data[:count])
    # Blocks of 8 values fill whole bytes, which keeps the integers small.
    mask, values = (1 << bits) - 1, []
    shifts = range(7 * bits, -1, -bits)
    padded = data[:length] + bytes(bits)
    for start in range(0, length, bits):
        block = int.from_bytes(padded[start:start + bits], "big")
        values.extend([(block >> shift) & mask for shift in shifts])
    return values[:count]


def _signed(data: bytes) -> int:
    """GRIB integers keep the sign in the first bit."""
    value = int.from_bytes(data, "big")
    top = 1 << (len(data) * 8 - 1)
    return -(value - top) if value & top else value


def _group_values(section5: bytes, data: bytes, template: int, count: int) -> List[int]:
    """Complex packing (5.2), with spatial differences for 5.3."""
    if section5[22]:
        raise WeatherSourceError("missing values are not supported")
    bits = section5[19]
    groups, width_ref, width_bits, length_ref, length_step, last_length, length_bits = struct.unpack(">IBBIBIB", section5[31:47])
    # A broken file must not decide how much memory is used.
    if not 0 < groups <= count or bits > 32 or width_bits > 32 or length_bits > 32:
        raise WeatherSourceError("implausible groups")
    position, first, minimum, order = 0, [], 0, 0
    if template == 3:
        order, octets = section5[47], section5[48]
        if order not in (1, 2):
            raise WeatherSourceError("unknown difference order")
        numbers = [_signed(data[index * octets:(index + 1) * octets]) for index in range(order + 1)]
        first, minimum, position = numbers[:order], numbers[order], (order + 1) * octets

    def take(width):
        nonlocal position
        values = _unpack(data[position:], width, groups)
        position += (groups * width + 7) // 8
        return values

    references = take(bits)
    widths = [width_ref + value for value in take(width_bits)]
    lengths = [length_ref + length_step * value for value in take(length_bits)]
    lengths[-1] = last_length
    if sum(lengths) != count or max(widths) > 32:
        raise WeatherSourceError("unexpected number of points")

    values: List[int] = []
    cursor = position * 8
    for reference, width, length in zip(references, widths, lengths):
        if width == 0:
            values.extend([reference] * length)
            continue
        end = cursor + width * length
        if end > len(data) * 8:
            raise WeatherSourceError("field cut short")
        block = int.from_bytes(data[cursor // 8:(end + 7) // 8], "big") >> (-end % 8)
        mask = (1 << width) - 1
        values.extend([reference + ((block >> shift) & mask) for shift in range(width * (length - 1), -1, -width)])
        cursor = end

    if order == 1:
        previous = values[0] = first[0]
        for index in range(1, len(values)):
            previous = values[index] = values[index] + minimum + previous
    elif order == 2:
        before, previous = first
        values[0], values[1] = before, previous
        for index in range(2, len(values)):
            before, previous = previous, values[index] + minimum + 2 * previous - before
            values[index] = previous
    return values


def decode_grib(message: bytes) -> Grid:
    """Decode the first field of a GRIB2 message on a global regular grid."""
    try:
        return _decode_grib(message)
    except (IndexError, struct.error, ValueError) as exc:
        raise WeatherSourceError("unreadable GRIB message") from exc


def _decode_grib(message: bytes) -> Grid:
    if message[:4] != b"GRIB" or message[7] != 2 or struct.unpack(">Q", message[8:16])[0] > len(message):
        raise WeatherSourceError("not a complete GRIB2 message")
    sections: Dict[int, bytes] = {}
    offset = 16
    while message[offset:offset + 4] != b"7777":
        length = struct.unpack(">I", message[offset:offset + 4])[0]
        if length < 5:
            raise WeatherSourceError("unreadable GRIB message")
        sections[message[offset + 4]] = message[offset:offset + length]
        offset += length
    if not {3, 5, 6, 7} <= set(sections):
        raise WeatherSourceError("incomplete GRIB message")
    grid, packing = sections[3], sections[5]
    if struct.unpack(">H", grid[12:14])[0] != 0 or sections[6][5] != 255 or grid[71] != 0:
        raise WeatherSourceError("unsupported grid")
    nx, ny = struct.unpack(">II", grid[30:38])
    north, west = _signed(grid[46:50]), _signed(grid[50:54])
    step = struct.unpack(">I", grid[63:67])[0] / 1e6
    if (north, west) != (90_000_000, 0) or nx * ny > 300_000 or not step or round(nx * step) != 360 or round((ny - 1) * step) != 180:
        raise WeatherSourceError("unsupported grid")
    template = struct.unpack(">H", packing[9:11])[0]
    reference = struct.unpack(">f", packing[11:15])[0]
    scale, divisor = 2.0 ** _signed(packing[15:17]), 10.0 ** _signed(packing[17:19])
    if template == 0:
        packed = _unpack(sections[7][5:], packing[19], nx * ny)
    elif template in (2, 3):
        packed = _group_values(packing, sections[7][5:], template, nx * ny)
    else:
        raise WeatherSourceError(f"unsupported packing {template}")
    if len(packed) != nx * ny:
        raise WeatherSourceError("unexpected number of points")
    return Grid(nx, ny, step, [(reference + value * scale) / divisor for value in packed])


# ---------------------------------------------------------------------------
# GFS wind and precipitation
# ---------------------------------------------------------------------------

def forecast_steps(now: float) -> List[Tuple[int, int]]:
    """(run, forecast hour) pairs for the valid time nearest `now`, newest run first."""
    valid = round(now / GRID_STEP) * GRID_STEP
    newest = int((now - GRID_PUBLICATION_DELAY) // 21600) * 21600
    return [(run, (valid - run) // 3600) for run in (newest - 21600 * back for back in range(4))]


def _byte_range(index: str, field: str) -> Tuple[int, int]:
    lines = [line.split(":") for line in index.splitlines()]
    for position, line in enumerate(lines[:-1]):
        # "ave" and "acc" fields share the name of the instantaneous one.
        if ":".join(line[3:5]) == field and re.fullmatch(r"\d+ hour fcst|anl", line[5]):
            return int(line[1]), int(lines[position + 1][1]) - 1
    raise WeatherSourceError(f"{field} is not in the file")


def _load_fields(resolution: str, fields: List[str], now: float) -> Tuple[int, int, List[Grid]]:
    error = WeatherSourceError("no run")
    give_up_at = time.monotonic() + GRID_SEARCH_SECONDS
    for run, hour in forecast_steps(now):
        if time.monotonic() >= give_up_at:
            break
        date = datetime.fromtimestamp(run, timezone.utc)
        url = f"{GFS_BUCKET}/gfs.{date:%Y%m%d}/{date:%H}/atmos/gfs.t{date:%H}z.pgrb2.{resolution}.f{hour:03d}"
        try:
            index = _download(f"{url}.idx", limit=200_000, timeout=8, deadline=give_up_at).decode("ascii", "replace")
            ranges = [_byte_range(index, field) for field in fields]
            return run, run + hour * 3600, [decode_grib(_download(url, limit=1_000_000, timeout=8, byte_range=item, deadline=give_up_at)) for item in ranges]
        except WeatherSourceError as exc:
            error = exc
    raise error


def _plane(values: List[float], per_unit: float, low: int, high: int, code: str) -> str:
    packed = struct.pack(f"{len(values)}{code}", *(max(low, min(high, round(value * per_unit))) for value in values))
    return base64.b64encode(packed).decode("ascii")


def _load_grid(field: str, level: str, now: float) -> Dict[str, Any]:
    if field == "wind":
        hpa = WIND_LEVELS[level]
        run, valid, (east, north) = _load_fields("1p00", [f"UGRD:{hpa} mb", f"VGRD:{hpa} mb"], now)
        # One signed byte is 2 kt, enough for ±254 kt.
        planes = {"u": _plane(east.values, 0.971922, -127, 127, "b"), "v": _plane(north.values, 0.971922, -127, 127, "b")}
        extra, shape = {"level": {"id": level, "hpa": hpa}, "unit": "kt", "scale": 2}, east
    else:
        run, valid, (shape,) = _load_fields("0p50", ["PRATE:surface"], now)
        # One unsigned byte is 0.1 mm/h, up to 25.5.
        planes = {"rate": _plane(shape.values, 36000, 0, 255, "B")}
        extra = {"level": None, "unit": "mm/h", "scale": 0.1}
    return {"field": field, **extra, "grid": {"nx": shape.nx, "ny": shape.ny, "step": shape.step}, "planes": planes,
            "run_at": run, "valid_at": valid, "source": "NOAA GFS"}


def grid(field: str, level: str = "", now: Optional[float] = None) -> Dict[str, Any]:
    """A world grid for the forecast hour nearest now; the last one is kept while it is within three hours."""
    if field not in ("wind", "precipitation"):
        raise ValueError("Unknown weather field.")
    if field == "wind" and level not in WIND_LEVELS:
        raise ValueError("Unknown flight level.")
    now = now or time.time()
    key = f"grid:{field}:{level if field == 'wind' else ''}"
    try:
        return _cached(key, GRID_TTL, now, lambda: _load_grid(field, level, now))
    except WeatherSourceError as exc:
        logging.warning("GFS %s failed: %s", field, exc)
        kept = _cache.get(key)
        if kept and abs(now - kept[1]["valid_at"]) <= GRID_MAX_DRIFT:
            return kept[1]
        raise _unavailable("The NOAA GFS forecast") from exc
