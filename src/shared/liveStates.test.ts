import { describe, expect, it } from "vitest";
import { cleanStates } from "./liveStates";

describe("live states", () => {
  const state = (callsign: string | null, more = {}) => ({ callsign: callsign as string, registration: null, aircraft_type: null, ...more });
  it("reads an unset callsign as none", () => {
    expect(cleanStates([state("@@@@@@@@"), state("........"), state("AFR12@@@"), state("UNIDENT")]).map((item) => item.callsign)).toEqual(["", "", "AFR12", ""]);
  });
  it("leaves a real callsign and a missing one alone, without copying", () => {
    const states = [state("AFR123"), state(null), state("F-HREU")];
    cleanStates(states).forEach((item, index) => expect(item).toBe(states[index]));
  });
  it("drops airport vehicles", () => {
    expect(cleanStates([state("TEST", { aircraft_type: "GND", registration: "GND" }), state("TWR", { registration: "TWR" }), state("N1")])).toHaveLength(1);
  });
});
