import { describe, expect, it } from "vitest";
import type { LiveAircraft } from "../../shared/types";
import { EMERGENCY_EPISODE_GAP_SECONDS, EMERGENCY_LOG_WINDOW_SECONDS, endedEntries, mergeEmergencyLog } from "./emergencyLog";

const plane = (patch: Partial<LiveAircraft> = {}) => ({ icao24: "abc123", callsign: "AFR1 ", squawk: "7700", latitude: 48, longitude: 2, baro_altitude: 9000, ...patch }) as LiveAircraft;

describe("mergeEmergencyLog", () => {
  it("records an emergency once and extends it while the signal continues", () => {
    let log = mergeEmergencyLog([], [plane()], 1000);
    log = mergeEmergencyLog(log, [plane({ latitude: 49 })], 1100);
    expect(log).toHaveLength(1);
    expect(log[0]).toMatchObject({ callsign: "AFR1", code: "7700", firstSeen: 1000, lastSeen: 1100, latitude: 49 });
  });

  it("starts a new episode after a long silence and keeps the old one", () => {
    let log = mergeEmergencyLog([], [plane()], 1000);
    log = mergeEmergencyLog(log, [plane()], 1000 + EMERGENCY_EPISODE_GAP_SECONDS + 1);
    expect(log).toHaveLength(2);
  });

  it("ignores aircraft without an emergency and drops entries older than a day", () => {
    let log = mergeEmergencyLog([], [plane(), plane({ icao24: "def", squawk: "1200" })], 1000);
    expect(log.map((entry) => entry.icao24)).toEqual(["abc123"]);
    log = mergeEmergencyLog(log, [], 1000 + EMERGENCY_LOG_WINDOW_SECONDS + 1);
    expect(log).toEqual([]);
  });
});

describe("endedEntries", () => {
  it("leaves out the signals still on the feed", () => {
    const log = mergeEmergencyLog([], [plane(), plane({ icao24: "zzz999" })], 1000);
    expect(endedEntries(log, [plane()], 1010).map((entry) => entry.icao24)).toEqual(["zzz999"]);
  });
});
