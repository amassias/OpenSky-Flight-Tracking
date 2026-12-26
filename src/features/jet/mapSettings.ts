import { setLanguage, getLanguage } from "../../shared/i18n";
import { getUnits, setUnits } from "../../shared/units";
import {
  setBasemap, setDensityEnabled, setReliefEnabled, setSurfaceEnabled, setTiltEnabled,
} from "../map/overlays";
import { normalize } from "./places";

/** Every display setting Jet can change: the Settings panel and the theme button. */
export const SETTINGS = ["satellite", "dark", "relief", "tilt", "density", "surface", "labels", "trails", "airports", "metric", "english"] as const;
export type Setting = (typeof SETTINGS)[number];
export type Changes = Partial<Record<Setting, boolean>>;
/** The settings the page itself holds: its value, and how to change it. */
export type PageSettings = Partial<Record<Setting, [boolean, (on: boolean) => void]>>;

const WORDS: [Setting, RegExp, boolean?][] = [
  ["satellite", /\bsatellite\b/],
  ["satellite", /\b(?:vue|carte) (?:plan|normale|classique|des rues)\b|\b(?:street|map) view\b/, false],
  ["dark", /\b(?:mode|theme|carte|map) (?:sombre|nuit|noir|dark)\b|\bdark (?:mode|theme|map)\b/],
  ["dark", /\b(?:mode|theme|carte|map) (?:claire?|jour|light)\b|\blight (?:mode|theme|map)\b/, false],
  ["surface", /\b(?:plan|disposition|layout) (?:de l')?(?:des |d')?aeroports?\b|\bairport layout\b/],
  ["airports", /\b(?:marqueurs?|icones?|reperes?|pins?) (?:des |d')?aeroports?\b|\bairport (?:markers?|pins?)\b|\bles aeroports sur la carte\b/],
  ["relief", /\brelief\b|\bterrain\b/],
  ["tilt", /\b3 ?d\b|\binclin\w*\b|\btilt\b/],
  ["density", /\bdensite\b|\bdensity\b|\bheat ?map\b/],
  ["labels", /\betiquettes?\b|\blabels?\b/],
  ["trails", /\btrainees?\b|\btrails?\b/],
  ["metric", /\b(?:unites? )?metriques?\b|\bmetric\b|\ben kilometres?\b|\ben km\/h\b/],
  ["metric", /\b(?:unites? (?:aviation|aeronautiques?)|aviation units|en pieds et (?:en )?noeuds)\b/, false],
  ["english", /\b(?:le site|la langue|l'interface|the (?:site|language))\b.*\b(?:anglais|english)\b|\bspeak english\b/],
  ["english", /\b(?:le site|la langue|l'interface|the (?:site|language))\b.*\b(?:francais|french)\b|\bparle (?:en )?francais\b/, false],
];
const OFF = /\b(?:desactiv\w*|enlev\w*|retir\w*|masqu\w*|cach\w*|coup\w*|eteins|eteindre|supprim\w*|vire\w*|quitte\w*|sans|hide|remove|disable|turn off)\b/;
const ON = /\b(?:mets|met|mettre|passe\w*|activ\w*|affich\w*|montr\w*|bascul\w*|chang\w*|allum\w*|ajout\w*|voir|veux|show|switch|turn on|enable|set|use|display)\b/;
/** A question about a setting asks for words, not for the change. */
const ASKING = /^(?:does|do|is|are|which|where|when|can you explain|quels?|quelles?|est.ce|combien|comment|pourquoi|c'est quoi|qu'est|a quoi|how|why|what)\b/;

export interface MapCommand {
  settings: Changes;
  /** The other parts of the sentence, to be read as commands of their own. */
  rest: string[];
}

/** Reads "mets la vue satellite et le relief". Undefined: no display setting is asked for. */
export function mapCommand(question: string): MapCommand | undefined {
  const q = normalize(question).replace(/[?.!]+/g, " ").trim();
  if (ASKING.test(q) || /\b(?:pourquoi|comment|why|explain|explique|do not|don't|ne .+ pas)\b/.test(q)) return;
  if (!ON.test(q) && !OFF.test(q) && q.split(" ").length > 3) return;
  const settings: Changes = {};
  const rest: string[] = [];
  let off = false;
  for (const part of q.split(/\s*(?:,| et (?:puis |aussi )?| puis | and (?:then |also )?| (?=(?:en|in|on|sur la) (?:vue )?satellite))\s*/).filter(Boolean)) {
    if (OFF.test(part)) off = true;
    else if (ON.test(part)) off = false;
    const found = WORDS.find(([, words]) => words.test(part));
    if (found) settings[found[0]] = found[2] === false ? off : !off;
    else rest.push(part);
  }
  return Object.keys(settings).length ? { settings, rest } : undefined;
}

/** Checks a change proposed by the model. One unexpected field and it is refused. */
export function fromSettings(input: unknown): Changes | undefined {
  if (!input || typeof input !== "object") return;
  const { do: action, ...fields } = input as Record<string, unknown>;
  const entries = Object.entries(fields);
  if (action !== "map" || !entries.length || !entries.every(([key, value]) => (SETTINGS as readonly string[]).includes(key) && typeof value === "boolean")) return;
  return fields as Changes;
}

/** Applies the changes and returns how to take them back. */
export function applySettings(changes: Changes, page: PageSettings): () => void {
  const basemap = () => document.documentElement && (window.localStorage.getItem("skytrace-basemap") ?? "").includes("satellite");
  const flag = (key: string) => (window.localStorage.getItem(key) ?? "").includes("on");
  const own: PageSettings = {
    satellite: [basemap(), (on) => setBasemap(on ? "satellite" : "street")],
    relief: [flag("skytrace-relief"), setReliefEnabled],
    tilt: [flag("skytrace-3d"), setTiltEnabled],
    density: [flag("skytrace-density"), setDensityEnabled],
    surface: [flag("skytrace-surface"), setSurfaceEnabled],
    metric: [getUnits() === "metric", (on) => setUnits(on ? "metric" : "aviation")],
    english: [getLanguage() === "en", (on) => setLanguage(on ? "en" : "fr")],
    ...page,
  };
  const before: [(on: boolean) => void, boolean][] = [];
  for (const [name, on] of Object.entries(changes) as [Setting, boolean][]) {
    const held = own[name];
    if (!held) continue;
    before.push([held[1], held[0]]);
    held[1](on);
  }
  return () => before.forEach(([set, was]) => set(was));
}
