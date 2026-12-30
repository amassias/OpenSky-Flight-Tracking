import type { LiveAircraft } from "../../shared/types";
import { emergencyInfo } from "../../shared/utils";

/** One emergency signal this browser has seen on the worldwide feed. */
export interface EmergencyLogEntry {
  icao24: string;
  code: string;
  label: string;
  callsign: string;
  firstSeen: number;
  lastSeen: number;
  latitude: number | null;
  longitude: number | null;
  altitudeM: number | null;
}

export const EMERGENCY_LOG_KEY = "skytrace-emergency-log";
export const EMERGENCY_LOG_WINDOW_SECONDS = 24 * 3600;
export const EMERGENCY_LOG_MAX = 40;
/** A signal not reported for this long counts as over, the next one as a new episode. */
export const EMERGENCY_EPISODE_GAP_SECONDS = 30 * 60;

/**
 * Folds one worldwide snapshot into the log: an aircraft still squawking extends its entry, a
 * new or long-silent one starts another. Entries older than a day are dropped.
 */
export function mergeEmergencyLog(log: readonly EmergencyLogEntry[], states: readonly LiveAircraft[], nowSeconds: number): EmergencyLogEntry[] {
  const next = log.filter((entry) => nowSeconds - entry.lastSeen <= EMERGENCY_LOG_WINDOW_SECONDS).map((entry) => ({ ...entry }));
  for (const aircraft of states) {
    const info = emergencyInfo(aircraft);
    if (!info) continue;
    const seenAt = Math.min(nowSeconds, aircraft.last_contact ?? nowSeconds);
    const open = [...next].reverse().find((entry) => entry.icao24 === aircraft.icao24 && entry.code === info.code && nowSeconds - entry.lastSeen <= EMERGENCY_EPISODE_GAP_SECONDS);
    const position = { latitude: aircraft.latitude ?? null, longitude: aircraft.longitude ?? null, altitudeM: aircraft.baro_altitude ?? aircraft.geo_altitude ?? null };
    if (open) {
      open.lastSeen = Math.max(open.lastSeen, seenAt);
      if (position.latitude != null && position.longitude != null) Object.assign(open, position);
      if (aircraft.callsign) open.callsign = aircraft.callsign.trim();
    } else {
      next.push({ icao24: aircraft.icao24, code: info.code, label: info.label, callsign: (aircraft.callsign ?? "").trim(), firstSeen: seenAt, lastSeen: seenAt, ...position });
    }
  }
  return next.sort((a, b) => b.lastSeen - a.lastSeen).slice(0, EMERGENCY_LOG_MAX);
}

export function readEmergencyLog(): EmergencyLogEntry[] {
  try {
    const parsed = JSON.parse(window.localStorage.getItem(EMERGENCY_LOG_KEY) ?? "[]");
    return Array.isArray(parsed) ? parsed.filter((entry) => entry && typeof entry.icao24 === "string" && typeof entry.lastSeen === "number" && typeof entry.firstSeen === "number" && typeof entry.code === "string") : [];
  } catch { return []; }
}

export function writeEmergencyLog(log: readonly EmergencyLogEntry[]) {
  try { window.localStorage.setItem(EMERGENCY_LOG_KEY, JSON.stringify(log)); } catch { /* the log simply does not persist */ }
}

/** Entries whose signal is no longer on the feed, newest first. */
export function endedEntries(log: readonly EmergencyLogEntry[], current: readonly LiveAircraft[], nowSeconds: number): EmergencyLogEntry[] {
  const active = new Set(current.filter((aircraft) => emergencyInfo(aircraft)).map((aircraft) => aircraft.icao24));
  return log.filter((entry) => !(active.has(entry.icao24) && nowSeconds - entry.lastSeen <= EMERGENCY_EPISODE_GAP_SECONDS));
}
