import { expect, it } from "vitest";
import { tripDraft } from "./tripDraft";

it("starts from the available flight fields and keeps the date blank", () => {
  const draft = tripDraft({ departure_airport: "LFPG", arrival_airport: null, route_source: "callsign", airline_code: "AFR", aircraft_type: "A320" });
  expect(Object.fromEntries(draft)).toEqual({ from: "LFPG", airline: "AFR", type: "A320", usual: "1" });
});
