import { distanceKm } from "../../shared/utils";

/** Which side of the cabin the sun is on, along the direct route. All of it is an estimate. */
export interface Point { latitude: number; longitude: number }
export type Side = "left" | "right";
export interface SunEvent { type: "sunrise" | "sunset"; side: Side | "ahead" | "behind"; at: number }
export interface FlightSun {
  durationMs: number;
  /** Shares of the whole flight, from 0 to 1. */
  daylight: number;
  left: number;
  right: number;
  events: SunEvent[];
}
export type SunVerdict = { kind: "night" } | { kind: "nose" } | { kind: "side"; side: Side; percent: number };

const RAD = Math.PI / 180;
const HORIZON = -0.833;
/** Within this many degrees of the nose or tail, the sun favours neither side. */
const DEAD_AHEAD = 15;
const STEPS = 120;
const CRUISE_KMH = 800;
/** Taxi, climb and approach on top of the cruise time. */
const GROUND_MINUTES = 30;

/** Azimuth clockwise from north and elevation, in degrees (suncalc's low-precision formulas). */
export function sunPosition(latitude: number, longitude: number, at: number): { azimuth: number; elevation: number } {
  const days = at / 86_400_000 - 10_957.5;
  const anomaly = RAD * (357.5291 + 0.98560028 * days);
  const center = RAD * (1.9148 * Math.sin(anomaly) + 0.02 * Math.sin(2 * anomaly) + 0.0003 * Math.sin(3 * anomaly));
  const ecliptic = anomaly + center + RAD * 102.9372 + Math.PI;
  const obliquity = RAD * 23.4397;
  const declination = Math.asin(Math.sin(ecliptic) * Math.sin(obliquity));
  const rightAscension = Math.atan2(Math.sin(ecliptic) * Math.cos(obliquity), Math.cos(ecliptic));
  const hourAngle = RAD * (280.16 + 360.9856235 * days) + RAD * longitude - rightAscension;
  const phi = RAD * latitude;
  const elevation = Math.asin(Math.sin(phi) * Math.sin(declination) + Math.cos(phi) * Math.cos(declination) * Math.cos(hourAngle));
  const fromSouth = Math.atan2(Math.sin(hourAngle), Math.cos(hourAngle) * Math.sin(phi) - Math.tan(declination) * Math.cos(phi));
  return { azimuth: (fromSouth / RAD + 540) % 360, elevation: elevation / RAD };
}

function vector({ latitude, longitude }: Point): [number, number, number] {
  const phi = latitude * RAD, lambda = longitude * RAD;
  return [Math.cos(phi) * Math.cos(lambda), Math.cos(phi) * Math.sin(lambda), Math.sin(phi)];
}

/** Point a fraction of the way along the great circle. */
function along(from: Point, to: Point, fraction: number): Point {
  const a = vector(from), b = vector(to);
  const angle = Math.acos(Math.max(-1, Math.min(1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2])));
  if (angle < 1e-6) return from;
  const wa = Math.sin((1 - fraction) * angle) / Math.sin(angle);
  const wb = Math.sin(fraction * angle) / Math.sin(angle);
  const [x, y, z] = [0, 1, 2].map((i) => wa * a[i] + wb * b[i]);
  return { latitude: Math.atan2(z, Math.hypot(x, y)) / RAD, longitude: Math.atan2(y, x) / RAD };
}

function course(from: Point, to: Point): number {
  const delta = (to.longitude - from.longitude) * RAD;
  const y = Math.sin(delta) * Math.cos(to.latitude * RAD);
  const x = Math.cos(from.latitude * RAD) * Math.sin(to.latitude * RAD) - Math.sin(from.latitude * RAD) * Math.cos(to.latitude * RAD) * Math.cos(delta);
  return (Math.atan2(y, x) / RAD + 360) % 360;
}

function sideOf(relative: number): SunEvent["side"] {
  if (relative <= DEAD_AHEAD || relative >= 360 - DEAD_AHEAD) return "ahead";
  if (Math.abs(relative - 180) <= DEAD_AHEAD) return "behind";
  return relative < 180 ? "right" : "left";
}

export function flightDuration(from: Point, to: Point): number {
  const km = distanceKm([from.latitude, from.longitude], [to.latitude, to.longitude]);
  return (km / CRUISE_KMH * 60 + GROUND_MINUTES) * 60_000;
}

export function flightSun(from: Point, to: Point, departure: number, durationMs = flightDuration(from, to)): FlightSun {
  const events: SunEvent[] = [];
  let daylight = 0, left = 0, right = 0;
  let wasUp: boolean | null = null;
  for (let step = 0; step < STEPS; step += 1) {
    const fraction = (step + 0.5) / STEPS;
    const here = along(from, to, fraction);
    const time = departure + fraction * durationMs;
    const sun = sunPosition(here.latitude, here.longitude, time);
    const up = sun.elevation > HORIZON;
    const side = sideOf((sun.azimuth - course(here, to) + 360) % 360);
    if (wasUp !== null && up !== wasUp) events.push({ type: up ? "sunrise" : "sunset", side, at: time });
    wasUp = up;
    if (!up) continue;
    daylight += 1;
    if (side === "left") left += 1;
    if (side === "right") right += 1;
  }
  return { durationMs, daylight: daylight / STEPS, left: left / STEPS, right: right / STEPS, events };
}

export function sunVerdict(sun: FlightSun): SunVerdict {
  if (sun.daylight === 0) return { kind: "night" };
  const side: Side = sun.right >= sun.left ? "right" : "left";
  if (sun[side] < 0.1) return { kind: "nose" };
  return { kind: "side", side, percent: Math.round(sun[side] * 10) * 10 };
}

/** UTC time of a `datetime-local` value read in an IANA zone (UTC when the zone is unknown). */
export function zonedTimeToUtc(local: string, timeZone?: string): number | null {
  const wall = /^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(local) ? Date.parse(`${local}:00Z`) : Number.NaN;
  if (!Number.isFinite(wall)) return null;
  if (!timeZone) return wall;
  const format = new Intl.DateTimeFormat("en-US", { timeZone, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" });
  const offset = (at: number) => {
    const part = Object.fromEntries(format.formatToParts(at).map(({ type, value }) => [type, Number(value)]));
    return Date.UTC(part.year, part.month - 1, part.day, part.hour, part.minute, part.second) - at;
  };
  // The second pass settles times close to a clock change.
  return wall - offset(wall - offset(wall));
}
