import { useEffect, useMemo } from "react";
import type { TrackPoint } from "../../../shared/types";
import { replayPoints, sampleReplay } from "../../flights/replay";
import { useScrub } from "../../flights/scrub";
import { useMapHandle } from "../mapHandle";
import { useDomMarker } from "../useDomMarker";

function Dot({ position }: { position: [number, number] }) {
  const handle = useMapHandle();
  const { markerRef } = useDomMarker({ handle, position, className: "scrub-marker-wrap", html: '<span class="scrub-marker"></span>', size: 16, interactive: false, zIndex: 940 });
  useEffect(() => { markerRef.current?.setLngLat([position[1], position[0]]); }, [markerRef, position]);
  return null;
}

/** Where the aircraft was at the point of the altitude chart under the pointer. */
export function ScrubMarker({ path }: { path: TrackPoint[] | undefined }) {
  const time = useScrub();
  const points = useMemo(() => replayPoints(path), [path]);
  const sample = time == null ? null : sampleReplay(points, time);
  return sample ? <Dot position={sample.position} /> : null;
}
