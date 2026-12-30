import { expect, it } from "vitest";
import { buildContext, wanted } from "./context";
import { flightCard } from "./flightCard";
import type { Airport, Flight, TrackPoint } from "../../shared/types";

const now = 1_800_000_000;
const airport = (icao: string, iata: string, city: string, latitude: number, longitude: number) =>
  [icao, { icao, iata, city, name: city + " Airport", latitude, longitude } as Airport] as const;
const airports = new Map([airport("EDDH", "HAM", "Hamburg", 53.63, 10), airport("LEMD", "MAD", "Madrid", 40.47, -3.56)]);
const flight: Flight = {
  icao24: "344449", callsign: "IBE1234", airline_name: "Iberia", aircraft_type: "A320", departure_airport: "EDDH",
  arrival_airport: "LEMD", route_source: "flightaware", latitude: 49, longitude: 2.5, velocity: 233,
  baro_altitude: 11278, vertical_rate: 0, time_position: now,
};

it("describes the open flight in words the model can use", () => {
  const context = buildContext({ flight, card: flightCard(flight, airports, now), airports, traffic: [flight], now });
  expect(context.flight).toMatchObject({
    flightNumber: "IB1234", airline: "Iberia", from: "Hamburg (HAM)", to: "Madrid (MAD)",
    route: "confirmed", phase: "level", altitudeFt: 37001, speedKmh: 839, position: "current",
  });
  expect(context.flight?.minutesLeft).toBeGreaterThan(30);
});

it("says when a route is unconfirmed or a position late", () => {
  const old = { ...flight, route_source: "callsign" as const, time_position: now - 600 };
  const context = buildContext({ flight: old, card: flightCard(old, airports, now), airports, traffic: [], now });
  expect(context.flight).toMatchObject({ route: "usual, unconfirmed", position: "last known, late" });
  expect(context.flight?.minutesLeft).toBeUndefined();
});

it("never calls a route confirmed without a source that confirms it", () => {
  const bare = { ...flight, route_source: undefined };
  expect(buildContext({ flight: bare, card: flightCard(bare, airports, now), airports, traffic: [], now }).flight?.route).toBe("unconfirmed");
  const none = { icao24: "x", callsign: "X" };
  const context = buildContext({ flight: none, card: flightCard(none, airports, now), airports, traffic: [], now });
  expect(context.flight?.route).toBe("unknown");
  expect(context.flight?.position).toBeUndefined();
});

it("names an aircraft that has no callsign", () => {
  const context = buildContext({ traffic: [{ icao24: "abc", callsign: "", registration: "F-GKXA", baro_altitude: 800 }], now });
  expect(context.map.highest).toBe("F-GKXA 2625 ft");
});

it("names airports by what people call them", () => {
  const lyon = new Map([["LFLL", { icao: "LFLL", iata: "LYS", name: "Lyon-Saint-Exupery Airport", city: "Colombier-Saugnieu, Rhône" } as Airport],
    ["KJFK", { icao: "KJFK", iata: "JFK", name: "John F. Kennedy International Airport", city: "New York" } as Airport]]);
  const trip = { ...flight, departure_airport: "LFLL", arrival_airport: "KJFK" };
  expect(buildContext({ flight: trip, card: null, airports: lyon, traffic: [], now }).flight).toMatchObject({
    from: "Lyon-Saint-Exupery, Colombier-Saugnieu (LYS)", to: "John F. Kennedy International, New York (JFK)",
  });
});

it("sums up the map", () => {
  const context = buildContext({
    traffic: [flight, { ...flight, icao24: "b", callsign: "AFR1", airline_name: "Air France", baro_altitude: 12000, velocity: 100, squawk: "7700" }],
    now,
  });
  expect(context.map).toMatchObject({
    aircraft: 2, highest: "AFR1 39370 ft", fastest: "IBE1234 839 km/h", airlines: ["Iberia 1", "Air France 1"],
  });
  expect(context.map.emergenciesInView).toHaveLength(1);
});

it("gives the open airport its weather and next movements", () => {
  const lys = { icao: "LFLL", iata: "LYS", name: "Lyon-Saint-Exupery", city: "Lyon" } as Airport;
  const row = { callsign: "EZY12", airline_name: "easyJet", phase: "approach", origin: { iata: "LIS", city: "Lisbon" }, destination: null, eta: now + 600 };
  const context = buildContext({
    traffic: [], now, airport: lys,
    conditions: { weather: { flight_category: "VFR", temperature_c: 9, wind_dir: 330, wind_kt: 8, observed_at: now - 1200, cover: "BKN", clouds: [{ cover: "BKN", base_ft: 3000 }] }, favoured_runways: ["35L"], delays: null } as never,
    board: { arrivals: Array.from({ length: 9 }, () => row), departures: [] } as never,
  });
  expect(context.airport).toMatchObject({
    code: "LYS", name: "Lyon-Saint-Exupery", weather: { category: "VFR", temperatureC: 9, clouds: "mostly cloudy, lowest at 3000 ft", windKt: 8, minutesAgo: 20 },
    runways: ["35L"],
  });
  expect(context.airport?.arrivals).toHaveLength(5);
  expect(context.airport?.arrivals?.[0]).toBe("EZY12 easyJet from Lisbon, approach, estimated in 10 min");
});

