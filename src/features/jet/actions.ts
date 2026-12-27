import type { Flight } from "../../shared/types";
import { WEATHER_SECTIONS, type WeatherLayerId } from "../weather/weatherCatalogue";
import type { Result } from "./jet";
import { normalize } from "./places";

/*
 * Commands that change the map. The parser below reads the usual phrasings; the model may
 * propose one for the others. Either way the result is the same closed set of reversible
 * changes: see docs/adr/0019-jet-actions.md.
 */

const LAYERS: [WeatherLayerId, string][] = [
  ["heavyPrecipitation", "fortes (?:pluies|precipitations)|heavy (?:rain|precipitation)"],
  ["radar", "(?:radar(?: (?:de )?pluies?| meteo| mondial)?|(?:meteo|weather|rain) radar|pluies?|rain)"],
  ["clouds", "nuages?|clouds?"],
  ["precipitation", "precipitations?"],
  ["wind", "vents?(?: en altitude)?|winds?(?: aloft)?"],
  ["lightning", "foudre|eclairs|orages|lightning|thunderstorms?|storms?"],
  ["turbulence", "(?:zones de )?turbulences?"],
  ["icing", "givrage|icing"],
  ["volcanic", "activite volcanique|volcanic activity|volcans?|cendres(?: volcaniques)?|volcan(?:o|oes|ic ash)"],
  ["sigmet", "(?:airmet|sigmet)s?"],
  ["airportWeather", "meteo des aeroports|airport weather"],
];
const ANY_LAYER = LAYERS.map(([, words]) => `(?:${words})`).join("|");
const ON = "affiche|afficher|montre|montrer|active|activer|allume|allumer|mets|met|mettre|ajoute|ajouter|voir|show|turn on|enable|add|display";
const OFF = "vire|virer|masque|masquer|cache|cacher|enleve|enlever|retire|retirer|desactive|desactiver|eteins|eteindre|supprime|supprimer|coupe|couper|hide|turn off|disable|remove";
const THE = "(?:(?:aussi|also) )?(?:(?:la|le|les|des|du|de la|the|some|toute la|all the|all) |l')?(?:(?:couche|calque|layer)s? (?:de |des |du |d'|of )?)?";
const layerSentence = new RegExp(
  `^(${ON}|${OFF})(?:[- ]moi| me)? ${THE}((?:${ANY_LAYER}|meteo|weather)(?:(?: et | and |, )${THE}(?:${ANY_LAYER}))*)(?: (?:layers?|couches?))?(?: (?:(?:sur|de) la carte|(?:on|from|off) the map))?$`,
);
const off = new RegExp(`^(?:${OFF})$`);
const whereItRains = /^(?:ou (?:pleut[- ]il|(?:est[- ]ce qu')?il pleut)|il pleut ou|(?:le )?radar(?: de)? pluie|where is it raining|rain radar)$/;

export function weatherCommand(q: string): Result | null {
  if (whereItRains.test(q)) return { weather: { layers: ["radar"], on: true } };
  if (/^(?:change|changer|modifie|switch)(?: (?:la|the))? (?:meteo|weather)$/.test(q)) return { menu: "Weather" };
  const [, verb, asked] = q.match(layerSentence) ?? [];
  if (!verb) return null;
  const on = !off.test(verb);
  if (/^(?:meteo|weather)$/.test(asked)) return on ? { menu: "Weather" } : { weather: { layers: [], on } };
  // Longer names are removed once read, so "heavy rain" does not also switch on the radar.
  let rest = asked;
  const layers = LAYERS.filter(([, words]) => {
    const found = new RegExp(`\\b(?:${words})\\b`);
    if (!found.test(rest)) return false;
    rest = rest.replace(found, " ");
    return true;
  }).map(([id]) => id);
  return { weather: { layers, on } };
}

export function altitudeCommand(q: string): Result | null {
  const [, over, under, value, unit] =
    q.replace(/(\d)[ \u00a0\u202f](?=\d{3}\b)/g, "$1").match(
      /^(?:affiche|montre|filtre|show|filter|mets|garde|keep)(?:[- ]moi| me)? (?:(?:que |seulement |only )?(?:les |the )?(?:avions |vols |planes |aircraft |flights )?)?(?:(?:volant |flying )?(au[- ]dessus|plus haut que|above|over)|(en[- ]dessous|sous|plus bas que|below|under))(?: (?:de|des|of))? (\d{3,5}) ?(ft|pieds|feet|m|metres|meters)?$/,
    ) ?? [];
  if (!value) return null;
  const feet = Math.round(/^m/.test(unit ?? "") ? +value * 3.28084 : +value);
  return over ? { minFt: feet } : under ? { maxFt: feet } : null;
}

/** An aircraft in view: the fastest, the highest, or simply the first one in the air. */
export function pickFlight(traffic: readonly Flight[], pick: "fastest" | "highest" | "any", types?: string, airline?: string) {
  const starts = types?.split(", ");
  const seen = traffic.filter(
    (item) =>
      !item.on_ground &&
      (!starts || starts.some((start) => item.aircraft_type?.toUpperCase().startsWith(start))) &&
      (!airline || normalize(item.airline_name ?? "").includes(airline)),
  );
  if (pick === "any") return seen.find((item) => item.callsign) ?? seen[0] ?? null;
  const field = pick === "highest" ? "baro_altitude" : "velocity";
  return seen.reduce<Flight | null>((a, b) => ((b[field] ?? -Infinity) > (a?.[field] ?? -Infinity) ? b : a), null);
}

/** The ICAO type codes, or their common start, each family is filed under. */
export const families: Record<string, string> = {
  a220: "BCS",
  a319: "A319, A19N",
  a320: "A320, A20N",
  a321: "A321, A21N",
  a330: "A33",
  a340: "A34",
  a350: "A35",
  a380: "A388",
  b737: "B73, B37M, B38M, B39M",
  b747: "B74",
  b757: "B75",
  b767: "B76",
  b777: "B77",
  b787: "B78",
};

const text = (value: unknown, pattern: RegExp) => {
  const clean = typeof value === "string" ? normalize(value).trim() : "";
  return pattern.test(clean) ? clean : undefined;
};
const feet = (value: unknown) => (typeof value === "number" && value >= 0 && value <= 60_000 ? Math.round(value) : undefined);
const typeCodes = (value: unknown) => {
  const name = text(value, /^[a-z0-9]{2,4}$/);
  if (!name) return undefined;
  return families[name] ?? families[name.replace(/^7/, "b7")] ?? name.toUpperCase();
};

/** Reads what the model asked for. Anything unexpected is refused. */
export function fromModel(action: unknown, traffic: readonly Flight[]): Result | null {
  if (!action || typeof action !== "object") return null;
  const a = action as Record<string, unknown>;
  const airline = text(a.airline, /^[a-z0-9][a-z0-9' .-]{1,31}$/);
  const type = typeCodes(a.types);
  if (a.do === "weather") {
    if (!Array.isArray(a.layers) || typeof a.on !== "boolean") return null;
    const layers = WEATHER_SECTIONS.map(({ id }) => id).filter((id) => (a.layers as unknown[]).includes(id));
    return layers.length || (!a.on && !a.layers.length) ? { weather: { layers, on: a.on } } : null;
  }
  if (a.do === "filter") {
    const result: Result = {
      ...(airline ? { query: airline } : {}),
      ...(type ? { type } : {}),
      ...(a.military === true ? { military: true } : {}),
      ...(typeof a.hideGround === "boolean" ? { ground: a.hideGround } : {}),
      ...(feet(a.minFt) != null ? { minFt: feet(a.minFt) } : {}),
      ...(feet(a.maxFt) != null ? { maxFt: feet(a.maxFt) } : {}),
    };
    return Object.keys(result).length ? result : null;
  }
  if (a.do === "reset") return { reset: true };
  if (a.do === "flight") {
    const callsign = text(typeof a.callsign === "string" ? a.callsign.replace(/[ -]/g, "") : null, /^(?=.*\d)[a-z0-9]{3,8}$/);
    if (callsign) return { callsign };
    if (a.pick !== "fastest" && a.pick !== "highest" && a.pick !== "any") return null;
    const flight = pickFlight(traffic, a.pick, type, airline);
    return flight ? { flight } : null;
  }
  if (a.do === "airport") {
    const place = text(a.place, /^[a-z][a-z' .-]{1,39}$/);
    return place ? { place } : null;
  }
  return null;
}
