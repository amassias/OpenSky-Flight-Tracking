import { operatorCode } from "../../shared/aircraftIdentity";
import type { Flight } from "../../shared/types";

/** Operating airline (ICAO callsign prefix) to its aeroLOPA page. Every page was opened on 13 December 2026. */
const AIRLINE_PAGES: Readonly<Record<string, string>> = {
  AFR: "af", EZY: "u2", EJU: "u2", EZS: "u2", RYR: "fr", SWA: "wn", UAL: "ua", DAL: "dl", AAL: "aa", BAW: "ba", DLH: "lh",
  KLM: "kl", TRA: "hv", TVF: "to", VLG: "vy", WZZ: "w6", ACA: "ac", UAE: "ek", QTR: "qr", THY: "tk", IBE: "ib", SWR: "lx",
  EIN: "ei", TAP: "tp", AUA: "os", BEL: "sn", SAS: "sk", FIN: "ay", ITY: "az", ETD: "ey", SIA: "sq", CPA: "cx", JAL: "jl",
  ANA: "nh", QFA: "qf", ANZ: "nz", ETH: "et", SVA: "sv", ELY: "ly", RAM: "at", AEE: "a3", LOT: "lo", ICE: "fi", NAX: "dy",
  JBU: "b6", ASA: "as",
};

/** Airline and type flown in a single layout according to aeroLOPA, so the aircraft page is certain. */
const AIRCRAFT_PAGES: Readonly<Record<string, string>> = {
  "DAL:B738": "dl-73h", "DAL:A321": "dl-321", "UAL:B38M": "ua-37e", "DLH:A20N": "lh-32n", "WZZ:A321": "w6-321",
};

export type SeatMapLink = { url: string; kind: "aircraft" | "airline" | "search" };

export function airlinePage(operator: string): string | undefined {
  return AIRLINE_PAGES[operator];
}

export function seatMapLink(flight: Pick<Flight, "callsign" | "airline_code" | "airline_name" | "aircraft_type" | "military">): SeatMapLink | null {
  const operator = operatorCode(flight);
  const type = flight.aircraft_type?.trim().toUpperCase();
  if (flight.military || !type) return null;
  const aircraft = AIRCRAFT_PAGES[`${operator}:${type}`];
  if (aircraft) return { url: `https://www.aerolopa.com/${aircraft}`, kind: "aircraft" };
  const airline = airlinePage(operator);
  if (airline) return { url: `https://www.aerolopa.com/${airline}`, kind: "airline" };
  if (!flight.airline_name) return null;
  return { url: `https://www.google.com/search?q=${encodeURIComponent(`aerolopa ${flight.airline_name} ${type} seat map`)}`, kind: "search" };
}
