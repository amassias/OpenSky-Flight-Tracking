import { operatorCode } from "../../shared/aircraftIdentity";
import type { Flight } from "../../shared/types";

/** Operating airline (ICAO callsign prefix) to its aeroLOPA page. Every page was opened on 13 December 2026. */
const AIRLINE_PAGES: Readonly<Record<string, string>> = {
  AFR: "af", HOP: "af", EZY: "u2", EJU: "u2", EZS: "u2", RYR: "fr", SWA: "wn", UAL: "ua", DAL: "dl", AAL: "aa", BAW: "ba", DLH: "lh",
  KLM: "kl", TRA: "hv", TVF: "to", VLG: "vy", WZZ: "w6", ACA: "ac", UAE: "ek", QTR: "qr", THY: "tk", IBE: "ib", SWR: "lx",
  EIN: "ei", TAP: "tp", AUA: "os", BEL: "sn", SAS: "sk", FIN: "ay", ITY: "az", ETD: "ey", SIA: "sq", CPA: "cx", JAL: "jl",
  ANA: "nh", QFA: "qf", ANZ: "nz", ETH: "et", SVA: "sv", ELY: "ly", RAM: "at", AEE: "a3", LOT: "lo", ICE: "fi", NAX: "dy",
  JBU: "b6", ASA: "as",
};

/**
 * Verified aircraft pages: path, seats, and the version name when the type has several. Multiple
 * entries are distinct configurations of the same type. The Air France pages were opened on 17
 * December 2026; aeroLOPA lists the HOP Embraers with them.
 */
const HOP_EMBRAERS = {
  E170: [["af-e70", 76]], E190: [["af-e90-1", 100], ["af-e90-2", 110]],
} as const;
const AIRCRAFT_PAGES: Readonly<Record<string, readonly (readonly [string, number, string?])[]>> = {
  "AFR:A359": [["af-359-1", 324], ["af-359-2", 292], ["af-359-3", 290]],
  "AFR:A320": [["af-a320-euro", 174, "Euro"], ["af-a320-metro", 178, "Métro"]],
  "AFR:A321": [["af-a321-euro", 212, "Euro"], ["af-a321-metro", 212, "Métro"]],
  "AFR:BCS3": [["af-223", 148]], "AFR:A318": [["af-318", 131]], "AFR:A319": [["af-319-e", 143]],
  "AFR:A332": [["af-332", 224]], "AFR:B772": [["af-772", 328]], "AFR:B789": [["af-789", 279]],
  "AFR:B77W": [["af-77w-48j", 369], ["af-77w-4p-1", 296, "La Première"], ["af-77w-4p-2", 312, "New La Première"], ["af-77w-leisure", 472, "Leisure"]],
  "AFR:E170": HOP_EMBRAERS.E170, "AFR:E190": HOP_EMBRAERS.E190, "HOP:E170": HOP_EMBRAERS.E170, "HOP:E190": HOP_EMBRAERS.E190,
  "DAL:B738": [["dl-73h", 160]], "DAL:A321": [["dl-321", 191]],
  "UAL:B38M": [["ua-37e", 166]], "DLH:A20N": [["lh-32n", 180]], "WZZ:A321": [["w6-321", 230]],
  "EZY:A20N": [["u2-32n", 186]], "EJU:A20N": [["u2-32n", 186]], "EZS:A20N": [["u2-32n", 186]],
};

export type SeatMapLink = { url: string; kind: "aircraft"; seats: number; variant?: string };

export function airlinePage(operator: string): string | undefined {
  return AIRLINE_PAGES[operator];
}

type SeatMapFlight = Pick<Flight, "callsign" | "airline_code" | "airline_name" | "aircraft_type" | "military">;

/** The airline's own aeroLOPA page, for a type with no checked map. The visitor picks the version. */
export function seatMapFallback(flight: SeatMapFlight): { url: string; kind: "airline" } | null {
  const page = airlinePage(operatorCode(flight));
  if (flight.military || !flight.aircraft_type?.trim() || !page) return null;
  return { url: `https://www.aerolopa.com/${page}`, kind: "airline" };
}

export function seatMapLinks(flight: SeatMapFlight): SeatMapLink[] {
  const operator = operatorCode(flight);
  const type = flight.aircraft_type?.trim().toUpperCase();
  if (flight.military || !type) return [];
  return (AIRCRAFT_PAGES[`${operator}:${type}`] ?? []).map(([path, seats, variant]) => ({
    url: `https://www.aerolopa.com/${path}`, kind: "aircraft" as const, seats, ...(variant ? { variant } : {}),
  }));
}
