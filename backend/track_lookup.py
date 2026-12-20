"""Source order and failure handling for current and recorded flight paths."""
import os
import time
from threading import Lock

from backend.aircraft_tracks import AircraftTracks, TraceUnavailable, _callsign
from backend.errors import OpenSkyAPIError
from backend.position_history import MAX_FIX_AGE, PublishedPositionHistory

OPENSKY_TRACK_COOLDOWN = 300


class TrackLookupMixin:
    def _init_tracks(self):
        self._tracks = AircraftTracks(self.session)
        self._track_history = PublishedPositionHistory()
        self._track_probe_lock = Lock()
        self._track_retry_at = 0.0

    def get_track(self, icao24: str, time_sec: int, callsign: str = "", *, history_only: bool = False):
        current = int(time_sec) == 0
        if history_only:
            return self._get_history_track(icao24, callsign) if current else {}
        if os.getenv("VERCEL"):
            return self._get_vercel_track(icao24, callsign) if current else {}
        try:
            result = self._get_local_track(icao24, time_sec, callsign)
        except OpenSkyAPIError:
            history = self._get_history_track(icao24, callsign) if current else {}
            if history:
                return history
            raise
        return result or (self._get_history_track(icao24, callsign) if current else {})

    def _get_vercel_track(self, icao24, callsign):
        public_error = opensky_error = None
        try:
            public = self._get_public_track(icao24, callsign)
            if public:
                return public
        except OpenSkyAPIError as exc:
            public_error = exc
        try:
            opensky = self._get_vercel_opensky_track(icao24, callsign)
            if opensky:
                return opensky
        except OpenSkyAPIError as exc:
            opensky_error = exc

        history = self._get_history_track(icao24, callsign)
        if history:
            return history
        if public_error:
            reasons = list((public_error.payload or {}).get("reasons", []))
            reasons.append(f"opensky: HTTP {opensky_error.status_code} ({str(opensky_error)[:100]})"
                           if opensky_error else "opensky: no track")
            raise OpenSkyAPIError(str(public_error), status_code=503, payload={"reasons": reasons}) from opensky_error
        if opensky_error:
            raise opensky_error
        return {}

    def _get_vercel_opensky_track(self, icao24, callsign):
        # Recheck the cooldown under the lock so concurrent requests do not
        # all wait out the same outage.
        with self._track_probe_lock:
            if time.monotonic() < self._track_retry_at:
                raise OpenSkyAPIError("OpenSky tracks paused after an outage.", status_code=503)
            try:
                result = self._make_request(
                    "GET", "/tracks/all", params={"icao24": str(icao24).lower(), "time": 0},
                    not_found_value={}, timeout_sec=2, retry=False,
                )
            except OpenSkyAPIError as exc:
                if exc.status_code != 400:  # an invalid request is specific to this aircraft
                    self._track_retry_at = time.monotonic() + OPENSKY_TRACK_COOLDOWN
                raise
            except ValueError as exc:
                self._track_retry_at = time.monotonic() + OPENSKY_TRACK_COOLDOWN
                raise OpenSkyAPIError("OpenSky returned an invalid trace response.", status_code=502) from exc
        path = result.get("path") if isinstance(result, dict) else None
        if not isinstance(path, list) or not path:
            return {}
        if str(result.get("icao24") or icao24).lower() != str(icao24).lower():
            return {}
        if callsign and result.get("callsign") and _callsign(result["callsign"]) != _callsign(callsign):
            return {}
        timestamps = [p[0] for p in path if isinstance(p, list) and p and type(p[0]) in (int, float)]
        now = time.time()
        if not timestamps or not now - MAX_FIX_AGE <= max(timestamps) <= now + 60:
            return {}
        return {**result, "source": "opensky"}

    def _get_history_track(self, icao24, callsign):
        return self._track_history.get(self.session, str(icao24).lower(), callsign)

    def _get_public_track(self, icao24: str, callsign: str = ""):
        try:
            return self._tracks.get(icao24, callsign)
        except TraceUnavailable as exc:
            raise OpenSkyAPIError(str(exc), status_code=503, payload={"reasons": exc.reasons}) from exc

    def _get_local_track(self, icao24, time_sec, callsign):
        params = {
            "icao24": str(icao24).lower(),
            "time": int(time_sec),
        }

        # Some docs mention /tracks, while examples use /tracks/all. Try /tracks/all first.
        opensky_error = None
        for endpoint in ("/tracks/all", "/tracks"):
            try:
                result = self._make_request("GET", endpoint, params=params, not_found_value={})
                if result and result.get("path"):
                    return {**result, "source": "opensky"}
                break
            except OpenSkyAPIError as exc:
                opensky_error = exc
                if endpoint == "/tracks/all" and exc.status_code in (400, 404, 429, 500, 502, 503):
                    continue
                break

        # OpenSky's anonymous tracks endpoint is rate-limited and often empty.
        # For the current flight (time=0) try independent public trace sources.
        if int(time_sec) == 0:
            try:
                fallback = self._get_public_track(icao24, callsign)
                if fallback:
                    return fallback
            except OpenSkyAPIError:
                # A provider failure must remain retryable even when OpenSky
                # answered an empty success rather than an explicit error.
                raise
        if opensky_error:
            raise opensky_error
        return {}
