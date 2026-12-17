import { OPERATOR_LOGOS } from "./airlineOperatorLogos";
import models from "../../data/aircraft-types.json";
import logoCatalogue from "../../data/airline-logos.json";
import type { Flight } from "./types";
import { AIRLINE_ICAO_BY_IATA } from "./airlineCodes";

// Explicit ICAO operator mappings, never a marketing codeshare or the owner.
const OVERRIDES: Record<string, string> = {
  AFR: "AF", BAW: "BA", KLM: "KL", DLH: "LH", SWR: "LX", AUA: "OS",
  IBE: "IB", VLG: "VY", RYR: "FR", EZY: "U2", EJU: "U2", EZS: "U2",
  UAE: "EK", QTR: "QR", ETD: "EY", THY: "TK", AAL: "AA", UAL: "UA",
  DAL: "DL", SWA: "WN", JBU: "B6", ACA: "AC", SIA: "SQ", QFA: "QF",
};

// Image availability is dated in the catalogue; operator assignments come from
// the generated, sourced code table. Ambiguous assignments retain explicit overrides.
const LOGO_URLS = new Map(logoCatalogue.filter(asset => !("disabled_reason" in asset)).map(asset => [asset.iata, asset.url]));
const OPERATOR_LOGO_URLS = new Map(Object.entries(OPERATOR_LOGOS));
const KNOWN_OPERATORS = new Set(OPERATOR_LOGO_URLS.keys());
for (const { iata } of logoCatalogue) {
  const operators = AIRLINE_ICAO_BY_IATA[iata];
  if (operators?.length !== 1) continue;
  const [operator] = operators;
  const url = LOGO_URLS.get(iata);
  KNOWN_OPERATORS.add(operator);
  if (url) OPERATOR_LOGO_URLS.set(operator, url);
}
for (const [operator, iata] of Object.entries(OVERRIDES)) {
  const url = LOGO_URLS.get(iata);
  KNOWN_OPERATORS.add(operator);
  if (url) OPERATOR_LOGO_URLS.set(operator, url);
}
// Matches data/airline-logo-reviewed.json. Keep provenance out of the browser bundle.
const REVIEWED_OPERATORS = "AAB ABP ABQ ABR ABX ACN ADY ADZ AEH AHK AIH AJX AKT ARL AVR AXY AZO BCS BLX BNL BTZ CAV CFE CGZ CHG CJX CKK CMA CSG CSS CSW CTJ CYZ DAE DHK DHX DVR EAG EAI EAL EDV EFW EJA ELZ ENT ENY EOK FDX FHM FIE FNA GJS GPD GPX HFA HGO HKS HLF HOP HYA HYS HYT ICL ICV IGT IRB IRO JAF JAS JDL JEC JIA JJP JMA JOS JTL JYH JZA KII KLC LAE LCO LLM LRS LTG LVL LWA LWG MAC MAL MBK MLH MXA MXY NCA NCR NOZ NRL NSZ NWK OVA PAG PAS PBD PDT PRO PSC PTA QAJ QLK QNT QSM RCR ROJ ROU RPA RUK SDG SDR SHH SHT SKX SLI SPQ SRN SVI SWU TAG TAN TAX TAY TFL TMN TNU TTW TVJ TZP UCA UCG UPS VAG VJH VKG VOZ VRE VTE VXP WAL WEN WMT WUK WUP";
for (const operator of REVIEWED_OPERATORS.split(" ")) {
  KNOWN_OPERATORS.add(operator);
  OPERATOR_LOGO_URLS.set(operator, `/airline-logos/operators/${operator}.png`);
}

type OperatorIdentity = Pick<Flight, "callsign" | "airline_code" | "registration">;
type AirlineIdentity = OperatorIdentity & Pick<Flight, "military">;

export function operatorCode(flight: OperatorIdentity): string {
  const callsign = flight.callsign?.trim().toUpperCase() ?? "";
  if (callsign) {
    const registration = flight.registration?.toUpperCase().replace(/[\s-]/g, "");
    if (registration && registration === callsign.replace(/[\s-]/g, "")) return "";
    return callsign.match(/^([A-Z]{3})[0-9][A-Z0-9]*$/)?.[1] ?? "";
  }
  const reported = flight.airline_code?.trim().toUpperCase() ?? "";
  return /^[A-Z]{3}$/.test(reported) ? reported : "";
}

// The bulk catalogue also contains manufacturers, flight schools, corporate fleets and state operators.
const NON_AIRLINE_OPERATORS = new Set([
  "BOE", "CFC", "DUB", "EMB", "FCK", "FFD", "HGT", "HMF", "HYD", "LBQ", "OXF", "PIP",
  "RCH", "RDF", "RSD", "SKQ", "SRK", "SUM", "UNO",
]);

export function brandingOperator(flight: AirlineIdentity): string | null {
  if (flight.military) return null;
  const operator = operatorCode(flight);
  return KNOWN_OPERATORS.has(operator) && !NON_AIRLINE_OPERATORS.has(operator) ? operator : null;
}

export function airlineLogo(flight: AirlineIdentity): string | null {
  const operator = brandingOperator(flight);
  return operator ? OPERATOR_LOGO_URLS.get(operator) ?? null : null;
}

export interface AirlineBadge { text: string; color: string }

/** Stand-in for a missing logo: the operator's three letters on a colour fixed by those letters. */
export function airlineBadge(flight: AirlineIdentity): AirlineBadge | null {
  const text = brandingOperator(flight);
  if (!text) return null;
  let hash = 0;
  for (const char of text) hash = (hash * 31 + char.charCodeAt(0)) % 360;
  // Fixed saturation and lightness keep white text above a 4.5:1 contrast on every hue.
  return { text, color: `hsl(${hash} 45% 30%)` };
}

export function aircraftModel(type?: string | null): string | null {
  return (models as Record<string, string>)[type?.trim().toUpperCase() ?? ""] ?? null;
}

export function aircraftManufacturer(model?: string | null): string | null {
  return model?.match(/^(De Havilland Canada|Airbus|Boeing|Embraer|Bombardier|Cessna|ATR|Pilatus|Piper|Cirrus|Diamond|Beechcraft|Robinson|Bell|Sikorsky|Leonardo|Dassault|Gulfstream|Daher|Socata|Honda|COMAC)\b/i)?.[1] ?? null;
}
