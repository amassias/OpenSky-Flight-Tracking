import type { FlightAwareAirport } from "../../shared/types";
import { normalize } from "./places";

/*
 * Parts of the world too large to read airport by airport. An ICAO location code starts with its region, so
 * the timetable's own code settles it. Prefixes shared by two continents (Turkey, the Caucasus) are left out:
 * such a flight is not confirmed rather than placed wrongly.
 */
const REGIONS: [names: string, codes: RegExp, fr: string, en: string][] = [
  ["asia|asie", /^(?:O|R|V|W|Z|LL|U[ACEHINOT])/, "Asie", "Asia"],
  ["middle east|moyen orient|proche orient", /^(?:O[BEIJKLMORSTY]|LL)/, "Moyen-Orient", "Middle East"],
  ["southeast asia|south east asia|asie du sud est", /^(?:V[DLTVY]|W|RP)/, "Asie du Sud-Est", "Southeast Asia"],
  ["east asia|asie de l est", /^(?:R[CJKO]|V[HM]|Z)/, "Asie de l’Est", "East Asia"],
  ["europe", /^(?:E|L[^LT]|B[IK]|U[KLMRUW])/, "Europe", "Europe"],
  ["africa|afrique", /^(?:D|F|G[^C]|H)/, "Afrique", "Africa"],
  ["north america|amerique du nord", /^(?:K|C|M|T|BG|P[AFOP])/, "Amérique du Nord", "North America"],
  ["south america|amerique du sud", /^S/, "Amérique du Sud", "South America"],
  ["oceania|oceanie", /^(?:Y|N|A[GNY]|P[GKLTW])/, "Océanie", "Oceania"],
];

function find(place?: string) {
  if (!place) return;
  const name = normalize(place).replace(/[-']/g, " ");
  return REGIONS.find(([names]) => names.split("|").includes(name));
}

export const regionOf = (place?: string): RegExp | undefined => find(place)?.[1];

/** The region's name in the language of the answer, whichever language it was asked in. */
export const regionName = (place: string, fr: boolean): string | undefined => find(place)?.[fr ? 2 : 3];

/** Whether a timetable airport is in the region asked for. Any other place is checked elsewhere. */
export function inRegion(place: string | undefined, airport?: FlightAwareAirport | null) {
  const codes = regionOf(place);
  if (!codes) return true;
  const code = airport?.code_icao ?? airport?.code;
  return !!code && /^[A-Z]{4}$/.test(code) && codes.test(code);
}
