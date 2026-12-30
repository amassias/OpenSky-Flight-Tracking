import { useSyncExternalStore } from "react";
import type { TrackPoint } from "../../shared/types";

/** Beyond this much time between two recorded points nothing is drawn in between. */
export const REPLAY_GAP_SECONDS = 5 * 60;
export const REPLAY_SPEEDS = [1, 10, 60, 300] as const;
export type ReplaySpeed = (typeof REPLAY_SPEEDS)[number];

export interface ReplaySample {
  time: number;
  /** [latitude, longitude] */
  position: [number, number];
  altitude: number | null;
  heading: number | null;
  onGround: boolean | null;
  /** True when the time falls in a hole of the recording: the position is the last recorded one. */
  inGap: boolean;
}

const usable = (point: TrackPoint) => Number.isFinite(point[0]) && Number.isFinite(point[1]) && Number.isFinite(point[2]);

/** Recorded points in time order, without unusable ones. */
export function replayPoints(path: readonly TrackPoint[] | undefined): TrackPoint[] {
  return (path ?? []).filter(usable).sort((a, b) => a[0] - b[0]);
}

export function replayBounds(points: readonly TrackPoint[]): { start: number; end: number } | null {
  return points.length > 1 ? { start: points[0][0], end: points[points.length - 1][0] } : null;
}

const lerp = (a: number, b: number, f: number) => a + (b - a) * f;

function lerpAngle(a: number, b: number, f: number) {
  const delta = ((b - a + 540) % 360) - 180;
  return (a + delta * f + 360) % 360;
}

/**
 * Where the aircraft was at `time`, interpolated between the two recorded points around it.
 * Across a recording gap it holds the earlier point instead of inventing a path.
 */
export function sampleReplay(points: readonly TrackPoint[], time: number): ReplaySample | null {
  if (points.length === 0) return null;
  const clamped = Math.min(Math.max(time, points[0][0]), points[points.length - 1][0]);
  let low = 0;
  let high = points.length - 1;
  while (high - low > 1) {
    const mid = (low + high) >> 1;
    if (points[mid][0] <= clamped) low = mid; else high = mid;
  }
  const a = points[low];
  const b = points[Math.min(low + 1, points.length - 1)];
  const span = b[0] - a[0];
  if (span <= 0 || clamped >= b[0]) {
    return { time: clamped, position: [b[1], b[2]], altitude: b[3], heading: b[4], onGround: b[5], inGap: false };
  }
  if (span > REPLAY_GAP_SECONDS) {
    return { time: clamped, position: [a[1], a[2]], altitude: a[3], heading: a[4], onGround: a[5], inGap: clamped > a[0] };
  }
  const f = (clamped - a[0]) / span;
  // Cross the antimeridian the short way.
  let longitudeB = b[2];
  if (longitudeB - a[2] > 180) longitudeB -= 360;
  else if (longitudeB - a[2] < -180) longitudeB += 360;
  const longitude = lerp(a[2], longitudeB, f);
  return {
    time: clamped,
    position: [lerp(a[1], b[1], f), ((longitude + 540) % 360) - 180],
    altitude: a[3] != null && b[3] != null ? lerp(a[3], b[3], f) : (a[3] ?? b[3]),
    heading: a[4] != null && b[4] != null ? lerpAngle(a[4], b[4], f) : (a[4] ?? b[4]),
    onGround: f < 0.5 ? a[5] : b[5],
    inGap: false,
  };
}

// Shared by the controls (details panel) and the marker (map).
interface ReplayState { active: boolean; time: number; playing: boolean; speed: ReplaySpeed }
const listeners = new Set<() => void>();
let state: ReplayState = { active: false, time: 0, playing: false, speed: 10 };

function update(patch: Partial<ReplayState>) {
  state = { ...state, ...patch };
  listeners.forEach((listener) => listener());
}

export const startReplay = (time: number, playing = true) => update({ active: true, time, playing });
export const stopReplay = () => update({ active: false, playing: false });
export const setReplayTime = (time: number) => update({ time });
export const setReplayPlaying = (playing: boolean) => update({ playing });
export const setReplaySpeed = (speed: ReplaySpeed) => update({ speed });

export const getReplay = () => state;

const subscribe = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; };

/** The whole replay state, which changes on every frame while it plays. */
export function useReplay(): ReplayState {
  return useSyncExternalStore(subscribe, () => state, () => state);
}

/** Whether a replay is open, for components that must not render at every frame. */
export function useReplayActive(): boolean {
  return useSyncExternalStore(subscribe, () => state.active, () => state.active);
}
