import { aircraftCategoryGlyphs, type AircraftTypologyId } from "./aircraftCategoryGlyphs";

export type { AircraftTypologyId } from "./aircraftCategoryGlyphs";

export interface AircraftTypologyInput {
  aircraft_type?: string | null;
  aircraft_description?: string | null;
  category?: number | string | null;
  aircraft_category?: number | string | null;
  military?: boolean | null;
}

export interface AircraftTypology {
  id: AircraftTypologyId;
  sizePx: number;
  symbolSvg: string;
}

type KnownTypologyId = Exclude<AircraftTypologyId, "unknown">;

/** Upper span in metres, then CSS pixels. A compressed scale keeps small aircraft legible. */
const SPAN_BANDS = [
  [8, 16], [12, 18], [18, 20], [28, 22], [38, 25], [52, 28],
  [65, 32], [75, 34], [Infinity, 36],
] as const;

/**
 * Approximate wingspan (main rotor diameter for helicopters, typical maximum
 * width for other non-winged targets). Family variants share a reference span
 * when they fit the same display band. See the bundled type-metadata.json for
 * published dimensions where available, including A320, A340, A350 and A380.
 * https://www.icao.int/MID/Documents/2022/Airport%20Master%20Seminar/AMP%204%20-%20Aircraft%20and%20Airport%20Compatibility_updated.pdf
 * https://cessna.txtav.com/en/piston/cessna-skyhawk
 */
