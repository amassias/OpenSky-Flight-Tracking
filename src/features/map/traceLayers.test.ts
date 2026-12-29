import { it, expect } from "vitest";
import { recordedFixes, TRACE_LAYERS } from "./traceLayers";
import type { TrackPoint } from "../../shared/types";

it("marks only recorded positions already revealed, preserving the newest one", () => {
  const path = Array.from({ length: 1001 }, (_, n): TrackPoint => [n, 45, n / 100, null, null, false]);
  const points = recordedFixes(path, 0.5007);
  expect(points?.geometry.coordinates.at(-1)).toEqual([5, 45]);
  expect(points?.geometry.coordinates.length).toBeLessThanOrEqual(256);
  expect(recordedFixes([], 1)).toBeNull();
});

it("keeps a thin dashed estimate separate from the recorded fixes", () => {
  const head = TRACE_LAYERS.find(layer => layer.id === "trace-head");
  expect(head?.type === "line" && head.paint?.["line-width"]).toBeLessThan(2);
  expect(head?.type === "line" && head.paint?.["line-dasharray"]).toBeTruthy();
  expect(TRACE_LAYERS.some(layer => layer.type === "circle")).toBe(true);
});
