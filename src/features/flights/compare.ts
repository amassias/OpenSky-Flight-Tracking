import { useSyncExternalStore } from "react";
import type { TrackPoint } from "../../shared/types";

/** One flight's altitude against minutes since its first altitude fix. */
export interface CompareSeries {
  icao24: string;
  label: string;
  /** [minutes since the first altitude fix, altitude in metres] */
  points: Array<[number, number]>;
}

const MAX_POINTS = 400;

export function compareSeries(icao24: string, label: string, path: readonly TrackPoint[]): CompareSeries | null {
  const fixes = path.filter((point) => point[3] != null && Number.isFinite(point[3]) && Number.isFinite(point[0]));
  if (fixes.length < 2) return null;
  const start = fixes[0][0];
  const step = Math.max(1, Math.ceil(fixes.length / MAX_POINTS));
  const points = fixes.filter((_, index) => index % step === 0 || index === fixes.length - 1).map((point): [number, number] => [(point[0] - start) / 60, point[3] as number]);
  return { icao24, label, points };
}

/** Both series on one frame: the longer duration and the higher altitude, with a little headroom. */
export function compareBounds(a: CompareSeries, b: CompareSeries) {
  const all = [...a.points, ...b.points];
  return {
    minutes: Math.max(1, ...all.map((point) => point[0])),
    altitude: Math.max(1000, ...all.map((point) => point[1])) * 1.05,
  };
}

let pinned: CompareSeries | null = null;
const listeners = new Set<() => void>();
export const pinForComparison = (series: CompareSeries | null) => { pinned = series; listeners.forEach((listener) => listener()); };
export const usePinnedComparison = () => useSyncExternalStore((listener) => { listeners.add(listener); return () => { listeners.delete(listener); }; }, () => pinned, () => pinned);
