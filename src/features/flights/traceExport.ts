import type { TrackPoint, TrackResponse } from "../../shared/types";

/** Altitudes in a trace are metres above mean sea level, as OpenSky reports them. */

export type TraceFormat = "gpx" | "csv";

function recorded(response: TrackResponse | undefined): TrackPoint[] {
  return (response?.track.path ?? []).filter((point) => Number.isFinite(point[0]) && Number.isFinite(point[1]) && Number.isFinite(point[2]));
}

function escapeXml(value: string): string {
  return value.replace(/[<>&"']/g, (char) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", '"': "&quot;", "'": "&apos;" })[char] as string);
}

const iso = (seconds: number) => new Date(seconds * 1000).toISOString().replace(".000Z", "Z");

export function traceToGpx(response: TrackResponse | undefined, name: string): string {
  const points = recorded(response);
  const source = response?.track.source ? `Source: ${response.track.source}. ` : "";
  const segment = points.map((point) => {
    const elevation = point[3] != null && Number.isFinite(point[3]) ? `<ele>${point[3]}</ele>` : "";
    return `      <trkpt lat="${point[1]}" lon="${point[2]}">${elevation}<time>${iso(point[0])}</time></trkpt>`;
  }).join("\n");
  return `<?xml version="1.0" encoding="UTF-8"?>
<gpx version="1.1" creator="SkyTrace" xmlns="http://www.topografix.com/GPX/1/1">
  <metadata><desc>${escapeXml(`${source}Recorded observations only; no estimated positions. Altitudes in metres.`)}</desc></metadata>
  <trk>
    <name>${escapeXml(name)}</name>
    <trkseg>
${segment}
    </trkseg>
  </trk>
</gpx>
`;
}

export function traceToCsv(response: TrackResponse | undefined): string {
  const rows = recorded(response).map((point) => [
    iso(point[0]), point[1], point[2], point[3] ?? "", point[4] ?? "", point[5] == null ? "" : point[5] ? "true" : "false",
  ].join(","));
  return ["time_utc,latitude,longitude,altitude_m,heading_deg,on_ground", ...rows].join("\n") + "\n";
}

export function traceFileName(name: string, format: TraceFormat): string {
  const slug = name.trim().replace(/[^A-Za-z0-9_-]+/g, "-").replace(/^-+|-+$/g, "") || "flight";
  return `skytrace-${slug}.${format}`;
}

export function hasExportableTrace(response: TrackResponse | undefined): boolean {
  return recorded(response).length > 1;
}
