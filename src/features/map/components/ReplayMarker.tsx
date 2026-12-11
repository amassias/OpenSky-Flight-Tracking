import { useEffect, useMemo } from "react";
import type { TrackPoint } from "../../../shared/types";
import { replayPoints, sampleReplay, useReplay } from "../../flights/replay";
import { useMapHandle } from "../mapHandle";
import { useDomMarker } from "../useDomMarker";

function Marker({ position, heading }: { position: [number, number]; heading: number | null }) {
  const handle = useMapHandle();
  const html = `<span class="replay-dot" style="transform:rotate(${(heading ?? 0) - 90}deg)"><svg viewBox="0 0 20 20" aria-hidden="true"><circle cx="10" cy="10" r="7" fill="none" stroke="currentColor" stroke-width="2"/><path d="m8 6 6 4-6 4" fill="currentColor"/></svg></span>`;
  useDomMarker({ handle, position, className: "replay-marker-wrap", html, size: 28, interactive: false, zIndex: 950 });
  // Keep the replay in sight while it plays.
  const { map } = handle;
  useEffect(() => {
    const point = map.project([position[1], position[0]]);
    const { width, height } = map.getCanvas().getBoundingClientRect();
    const margin = 60;
    if (point.x < margin || point.y < margin || point.x > width - margin || point.y > height - margin) map.easeTo({ center: [position[1], position[0]], duration: 400 });
  }, [map, position]);
  return null;
}

/** The aircraft as it was at the replay time, drawn only while a replay is running. */
export function ReplayMarker({ path }: { path: TrackPoint[] | undefined }) {
  const replay = useReplay();
  const points = useMemo(() => replayPoints(path), [path]);
  if (!replay.active) return null;
  const sample = sampleReplay(points, replay.time);
  return sample ? <Marker position={sample.position} heading={sample.heading} /> : null;
}
