import type { Airport } from "../../shared/types";

/** Lower case, straight apostrophes, no accents. */
export const normalize = (text: string) =>
  text
    .toLowerCase()
    .replace(/’/g, "'")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim();

/** The search ranks its hits. A partial or doubtful one is a guess, and Jet does not fly the map to a guess. */
export function pickAirport(hits: readonly Airport[]): Airport | undefined {
  return hits.find((airport) => airport.match !== "partial" && airport.match !== "similar");
}

const NOT_PLACES =
  /^(?:ici|here|des|du|les|retards|cet|cette|ce|this|the|that|un|une|son|sa|ma|mon|my|avion|vol|vols|flight|flights|plane|planes|route|general|moment|temps|vent|pluie|retard|monde|france|piste|depart|arrivee|departure|arrival|destination)\b/;

/** Places a question about weather or movements may name, the last one first. */
export function placeAsked(question: string): string[] {
  const q = normalize(question)
    .replace(/\b(?:l'|the )?(?:aeroport|airport) (?:de |d'|of )?/g, "")
    .replace(/ airport\b/g, "")
    .replace(/[?.!,]+/g, " ")
    .replace(/\b(?:il )?y a(?:[- ]t[- ]il)?\b/g, " ")
    .replace(/\s+/g, " ")
    .replace(/ (?:demain|aujourd'hui|maintenant|bientot|tout a l'heure|ce soir|en ce moment|now|soon|later|today|tomorrow|tonight|right now|stp|please)\b.*$/, "")
    .trim();
  const station = q.match(/\b(?:a|at|for|de|in|pour) ([a-z]{4}) (?:en pouces|in inches|en hpa|in hpa|sans ouvrir|without opening)\b/)
    ?? q.match(/^(?:is|est-ce que) ([a-z]{4}) (?:experiencing|subit)\b/);
  if (station) return [station[1]];
  const report = q.match(/\b(?:metar|taf|speci|qnh) (?:a |au |de |d'|pour |in |at |for |of )?([a-z][a-z' -]{2,30})$/)
    ?? q.match(/^([a-z][a-z' -]{2,30}) (?:metar|taf|speci|qnh)$/);
  if (report && !NOT_PLACES.test(report[1]) && !/\b(?:explique|decode|explain|what|quel|le|the|un|and|et|is|of)\b/.test(report[1])) return [report[1]];
  const bare = q.match(/^(?:la )?(?:meteo|weather)(?: a| au| de| in| at)? ([a-z][a-z' -]+)$/);
  if (bare && !NOT_PLACES.test(bare[1])) return [bare[1]];
  const found = q
    .split(/\b(?:(?:a|au|aux|de|sur|pour|vers|in|at|for|from|to|near|over) |d'|l')/)
    .slice(1)
    .map((part) => part.trim())
    .filter((part) => /^[a-z][a-z' -]{2,30}$/.test(part) && part.split(" ").length <= 4 && !NOT_PLACES.test(part));
  return found.reverse().slice(0, 2);
}

/** "Lyon-Saint-Exupery, Colombier-Saugnieu (LYS)": the name people use, with its city when the name lacks it. */
export function airportLabel(icao?: string | null, name?: string | null, airports?: ReadonlyMap<string, Airport>) {
  if (!icao) return undefined;
  const known = airports?.get(icao);
  const code = known?.iata || icao;
  const label = (known?.name || name)?.replace(/ (?:International )?Airport\b.*$/, (tail) => (tail.includes("International") ? " International" : ""));
  if (!label) return code;
  const city = known?.city?.split(/[,(/]/)[0].trim();
  const full = city && !normalize(label).includes(normalize(city)) ? `${label}, ${city}` : label;
  return `${full.slice(0, 80)} (${code})`;
}

/** Explicit comparisons of two named airports; a normal route is never a comparison. */
export function comparisonPlaces(question: string): string[] {
  const q = normalize(question).replace(/[?!.,]+$/g, "")
    .replace(/\b(?:l'|the )?(?:aeroports?|airports?) (?:de |d'|of )?/g, "")
    .replace(/\b(?:metars?|taf|weather|meteo|conditions|previsions?)\b/g, " ")
    .replace(/\s+/g, " ");
  if (!/\b(?:compar\w*|difference|vs|versus)\b/.test(q)) return [];
  const pair = q.match(/(?:\b(?:de|in|at|entre|between|for|a) |\bcompare\s+)([a-z][a-z' -]*?) (?:et|and|vs|versus|avec|with) ([a-z][a-z' -]*)$/);
  if (!pair) return [];
  return pair.slice(1).map(place => place.trim().replace(/^(?:(?:les?|la|the|de|a|in|at|entre|between|for) )+/, ""))
    .filter(place => place.length >= 3 && place.length <= 40 && !NOT_PLACES.test(place));
}
