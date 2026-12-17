import { useEffect, useMemo } from "react";
import type { Map as GlMap } from "maplibre-gl";
import type { TrackPoint } from "../../../shared/types";
import { replayPoints, sampleReplay, useReplay } from "../../flights/replay";
import { useMapHandle } from "../mapHandle";
import { useDomMarker } from "../useDomMarker";

/** How to draw the aircraft for one instant of its trace. */
export type ReplayLook = (heading: number, onGround: boolean) => { className: string; html: string };

/** Moves the camera when the position leaves the part of the map no panel covers. */
export type KeepInSight = (map: GlMap, position: [number, number]) => void;

function Marker({ position, look, size, keepInSight }: { position: [number, number]; look: ReturnType<ReplayLook>; size: number; keepInSight: KeepInSight }) {
  const handle = useMapHandle();
  const { markerRef } = useDomMarker({ handle, position, className: `${look.className} replay-marker-wrap`, html: look.html, size, interactive: false, zIndex: 950 });
  useEffect(() => { markerRef.current?.setLngLat([position[1], position[0]]); }, [markerRef, position]);
  useEffect(() => { keepInSight(handle.map, position); }, [handle.map, keepInSight, position]);
  return null;
}

/** The selected aircraft itself, moved to where it was at the replay time. */
export function ReplayMarker({ path, look, size, keepInSight }: { path: TrackPoint[] | undefined; look: ReplayLook; size: number; keepInSight: KeepInSight }) {
  const replay = useReplay();
  const points = useMemo(() => replayPoints(path), [path]);
  if (!replay.active) return null;
  const sample = sampleReplay(points, replay.time);
  return sample ? <Marker position={sample.position} look={look(sample.heading ?? 0, sample.onGround === true)} size={size} keepInSight={keepInSight} /> : null;
}
