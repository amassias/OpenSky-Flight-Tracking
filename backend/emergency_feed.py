"""Worldwide emergency squawks (7500, 7600, 7700) from adsb.lol, kept apart from the OpenSky client.

A mixin so the methods keep using the client's HTTP session and row normaliser; the cache, lock
and retry gate it needs are created in `OpenSkyClient.__init__`.
"""
import logging
import re
import time
from concurrent.futures import ThreadPoolExecutor

import requests

from backend.errors import OpenSkyAPIError


class EmergencyFeedMixin:
    def _emergency_payload(self, code, refresh=False):
        # Some edge caches retain an old empty response. Retry with a changing
        # query key rather than presenting that old snapshot as a current result.
        response = self.session.get(f"https://api.adsb.lol/v2/sqk/{code}", timeout=(2, 4),
                                    params={"_": int(time.time())} if refresh else None)
        response.raise_for_status()
        payload = response.json()
        if not isinstance(payload, dict) or not isinstance(payload.get("ac"), list):
            raise ValueError("invalid_payload")
        raw_time = float(payload["now"])
        feed_time = int(raw_time / 1000 if raw_time > 10_000_000_000 else raw_time)
        if abs(time.time() - feed_time) > 120:
            raise ValueError("stale_snapshot")
        return payload, feed_time

    def _separate_emergency_payload(self):
        # A complete snapshot requires all three codes. A failed code cannot
        # silently turn into an empty global result.
        with ThreadPoolExecutor(max_workers=3) as executor:
            results = list(executor.map(lambda code: self._emergency_payload(code, True), ("7500", "7600", "7700")))
        newest_time = max(timestamp for _, timestamp in results)
        aircraft = {}
        for payload, timestamp in results:
            for item in payload["ac"]:
                if not isinstance(item, dict):
                    continue
                hex_code = str(item.get("hex") or "").lower()
                if not re.fullmatch(r"[0-9a-f]{6}", hex_code) or not isinstance(item.get("seen"), (int, float)):
                    continue
                adjusted = {**item, "seen": item["seen"] + newest_time - timestamp}
                if isinstance(item.get("seen_pos"), (int, float)):
                    adjusted["seen_pos"] = item["seen_pos"] + newest_time - timestamp
                if hex_code not in aircraft or adjusted["seen"] < aircraft[hex_code]["seen"]:
                    aircraft[hex_code] = adjusted
        return {"ac": list(aircraft.values())}, newest_time

    def get_emergency_states(self):
        """Share a bounded global request; keep failures distinct from empty skies."""
        with self._emergency_lock:
            now = time.time()
            cached = self._emergency_cache.get("result")
            if cached and now < self._emergency_cache.get("expires_at", 0):
                return dict(cached)
            if now < self._emergency_retry_at:
                return self._emergency_last_snapshot(now)
            failure = "upstream"
            retry_seconds = 30
            for attempt in range(2):
                try:
                    if attempt and failure in {"http_400", "http_404", "http_422", "invalid_payload", "stale_snapshot"}:
                        payload, feed_time = self._separate_emergency_payload()
                    else:
                        payload, feed_time = self._emergency_payload("7500,7600,7700", refresh=attempt > 0)
                    completed_at = time.time()
                    rows = []
                    seen_codes = set()
                    for item in payload["ac"]:
                        if not isinstance(item, dict) or str(item.get("squawk")) not in {"7500", "7600", "7700"}:
                            continue
                        if not isinstance(item.get("seen"), (int, float)) or not 0 <= item["seen"] <= 60:
                            continue
                        try:
                            row = self._public_adsb_row(item, feed_time)
                            if not re.fullmatch(r"[0-9a-f]{6}", str(row[0])) or row[0] in seen_codes:
                                continue
                            seen_codes.add(row[0])
                            rows.append(row)
                        except (ValueError, TypeError, OverflowError):
                            logging.warning("emergency_feed invalid_aircraft_row")
                    result = {"time": feed_time, "observed_at": feed_time, "last_success_at": int(completed_at),
                              "states": rows, "provider": "adsb.lol", "status": "fresh", "retry_after_seconds": 60}
                    self._emergency_cache = {"expires_at": completed_at + 60, "result": result}
                    self._emergency_retry_at = 0
                    return dict(result)
                except requests.Timeout:
                    failure = "timeout"
                except requests.HTTPError as exc:
                    status = getattr(exc.response, "status_code", None)
                    failure = f"http_{status}"
                    if status == 429:
                        try:
                            retry_seconds = max(30, min(300, int(exc.response.headers.get("Retry-After", 30))))
                        except (ValueError, TypeError):
                            pass
                        break
                    if status and status < 500 and status not in {400, 404, 422}:
                        break
                except requests.RequestException:
                    failure = "connection"
                except (ValueError, TypeError, KeyError, OverflowError) as exc:
                    failure = "stale_snapshot" if str(exc) == "stale_snapshot" else "invalid_payload"
                if attempt == 0:
                    logging.warning("emergency_feed retry failure=%s", failure)
                    time.sleep(0.5)
            now = time.time()
            self._emergency_retry_at = now + retry_seconds
            logging.warning("emergency_feed failure=%s retry_after=%s", failure, retry_seconds)
            return self._emergency_last_snapshot(now)

    def _emergency_last_snapshot(self, now):
        cached = self._emergency_cache.get("result")
        retry_after = max(1, int(self._emergency_retry_at - now))
        if cached and 0 <= now - cached["time"] <= 300:
            return {**cached, "status": "delayed", "retry_after_seconds": retry_after}
        raise OpenSkyAPIError("Worldwide signals could not be refreshed. Please try again shortly.",
                              status_code=503, payload={"retry_after_seconds": retry_after})
