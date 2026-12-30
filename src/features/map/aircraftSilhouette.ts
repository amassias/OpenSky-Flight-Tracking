import catalogue from "../../../data/aircraft-silhouettes/shapes.json";

/** What a feed may say about an aircraft that helps to draw it. */
export interface AircraftLook {
  aircraft_type?: string | null;
  aircraft_description?: string | null;
  category?: number | string | null;
  aircraft_category?: number | string | null;
  military?: boolean | null;
}

/** One overhead drawing, nose east, in a square box of `AIRCRAFT_BOX` units. */
interface AircraftDrawing {
  /** Real edge of the box: the longest of length, span and rotor disc. */
  metres: number;
  body: string;
  /** Fuselage, engine and fin lines, stroked over the body. */
  detail?: string;
  rotor?: { x: number; y: number; path: string };
  /** Seen from the side, so it never turns with the heading. */
  upright?: boolean;
}

export interface AircraftSilhouette extends AircraftDrawing {
  id: string;
  /** The drawing is of this very type, of a close relative, of its class, or of no aircraft in particular. */
  match: "type" | "family" | "class" | "none";
  /** Rendered size in CSS pixels. */
  size: number;
}

const { box, shapes, types, classes } = catalogue as unknown as { box: number; shapes: Record<string, AircraftDrawing>; types: Record<string, string>; classes: Record<string, string> };
export const AIRCRAFT_BOX = box;

/** Two outlines the source does not have. */
const OWN: Record<string, AircraftDrawing> = {
  vehicle: {
    metres: 6,
    body: "M60 120q0-24 24-24h170q14 0 24 10l54 54q8 8 8 20v40q0 12-8 20l-54 54q-10 10-24 10h-170q-24 0-24-24z",
    detail: "M262 116v168M110 116v168",
  },
  quadcopter: {
    metres: 8,
    body: "M150 170L112 132L132 112L170 150h60L268 112L288 132L250 170v60L288 268L268 288L230 250h-60L132 288L112 268L150 230zM162 90a72 72 0 1 1-144 0a72 72 0 1 1 144 0zM382 90a72 72 0 1 1-144 0a72 72 0 1 1 144 0zM162 310a72 72 0 1 1-144 0a72 72 0 1 1 144 0zM382 310a72 72 0 1 1-144 0a72 72 0 1 1 144 0z",
    detail: "M52 90h76M272 90h76M52 310h76M272 310h76",
  },
};

/** The aircraft that stands for a class, and its usual size when the drawn one is not typical. */
const CLASSES = {
  "four-engine-heavy": ["b744"], "twin-wide-body": ["b789"], "narrow-body": ["a320"],
  "regional-jet": ["crj9"], "regional-jet-underwing": ["e195"], "regional-jet-four-engine": ["rj85"],
  "twin-turboprop": ["at75"], "single-turboprop": ["pc12"], "business-jet": ["cj3"],
  "light-piston-single": ["c172"], "light-piston-twin": ["da42"], ultralight: ["c172", 8],
  glider: ["as21"], helicopter: ["ec35"], "balloon-airship": ["ball", 17], drone: ["quadcopter"], "ground-vehicle": ["vehicle"], gyrocopter: ["gyro"], "four-turboprop": ["c130"],
  "military-fighter": ["f16"], "military-transport": ["c130"],
} as const satisfies Record<string, readonly [shape: string, metres?: number]>;
type AircraftClass = keyof typeof CLASSES;

/** The heading to draw it at: a side view stays as drawn, nose east. */
export const drawnHeading = (silhouette: AircraftSilhouette, heading: number) => silhouette.upright ? 90 : heading;

/** A compressed scale: an A380 is seven times a Cessna in the sky, twice on the map. Thin blades need a little more. */
const sizeOf = (metres: number, blades: boolean) => Math.round(10.5 * metres ** 0.3 + (blades ? 3 : 0));

const drawn = (id: string, match: AircraftSilhouette["match"], metres?: number): AircraftSilhouette => {
  const drawing = shapes[id] ?? OWN[id];
  return { ...drawing, id, match, size: sizeOf(metres ?? drawing.metres, Boolean(drawing.rotor)) };
};

const byType = new Map(Object.entries(types).map(([code, target]) => [code, target.startsWith("~") ? drawn(target.slice(1), "family") : drawn(target, "type")]));
const byClass = new Map(Object.entries(CLASSES).map(([name, [id, metres]]: [string, readonly [string, number?]]) => [name as AircraftClass, drawn(id, "class", metres)]));
// Types without a drawing, placed by their official description: engines, weight, aeroplane or helicopter.
for (const [id, codes] of Object.entries(classes)) for (const code of codes.split(" ")) byType.set(code, drawn(id, "class"));
for (const code of ["GRND", "GND", "SERV", "EMER"]) byType.set(code, byClass.get("ground-vehicle")!);
for (const code of ["DRON", "UAV", "UAS"]) byType.set(code, byClass.get("drone")!);

/** Weight alone does not say what an aircraft looks like, so it only sets how large the neutral one is drawn. */
const WEIGHT_METRES = new Map<string, number>([
  ["A1", 11], ["2", 11], ["A2", 20], ["3", 20], ["A3", 38], ["4", 38], ["A4", 47], ["5", 47], ["A5", 64], ["6", 64],
]);
const neutral = drawn("plane", "none");
const byWeight = new Map([...WEIGHT_METRES].map(([category, metres]) => [category, drawn("plane", "none", metres)]));

function classOfDescription(description: string, military: boolean): AircraftClass | undefined {
  if (/\b(drone|uav|uas|unmanned aircraft|unmanned helicopter)\b/.test(description)) return "drone";
  if (/\b(autogyro|gyrocopter)\b/.test(description)) return "gyrocopter";
  if (/\b(helicopter|rotorcraft)\b/.test(description)) return "helicopter";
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
    if (/\bfour (?:engines?|turboprop)\b/.test(description)) return "four-turboprop";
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
const EMITTER_CLASS = new Map<string, AircraftClass>([
  ["A7", "helicopter"], ["8", "helicopter"],
  ["B1", "glider"], ["9", "glider"],
  ["B2", "balloon-airship"], ["10", "balloon-airship"],
  ["B4", "ultralight"], ["12", "ultralight"],
  ["B6", "drone"], ["14", "drone"],
  ["C1", "ground-vehicle"], ["C2", "ground-vehicle"],
  ["16", "ground-vehicle"], ["17", "ground-vehicle"],
]);

function emitterCategory(source: AircraftLook): string {
  const local = String(source.aircraft_category ?? "").trim().toUpperCase();
  // Local ADS-B uses letter codes. OpenSky numbers are a separate enumeration.
  // Empty or no-information reports defer to OpenSky.
  if (/^[A-D][1-7]$|^(?:[2-9]|1\d|20)$/.test(local)) return local;
  return String(source.category ?? "").trim().toUpperCase();
}

/**
 * How to draw an aircraft: its own type, else a close relative, else its class, else a neutral
 * aircraft. Operator, callsign, registration, speed and altitude never decide it.
 */
export function aircraftSilhouette(source: AircraftLook): AircraftSilhouette {
  const known = byType.get(source.aircraft_type?.trim().toUpperCase() ?? "");
  if (known) return known;
  const description = (source.aircraft_description ?? "").toLowerCase().replace(/[-–—\s]+/g, " ");
  const category = emitterCategory(source);
  const name = (description && classOfDescription(description, source.military === true)) || EMITTER_CLASS.get(category);
  return (name && byClass.get(name)) || byWeight.get(category) || neutral;
}
