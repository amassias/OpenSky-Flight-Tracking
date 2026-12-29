import type { FlightAwareAirport } from "../../shared/types";
import { normalize } from "./places";

/*
 * Parts of the world too large to read airport by airport. An ICAO location code starts with its region, so
 * the timetable's own code settles it. Prefixes shared by two continents (Turkey, the Caucasus) are left out:
 * such a flight is not confirmed rather than placed wrongly.
 */
const REGIONS: [names: string, codes: RegExp][] = [
  ["asia|asie", /^(?:O|R|V|W|Z|LL|U[ACEHINOT])/],
  ["middle east|moyen orient|proche orient", /^(?:O[BEIJKLMORSTY]|LL)/],
  ["southeast asia|south east asia|asie du sud est", /^(?:V[DLTVY]|W|RP)/],
  ["east asia|asie de l est", /^(?:R[CJKO]|V[HM]|Z)/],
  ["europe", /^(?:E|L[^LT]|B[IK]|U[KLMRUW])/],
  ["africa|afrique", /^(?:D|F|G[^C]|H)/],
  ["north america|amerique du nord", /^(?:K|C|M|T|BG|P[AFOP])/],
  ["south america|amerique du sud", /^S/],
  ["oceania|oceanie", /^(?:Y|N|A[GNY]|P[GKLTW])/],
];

export function regionOf(place?: string): RegExp | undefined {
  if (!place) return;
  const name = normalize(place).replace(/[-']/g, " ");
  return REGIONS.find(([names]) => names.split("|").includes(name))?.[1];
}

/** Whether a timetable airport is in the region asked for. Any other place is checked elsewhere. */
export function inRegion(place: string | undefined, airport?: FlightAwareAirport | null) {
  const codes = regionOf(place);
  if (!codes) return true;
  const code = airport?.code_icao ?? airport?.code;
  return !!code && /^[A-Z]{4}$/.test(code) && codes.test(code);
}
