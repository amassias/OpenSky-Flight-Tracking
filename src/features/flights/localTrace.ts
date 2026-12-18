import { useEffect, useMemo, useRef, useState } from "react";
import type { LiveAircraft, TrackPoint, TrackResponse } from "../../shared/types";

const MAX_POINTS = 720;

/** Adds a position to the points seen so far; one point per position time. */
export function addFix(points: readonly TrackPoint[], fix: LiveAircraft): TrackPoint[] {
  const time = fix.time_position;
  if (typeof time !== "number" || fix.latitude == null || fix.longitude == null) return points as TrackPoint[];
  if (points.length && points[points.length - 1][0] >= time) return points as TrackPoint[];
  const point: TrackPoint = [time, fix.latitude, fix.longitude, fix.baro_altitude ?? fix.geo_altitude ?? null, fix.true_track ?? null, fix.on_ground ?? false];
  return [...points, point].slice(-MAX_POINTS);
}

/** What this browser has seen of the flight, shaped like a recorded trace. Last resort when no source has one. */
export function localTrace(icao24: string, callsign: string | null | undefined, points: readonly TrackPoint[]): TrackResponse | undefined {
  if (points.length < 2) return undefined;
  return {
    success: true, path_count: points.length,
    track: { icao24, callsign: callsign ?? undefined, startTime: points[0][0], endTime: points[points.length - 1][0], path: [...points], source: "this-browser" },
  };
}

/** Collects the positions of the selected aircraft as they arrive. */
export function useLocalTrace(icao24: string | undefined, callsign: string | null | undefined, fix: LiveAircraft | null): TrackResponse | undefined {
  const [points, setPoints] = useState<TrackPoint[]>([]);
  const owner = useRef<string | undefined>(undefined);
  useEffect(() => {
    if (owner.current !== icao24) { owner.current = icao24; setPoints([]); }
  }, [icao24]);
  useEffect(() => {
    if (!fix || !icao24 || fix.icao24.toLowerCase() !== icao24.toLowerCase()) return;
    setPoints((current) => addFix(owner.current === icao24 ? current : [], fix));
  }, [fix, icao24]);
  return useMemo(() => (icao24 ? localTrace(icao24, callsign, points) : undefined), [icao24, callsign, points]);
}
