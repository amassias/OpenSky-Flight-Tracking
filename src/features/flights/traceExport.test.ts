import { describe, expect, it } from "vitest";
import type { TrackResponse } from "../../shared/types";
import { hasExportableTrace, traceFileName, traceToCsv, traceToGpx } from "./traceExport";

const response = {
  success: true,
  path_count: 3,
  track: {
    source: "TheAirTraffic",
    path: [[1760000000, 48.5, 2.1, 1000, 90, false], [1760000060, 48.6, 2.2, null, null, null], [Number.NaN, 1, 1, 1, 1, true]],
  },
} as unknown as TrackResponse;

describe("trace export", () => {
  it("writes recorded points to GPX with UTC times and escapes the name", () => {
    const gpx = traceToGpx(response, "AF<1>&2");
    expect(gpx).toContain("<name>AF&lt;1&gt;&amp;2</name>");
    expect(gpx).toContain('<trkpt lat="48.5" lon="2.1"><ele>1000</ele><time>2025-10-09T08:53:20Z</time></trkpt>');
    expect(gpx).toContain('<trkpt lat="48.6" lon="2.2"><time>');
    expect(gpx.match(/<trkpt /g)).toHaveLength(2);
    expect(gpx).toContain("TheAirTraffic");
  });

  it("writes CSV rows and keeps missing values empty", () => {
    expect(traceToCsv(response).trim().split("\n")).toEqual([
      "time_utc,latitude,longitude,altitude_m,heading_deg,on_ground",
      "2025-10-09T08:53:20Z,48.5,2.1,1000,90,false",
      "2025-10-09T08:54:20Z,48.6,2.2,,,",
    ]);
  });

  it("names files safely and detects an empty trace", () => {
    expect(traceFileName("AF 1234/x", "gpx")).toBe("skytrace-AF-1234-x.gpx");
    expect(traceFileName("", "csv")).toBe("skytrace-flight.csv");
    expect(hasExportableTrace(undefined)).toBe(false);
    expect(hasExportableTrace(response)).toBe(true);
  });
});
