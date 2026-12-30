import { operatorCode } from "./aircraftIdentity";
import type { DegradedReason, LiveAircraft, LiveFlightsResponse } from "./types";

interface SnapshotBody {
  success?: boolean;
  time?: unknown;
  provider?: string;
  degraded?: boolean;
  notice?: string;
  refresh_after_seconds?: number;
  age_seconds?: number;
  degraded_reason?: DegradedReason;
  fields?: unknown;
  /** One row per aircraft, or `columns`: one list per field, which is what the app asks for. */
  aircraft?: unknown;
  columns?: unknown;
  airline_names?: Record<string, unknown>;
}

const finiteNumber = (value: unknown) => typeof value === "number" && Number.isFinite(value) ? value : null;
const text = (value: unknown) => typeof value === "string" ? value : null;

export async function decodeGlobalSnapshot(body: SnapshotBody | null): Promise<LiveFlightsResponse | null> {
  if (!body || body.success === false || !Array.isArray(body.fields)) return null;
  const position = new Map(body.fields.map((name, index) => [name, index]));
  if (!["icao24", "latitude", "longitude"].every(field => position.has(field))) return null;
  const columns = Array.isArray(body.columns) && body.columns.every(Array.isArray) ? body.columns as unknown[][] : null;
  const rows = Array.isArray(body.aircraft) ? body.aircraft as unknown[] : null;
  const total = columns ? columns[position.get("icao24")!]?.length ?? 0 : rows?.length;
  if (total == null) return null;
  const timestamp = finiteNumber(body.time);
  const time = timestamp != null && timestamp > 0 && timestamp <= 8.64e12 ? timestamp : null;
  const states: LiveAircraft[] = [];
  const unnamedOperators = new Map<LiveAircraft, string>();
  for (let index = 0; index < total; index++) {
    const row = rows?.[index];
    if (!columns && !Array.isArray(row)) continue;
    const at = (field: string): unknown => columns ? columns[position.get(field) ?? -1]?.[index] : (row as unknown[])[position.get(field) ?? -1];
    const icao24 = text(at("icao24"));
    const latitude = finiteNumber(at("latitude"));
    const longitude = finiteNumber(at("longitude"));
    if (!icao24 || !/^[\da-f]{6}$/i.test(icao24) || latitude == null || Math.abs(latitude) > 90 || longitude == null || Math.abs(longitude) > 180) continue;
    const callsign = text(at("callsign")) ?? "";
    const operator = operatorCode({ callsign });
    const reportedName = text(body.airline_names?.[operator])?.trim();
    const airlineName = reportedName && reportedName.toLowerCase() !== "unidentified operator" ? reportedName : undefined;
    const fixAge = finiteNumber(at("fix_age"));
    const ground = at("on_ground");
    const aircraft: LiveAircraft = {
      icao24: icao24.toLowerCase(), callsign, latitude, longitude,
      airline_name: airlineName,
      baro_altitude: finiteNumber(at("baro_altitude")), geo_altitude: finiteNumber(at("geo_altitude")),
      velocity: finiteNumber(at("velocity")), true_track: finiteNumber(at("true_track")), vertical_rate: finiteNumber(at("vertical_rate")),
      on_ground: ground === 1 || ground === true ? true : ground === 0 || ground === false ? false : null,
      squawk: text(at("squawk")), category: finiteNumber(at("category")),
      time_position: time != null && fixAge != null && fixAge >= 0 && fixAge <= time ? time - fixAge : null,
      aircraft_type: text(at("aircraft_type")) ?? undefined,
      data_source: "opensky",
    };
    states.push(aircraft);
    if (operator && !airlineName) unnamedOperators.set(aircraft, operator);
  }
  if (total && !states.length) return null;
  // The server names every operator it knows, from this same catalogue: only an older
  // snapshot, without a name table, needs the 55 kB download.
  if (unnamedOperators.size && !body.airline_names) {
    const catalogue = await import("./airlineNames").then(module => module.default, () => null);
    for (const [aircraft, operator] of unnamedOperators) aircraft.airline_name = catalogue?.[operator];
  }
  return {
    success: true, time, time_iso: time == null ? null : new Date(time * 1000).toISOString(), count: states.length, states,
    provider: body.provider, degraded: body.degraded, notice: body.notice, refresh_after_seconds: body.refresh_after_seconds,
    age_seconds: body.age_seconds, degraded_reason: body.degraded_reason,
  };
}
