import { useEffect } from "react";
import { onFrameRequest } from "../mapCommands";
import { useMapHandle } from "../mapHandle";

/** Answers `requestFrame`: moves the camera so every requested point is in view. */
const prefersReducedMotion = () => window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;

export function FrameListener() {
  const { map, gl } = useMapHandle();
  useEffect(() => onFrameRequest(({ points }) => {
    if (!points.length) return;
    const bounds = points.reduce((box, [latitude, longitude]) => box.extend([longitude, latitude]), new gl.LngLatBounds([points[0][1], points[0][0]], [points[0][1], points[0][0]]));
    map.fitBounds(bounds, { padding: 90, maxZoom: 10, duration: prefersReducedMotion() ? 0 : 700 });
  }), [map, gl]);
  return null;
}