const TYPE_GROUPS: readonly [id: KnownTypologyId, spanM: number, codes: string][] = [
  ["four-engine-heavy", 79.75, "A388"],
  ["four-engine-heavy", 68.4, "B748"],
  ["four-engine-heavy", 64.92, "B744 B74D BLCF"],
  ["four-engine-heavy", 63.45, "A345 A346"],
  ["four-engine-heavy", 60.3, "A342 A343 B741 B742 B743 B74S"],
  ["twin-wide-body", 71.8, "B778 B779"],
  ["twin-wide-body", 64.75, "A359 A35K"],
  ["twin-wide-body", 64, "A338 A339 B77L B77W B77F"],
  ["twin-wide-body", 60.3, "A332 A333 A337 B772 B773 B788 B789 B78X"],
  ["twin-wide-body", 47.6, "A310 A306 A30B A3ST B762 B763 B764"],
  ["narrow-body", 38.05, "B752 B753 T204 T214"],
  ["narrow-body", 35.8, "A318 A319 A320 A321 A19N A20N A21N B736 B737 B738 B739 B37M B38M B39M B3XM BCS1 BCS3 C919"],
  ["narrow-body", 28.9, "B731 B732 B733 B734 B735"],
  ["regional-jet", 25, "CRJ7 CRJ9 CRJX"],
  ["regional-jet", 21, "CRJ1 CRJ2 E135 E145 E35L F70 DC91 DC92 DC93 DC94 DC95"],
  ["regional-jet", 28.1, "F100"],
  ["regional-jet", 32.9, "MD81 MD82 MD83 MD87 MD88 MD90 B712"],
  ["regional-jet-underwing", 32, "E190 E195 E290 E295 SU95"],
  ["regional-jet-underwing", 28.65, "E75L"],
  ["regional-jet-underwing", 26, "E170 E175 E75S A148 A158"],
  ["regional-jet-four-engine", 26, "B461 B462 B463 RJ70 RJ85 RJ1H"],
  ["twin-turboprop", 30, "DH8D DHC7 SB20 F50 F60 ATP"],
  ["twin-turboprop", 25, "AT43 AT44 AT45 AT46 AT72 AT73 AT75 AT76 DH8A DH8B DH8C SF34 A748 C408"],
  ["twin-turboprop", 17.7, "DHC6 B190 B350 B300 BE20 BE30 SW3 SW4 C425 C441 D328 L410"],
  ["single-turboprop", 15.9, "PC12 C208"],
  ["single-turboprop", 13, "TBM7 TBM8 TBM9 TBM0 PC6 E100 KODI P46T M700"],
  ["business-jet", 31.7, "GL7T GA7C GA8C GL8T"],
  ["business-jet", 24, "CL60 CL30 CL35 GLEX G550 GL5T GA5C G650 FA7X FA8X F900 F2TH E545 E550"],
  ["business-jet", 16.3, "PC24 C500 C501 C510 C525 C550 C551 C560 C56X C25A C25B C25C C25M C680 C68A C700 E50P E55P LJ31 LJ35 LJ40 LJ45 LJ60 LJ70 LJ75 HDJT EA50 SF50"],
  ["light-piston-single", 10.9, "C120 C140 C150 C152 C170 C172 C175 C177 C180 C182 C185 C188 C206 C207 C210 P28A P28B P28R P28T PA24 PA32 P32R PA46 PA18 PA22 J3 SR20 SR22 DA20 DA40 BE35 BE36 M20P M20T E300 RV4 RV6 RV7 RV8 RV9 RV10 RV12 RV14"],
  ["light-piston-twin", 14.5, "DA42 DA62 C303 C310 C320 C335 C337 C340 C401 C402 C404 C414 C421 BE55 BE56 BE58 BE60 BE76 PA23 PA27 PA30 PA31 PA34 PA44 BN2A BN2P"],
  ["glider", 17, "AS21 AS20 AS24 AS29 AS31 AS32 DG10 DG30 DG40 DG50 DG60 DG80 LS4 LS6 LS8 DUOD GLID"],
  ["helicopter", 11.5, "R22 R44 R66 B06 B407 B429 B505 EC35 EC45 H135 H145 H160 H120 EC20 EC30 AS50 AS55 A109 A119 H125 H130"],
  ["helicopter", 16, "B412 EC25 EC55 AS32 AS65 A139 A169 A189 S76 S92 UH60 H60 MI8 MI17 AH64"],
  ["helicopter", 18.3, "CH47 H47 H53 CH53"],
  ["balloon-airship", 17, "BALL SHIP ZZZB"],
  ["military-fighter", 11, "F5 F16 F18 F18S F35 F4 A4 EUFI RFAL J10 GRIP HUNT"],
  ["military-fighter", 14, "F14 F15 F22 A10 SU27 SU30 SU35 MIG29 MG29"],
  ["military-transport", 20, "C212 C295 CN35"],
  ["military-transport", 40.4, "C130 C30J"],
  ["military-transport", 45.1, "A400"],
  ["military-transport", 51.8, "C17"],
  ["military-transport", 67.9, "C5 C5M AN22 A124"],
  ["drone", 20, "MQ9"],
  ["drone", 14.8, "MQ1 TB2"],
  ["drone", 40, "RQ4"],
  ["drone", 6, "UAV UAS"],
  ["ground-vehicle", 3, "GRND"],
  ["ultralight", 8, "ULAC"],
];

function sizeForSpan(spanM: number): number {
  return SPAN_BANDS.find(([limit]) => spanM <= limit)![1];
}

function typology(id: AircraftTypologyId, sizePx: number): AircraftTypology {
  return { id, sizePx, symbolSvg: aircraftCategoryGlyphs.get(id)! };
}

const knownTypes = new Map(
  TYPE_GROUPS.flatMap(([id, spanM, codes]) => codes.split(" ").map(code => [code, typology(id, sizeForSpan(spanM))] as const)),
);

const REPRESENTATIVE_SPAN_M: Record<KnownTypologyId, number> = {
  "four-engine-heavy": 64,
  "twin-wide-body": 61,
  "narrow-body": 35,
  "regional-jet": 25,
  "regional-jet-underwing": 27,
  "regional-jet-four-engine": 26,
  "twin-turboprop": 26,
  "single-turboprop": 15,
  "business-jet": 17,
  "light-piston-single": 11,
  "light-piston-twin": 13,
  glider: 17,
  helicopter: 13,
  "balloon-airship": 17,
  "military-fighter": 12,
  "military-transport": 40,
  drone: 6,
  "ground-vehicle": 3,
  ultralight: 8,
};

