import { afterEach, expect, it, vi } from "vitest";
import { api } from "../../shared/api";
import type { Airport, AirportBoardResponse } from "../../shared/types";
import { boardOf } from "./destinations";

afterEach(() => vi.restoreAllMocks());
const signal = new AbortController().signal;
const nice = { icao: "LFMN", iata: "NCE", city: "Nice", latitude: 43.6, longitude: 7.2, match: "name" } as Airport;
const paris = { icao: "LFPG", iata: "CDG", city: "Paris (Roissy)" };

it("keeps airborne arrivals only, with the route the board observed", async () => {
  vi.spyOn(api, "searchAirports").mockResolvedValue([nice]);
  vi.spyOn(api, "airportBoard").mockResolvedValue({
    departures: [],
    arrivals: [{ icao24: "a", on_ground: false, origin: paris }, { icao24: "b", on_ground: true, origin: paris }, { icao24: "c", on_ground: false, origin: null }],
  } as unknown as AirportBoardResponse);
  const { label, aircraft } = await boardOf("nice", "arrivals", signal);
  expect(label).toBe("Nice");
  expect([...aircraft!.keys()]).toEqual(["a", "c"]);
  expect(aircraft!.get("a")).toEqual({ from: "CDG", fromCity: "Paris", to: "NCE", toCity: "Nice", board: "NCE" });
});
it("tells an unknown place from a board that cannot be read", async () => {
  const search = vi.spyOn(api, "searchAirports").mockResolvedValue([]);
  expect(await boardOf("zz", "arrivals", signal)).toMatchObject({ known: false, aircraft: null });
  search.mockResolvedValue([nice]);
  vi.spyOn(api, "airportBoard").mockRejectedValue(new Error("down"));
  expect(await boardOf("nice", "arrivals", signal)).toMatchObject({ known: true, aircraft: null });
});
