import { bench, describe } from "vitest";
import { search } from "./search";
import { buildContext } from "./context";
import { NO_FILTERS } from "../map/mapFilters";
import type { Flight } from "../../shared/types";

const now = 1_798_000_000;
const traffic: Flight[] = Array.from({ length: 10_000 }, (_, i) => ({
  icao24: i.toString(16).padStart(6, "0"), callsign: "AFR" + i,
  latitude: 40 + (i % 100) * .16, longitude: -8 + Math.floor(i / 100) * .28,
  aircraft_type: "A320", airline_name: "Air France", baro_altitude: 9000 + i % 2000, velocity: 200, time_position: now,
}));
describe("Jet with 10,000 aircraft", () => {
  bench("filter and sort near the centre", () => { search({ type: "A320", mode: "find" }, traffic, NO_FILTERS, { latitude: 48, longitude: 5 }); });
  bench("summarize the map for the model", () => { buildContext({ traffic, now }); });
});
