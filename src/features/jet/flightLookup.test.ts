import { expect, it, vi } from "vitest";
import { api } from "../../shared/api";
import { namedFlight } from "./flightLookup";
import type { Flight, LiveAircraft } from "../../shared/types";
const signal = new AbortController().signal;
it("finds the named flight even when another flight is selected", async () => {
  const flight = { icao24: "aaaaaa", callsign: "AFR123" } as Flight;
  const spy = vi.spyOn(api, "callsignLookup");
  expect(await namedFlight("Où va le vol AF123 ?", [flight], signal)).toBe(flight);
  expect(spy).not.toHaveBeenCalled();
  spy.mockRestore();
});
it("looks outside the visible map only for an explicitly named flight", async () => {
  const spy = vi.spyOn(api, "callsignLookup").mockResolvedValue({ success: true, found: true, aircraft: { icao24: "aaaaaa", callsign: "AFR123" } as LiveAircraft });
  expect(await namedFlight("Quel est le retard du vol AFR123 ?", [], signal)).toMatchObject({ callsign: "AFR123", data_source: "live-nearby" });
  expect(await namedFlight("Pourquoi les A320 volent ?", [], signal)).toBeNull();
  expect(spy).toHaveBeenCalledTimes(1);
  spy.mockRestore();
});

it.each(["AF123 est-il en retard ?", "Where is BA123?", "Quelle est la vitesse du vol U21234 ?", "Gate for flight 5O387?"])("resolves a flight code in %s", async question => {
  const { flightAsked } = await import("./flightLookup");
  expect(flightAsked(question)).toMatch(/^[A-Z0-9]+$/);
});
it.each(["Combien de sièges dans un A320 ?", "Show the A380", "Qu'est-ce qu'un CRJ900 ?"])("does not mistake an aircraft type for a flight in %s", async question => {
  const { flightAsked } = await import("./flightLookup");
  expect(flightAsked(question)).toBeUndefined();
});

it("recognizes an explicit unavailable callsign with five digits", async () => {
  const { flightAsked } = await import("./flightLookup");
  expect(flightAsked("Open flight ZZZ99999")).toBe("ZZZ99999");
});
