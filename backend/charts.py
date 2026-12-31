"""Public approach links only. Never proxy chart files or expose credentials."""
import os
from functools import lru_cache
from time import time
from urllib.parse import urlsplit

import requests


def approaches(data, airport):
    if not isinstance(data, dict) or data.get("icao_code") != airport:
        return []
    charts = data.get("charts")
    rows = charts.get("APP") if isinstance(charts, dict) else None
    links = {}
    for row in rows if isinstance(rows, list) else []:
        if not isinstance(row, dict) or row.get("category") != "APP":
            continue
        name, url = row.get("name"), row.get("url")
        if not isinstance(name, str) or not name.strip() or not isinstance(url, str):
            continue
        url = url.replace("http://aeronav.faa.gov/", "https://aeronav.faa.gov/", 1)
        try:
            parts = urlsplit(url)
            if parts.scheme == "https" and parts.hostname and not parts.username and parts.path.lower().endswith(".pdf"):
                links[url] = name.strip()
        except ValueError:
            continue
    return sorted((dict(name=name, url=url) for url, name in links.items()), key=lambda item: item["name"])


@lru_cache(maxsize=512)
def _fetch(airport, hour):
    response = requests.get(f"https://data.skylinkapi.com/v3/charts/{airport}",
                            headers={"x-api-key": os.environ["SKYLINK_API_KEY"]},
                            timeout=(2, 6), allow_redirects=False)
    if response.status_code == 404:
        return []
    response.raise_for_status()
    data = response.json()
    if (not isinstance(data, dict) or data.get("icao_code") != airport
            or not isinstance(data.get("charts"), dict)
            or not isinstance(data["charts"].get("APP", []), list)):
        raise ValueError("Invalid SkyLink chart response")
    return approaches(data, airport)


def airport_charts(airport):
    if not os.getenv("SKYLINK_API_KEY"):
        return []
    try:
        return _fetch(airport, int(time() // 3600))
    except (requests.RequestException, ValueError):
        return None