function descriptionKind(description: string, military: boolean): KnownTypologyId | undefined {
  if (/\b(drone|uav|uas|unmanned aircraft|unmanned helicopter)\b/.test(description)) return "drone";
  if (/\b(helicopter|rotorcraft|autogyro|gyrocopter)\b/.test(description)) return "helicopter";
  if (/\b(ultralight|microlight|hang glider|paraglider)\b/.test(description)) return "ultralight";
  if (/\b(glider|sailplane)\b/.test(description)) return "glider";
  if (/\b(balloon|airship|blimp|dirigible)\b/.test(description)) return "balloon-airship";
  if (/\b(ground vehicle|surface vehicle)\b/.test(description)) return "ground-vehicle";
  if (/\b(fighter jet|military fighter)\b/.test(description) ||
      (military && /\bfighter\b/.test(description))) return "military-fighter";
  if (/\b(military transport|tactical airlift)\b/.test(description) ||
      (military && /\btransport aircraft\b/.test(description))) return "military-transport";
  if (/\b(business jet|executive jet)\b/.test(description)) return "business-jet";
  if (/\b(regional jet)\b/.test(description)) {
    if (/\b(four engine|quadjet)\b/.test(description)) return "regional-jet-four-engine";
    if (/\b(rear engine|rear mounted engine)/.test(description)) return "regional-jet";
    if (/\b(underwing|wing mounted engine)/.test(description)) return "regional-jet-underwing";
  }
  if (/\b(wide body|widebody)\b/.test(description)) {
    if (/\b(four engine|quadjet)\b/.test(description)) return "four-engine-heavy";
    if (/\b(twin engine|twinjet)\b/.test(description)) return "twin-wide-body";
  }
  if (/\b(narrow body|narrowbody|single aisle)\b/.test(description)) return "narrow-body";

  const twin = /\b(?:twin|two) (?:engines?|turboprop|piston)\b/.test(description);
  const single = /\b(?:single|one) (?:engines?|turboprop|piston)\b/.test(description);
  if (/\bturboprop\b/.test(description)) {
    if (twin) return "twin-turboprop";
    if (single) return "single-turboprop";
  }
  if (/\bpiston\b/.test(description)) {
    if (twin) return "light-piston-twin";
    if (single) return "light-piston-single";
  }
}

// https://openskynetwork.github.io/opensky-api/rest.html
// https://support.adsbexchange.com/hc/en-us/articles/44705224053517-Emitter-Category-ADS-B-DO-260B-2-2-3-2-5-2
const EMITTER_KIND = new Map<string, KnownTypologyId>([
  ["A7", "helicopter"], ["8", "helicopter"],
  ["B1", "glider"], ["9", "glider"],
  ["B2", "balloon-airship"], ["10", "balloon-airship"],
  ["B4", "ultralight"], ["12", "ultralight"],
  ["B6", "drone"], ["14", "drone"],
  ["C1", "ground-vehicle"], ["C2", "ground-vehicle"],
  ["16", "ground-vehicle"], ["17", "ground-vehicle"],
]);

function emitterCategory(source: AircraftTypologyInput): string {
  const local = String(source.aircraft_category ?? "").trim().toUpperCase();
  // Local ADS-B uses letter codes. OpenSky numbers are a separate enumeration.
  // Empty/no-information reports can defer to OpenSky. Weight-only reports
  // are valid categories but cannot identify this typology's engine layout.
  if (/^[A-D][1-7]$|^(?:[2-9]|1\d|20)$/.test(local)) return local;
  return String(source.category ?? "").trim().toUpperCase();
}

export function aircraftTypology(source: AircraftTypologyInput): AircraftTypology {
  const code = source.aircraft_type?.trim().toUpperCase() ?? "";
  const known = knownTypes.get(code);
  if (known) return { ...known };

  const description = (source.aircraft_description ?? "").toLowerCase().replace(/[-–—\s]+/g, " ");
  const id = descriptionKind(description, source.military === true) ?? EMITTER_KIND.get(emitterCategory(source));
  return id ? typology(id, sizeForSpan(REPRESENTATIVE_SPAN_M[id])) : typology("unknown", 22);
}