it("gives the timetable in the airport's own time", () => {
  const plane = {
    provider: "FlightAware", ident_iata: "V72038", airline_name: "Volotea", destination: { city: "Prague" }, origin: { city: "Lyon" },
    scheduled_out: "2026-12-26T05:00:00Z", estimated_out: "2026-12-26T05:20:00Z", terminal_orig: "1", gate_orig: "B4",
  };
  const schedule = { available: true, flights: [plane, { ...plane, ident_iata: "V71", cancelled: true, estimated_out: null }, { ...plane, ident_iata: "V70", actual_out: "2026-12-26T05:01:00Z" }] };
  const context = buildContext({
    traffic: [], now, airport: { icao: "LFLL", timezone: "Europe/Paris" } as Airport, schedules: { departure: schedule as never },
  });
  expect(context.airport?.departures).toEqual([
    "V72038 Volotea to Prague at 06:20 instead of 06:00, terminal 1, gate B4",
    "V71 Volotea to Prague at 06:00, cancelled",
  ]);
  expect(context.airport?.boardNote).toContain("local time");
});

it("leaves out ground signals with neither an airline nor a destination", () => {
  const vehicle = { callsign: "SECU9", phase: "taxiing", origin: null, destination: null };
  const plane = { callsign: "EZY12", airline_name: "easyJet", phase: "taxiing", origin: null, destination: null };
  const context = buildContext({
    traffic: [], now, airport: { icao: "LFLL" } as Airport,
    board: { arrivals: [], departures: [vehicle, plane] } as never,
  });
  expect(context.airport?.departures).toEqual(["EZY12 easyJet, taxiing"]);
});

it("stays within what the Worker accepts", () => {
  const long = "x".repeat(400);
  const path = Array.from({ length: 40 }, (_, i) => [now + i, 1, 1, 1000 + i, 0, false] as TrackPoint);
  const row = { callsign: long, airline_name: long, phase: "approach", origin: null, destination: null };
  const context = buildContext({
    flight, card: flightCard(flight, airports, now), airports, traffic: [flight], now, path,
    airport: { icao: "LFLL", iata: "LYS", name: long } as Airport,
    board: { arrivals: [row, row, row, row, row], departures: [row, row, row, row, row] } as never,
  });
  expect(JSON.stringify(context).length).toBeLessThanOrEqual(2800);
  expect(context.flight?.airline).toBe("Iberia");
});

it("fetches airport data only when the question is about it", () => {
  expect(wanted("Quel temps fait-il ?")).toEqual({ conditions: true, board: [] });
  expect(wanted("What are the next departures?")).toEqual({ conditions: false, board: ["departure"] });
  expect(wanted("Des retards aujourd'hui ?")).toEqual({ conditions: true, board: ["departure", "arrival"] });
  expect(wanted("Quelle température fait-il ?").conditions).toBe(true);
  expect(wanted("Is it windy?").conditions).toBe(true);
  expect(wanted("Qui atterrit ensuite ?").board).toEqual(["arrival"]);
  expect(wanted("Which planes are landing soon?").board).toEqual(["arrival"]);
  expect(wanted("When are planes landing at Heathrow tomorrow?").board).toEqual(["arrival"]);
  // The world's traffic answers this one: no paid timetable.
  expect(wanted("avions qui partent de Beyrouth").board).toEqual([]);
  expect(wanted("Combien de temps dure un Paris New York ?")).toEqual({ conditions: false, board: [] });
  expect(wanted("Pourquoi les avions laissent des traînées ?")).toEqual({ conditions: false, board: [] });
});

it("reports replay and the current filter state without exporting the operator index",()=>{
 const screen={mode:"replay",available:true,filters:2,country:"FR",weather:["radar"]};
 const data=buildContext({traffic:[flight],now,screen});
 expect(data.map).toMatchObject(screen);
 expect(JSON.stringify(data).length).toBeLessThanOrEqual(2800);
});

it("only gives Jet gates and delays for matching flight operations", () => {
  const details = { provider: "FlightAware", ident: flight.callsign, gate_dest: "B5", arrival_delay: 600,
    actual_out: new Date((now - 3600) * 1000).toISOString() };
  const read = (ident: string) => buildContext({
    flight: { ...flight, flightaware: { ...details, ident } }, traffic: [], now,
  }).flight?.operations;
  expect(read(flight.callsign)).toMatchObject({ arrivalGate: "B5", arrivalDelaySeconds: 600 });
  expect(read("OTHER")).toBeUndefined();
});
