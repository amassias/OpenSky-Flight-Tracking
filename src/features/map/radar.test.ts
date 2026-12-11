import { describe, expect, it } from "vitest";
import { latestRadarFrame } from "./radar";

const index = { host: "https://tilecache.rainviewer.com", radar: { past: [{ time: 1000, path: "/v2/radar/old" }, { time: 1600, path: "/v2/radar/new" }] } };

describe("latestRadarFrame", () => {
  it("picks the newest observed frame and builds its tile template", () => {
    expect(latestRadarFrame(index, 1700)).toEqual({ time: 1600, tiles: "https://tilecache.rainviewer.com/v2/radar/new/256/{z}/{x}/{y}/2/1_1.png" });
  });

  it("refuses stale, malformed or non-https responses instead of showing old rain as current", () => {
    expect(latestRadarFrame(index, 1600 + 3601)).toBeNull();
    expect(latestRadarFrame(null, 1700)).toBeNull();
    expect(latestRadarFrame({ host: "http://x", radar: index.radar }, 1700)).toBeNull();
    expect(latestRadarFrame({ host: index.host, radar: { past: [{ time: "1", path: "/p" }, { time: 1600, path: "no-slash" }] } }, 1700)).toBeNull();
  });
});
