import { api } from "../../shared/api";
import type { Airport } from "../../shared/types";
import { distanceKm } from "../../shared/utils";
import { normalize, pickAirport, placeAsked } from "./places";
import { lookalikes, sameWord } from "./understand";

/*
 * What a visitor calls a place: a city, an airport, "l'aéroport d'Incheon ICN", a code or a whole country.
 */

export const cityOf = (city?: string | null) => city?.split(/[,(/]/)[0].trim() ?? "";
const titled = (text: string) => text.replace(/(^|[ -])[a-z]/g, (letter) => letter.toUpperCase());

/** The airports a place name stands for: "Orly" is one, "Paris" is several around the same city. */
export function airportsOf(place: string, hits: readonly Airport[]): Airport[] {
  const first = pickAirport(hits);
  if (!first) return [];
  if (first.match === "code") return [first];
  if (first.latitude == null || first.longitude == null) return [first];
  const centre: [number, number] = [first.latitude, first.longitude];
  const near = hits.filter(
    (hit) =>
      hit !== first &&
      hit.match !== "partial" &&
      hit.match !== "similar" &&
      normalize(hit.city ?? "").includes(normalize(place)) &&
      hit.latitude != null &&
      hit.longitude != null &&
      distanceKm(centre, [hit.latitude, hit.longitude]) < 80,
  );
  return [first, ...near].slice(0, 4);
}

/** "l'aéroport d'Incheon" and "Gimpo airport" name Incheon and Gimpo. */
export const bare = (place: string) =>
  normalize(place)
    .replace(/'/g, " ")
    .replace(/^(?:(?:l|la|le|les|the|de|du|des|d|of|in|at|near|aeroports?|airports?|international|intl|ville|city) )+/, "")
    .replace(/(?: (?:international|intl|airport|aeroport))+$/, "")
    .replace(/ (?:airport|aeroport|international|intl) /g, " ")
    .trim();

/** The busiest airports of the countries people ask about: a country has too many to read them all. */
const HUBS: Record<string, string> = {
  AE: "OMDB OMAA", AR: "SAEZ SABE", AT: "LOWW", AU: "YSSY YMML", BE: "EBBR EBCI", BR: "SBGR SBGL", CA: "CYYZ CYVR", CH: "LSZH LSGG",
  CI: "DIAP", CL: "SCEL", CN: "ZBAA ZSPD ZGGG", CO: "SKBO", CU: "MUHA", CZ: "LKPR", DE: "EDDF EDDM EDDB", DK: "EKCH", DZ: "DAAG DAOO",
  EG: "HECA HEGN", ES: "LEMD LEBL LEPA", ET: "HAAB", FI: "EFHK", FR: "LFPG LFPO LFMN", GB: "EGLL EGKK EGSS", GR: "LGAV LGIR",
  HK: "VHHH", HR: "LDZA LDDU", HU: "LHBP", ID: "WIII WADD", IE: "EIDW", IL: "LLBG", IN: "VIDP VABB", IS: "BIKF", IT: "LIRF LIMC",
  JP: "RJTT RJAA RJBB", KE: "HKJK", KR: "RKSI RKSS RKPC", KW: "OKBK", LB: "OLBA", LU: "ELLX", MA: "GMMN GMMX GMAD", MG: "FMMI",
  MU: "FIMP", MX: "MMMX MMUN", MY: "WMKK", NL: "EHAM", NO: "ENGM", NZ: "NZAA", PE: "SPJC", PH: "RPLL", PL: "EPWA EPKK",
  PT: "LPPT LPPR", QA: "OTHH", RO: "LROP", RS: "LYBE", RU: "UUEE UUDD", SA: "OEJN OERK", SE: "ESSA", SG: "WSSS", SN: "GOBD",
  TH: "VTBS VTSP", TN: "DTTA DTTJ", TR: "LTFM LTAI LTFJ", TW: "RCTP", UA: "UKBB", US: "KATL KJFK KLAX", VN: "VVTS VVNB", ZA: "FAOR FACT",
};
const ALIASES: Record<string, string> = {
  angleterre: "GB", england: "GB", "grande bretagne": "GB", uk: "GB", usa: "US", etats: "US", "etats unis": "US", amerique: "US", america: "US", "the states": "US", "united states of america": "US", "etats unis d amerique": "US",
  "coree": "KR", korea: "KR", hollande: "NL", emirats: "AE", russie: "RU", turkey: "TR", "ivory coast": "CI", "czech republic": "CZ", birmanie: "MM", burma: "MM", "turquie": "TR",
};
let names: Map<string, string> | undefined;
/** The ISO code of a country named in French or English. */
export function countryCode(place: string): string | undefined {
  if (!names) {
    names = new Map(Object.entries(ALIASES));
    const letters = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
    for (const locale of ["fr", "en"]) {
      const regions = new Intl.DisplayNames([locale], { type: "region", fallback: "none" });
      for (const a of letters)
        for (const b of letters) {
          const name = regions.of(a + b);
          // Retired codes share a name with today's: "FX" must not take "France" from "FR".
          if (name && a + b !== "ZZ" && Intl.getCanonicalLocales("und-" + a + b)[0] === "und-" + a + b) names.set(normalize(name).replace(/[-']/g, " "), a + b);
        }
    }
  }
  return names.get(normalize(place).replace(/[-']/g, " "));
}

export interface Place {
  /** How to say it back: as asked, or the city a code stands for. */
  label: string;
  airports: Airport[];
  country?: boolean;
  /** Smaller airports that answer to the same name, to be named beside the main one. */
  others?: Airport[];
  /** No airport has that name: these have one that resembles it. */
  doubtful?: Airport[];
}

/** Cities served by airports whose own name does not say the city. */
const METRO: Record<string, string> = { tokyo: "HND NRT" };
/** French names of cities the catalogue only knows in English. */
const EXONYMS: Record<string, string> = { caire: "cairo" };

export async function findPlace(asked: string, signal: AbortSignal, identify = false): Promise<Place> {
  const qualified = normalize(asked).match(/^(.+?) (?:in|au|en|aux) (.+)$/);
  const region = qualified && countryCode(qualified[2].replace(/^the /, ""));
  const spoken = bare(qualified && region ? qualified[1] : asked);
  const place = EXONYMS[spoken] ?? spoken;
  const nothing = { label: asked, airports: [] };
  if (!place) return nothing;
  const country = !region && countryCode(place);
  if (country) {
    const codes = HUBS[country]?.split(" ");
    const airports = codes
      ? (await Promise.all(codes.map((code) => api.searchAirports(code, signal).then((hits) => hits.find((hit) => hit.icao === code)))))
          .filter((hit): hit is Airport => !!hit)
      : (await api.mapAirports(signal)).filter((hit) => hit.country === country && (hit as { airport_type?: string }).airport_type === "large_airport").slice(0, 3);
    if (airports.length) return { label: titled(place), airports, country: true };
  }
  if (identify && !region && Object.hasOwn(METRO, place)) {
    const airports = (await Promise.all(METRO[place].split(" ").map((code) => api.searchAirports(code.toLowerCase(), signal).then((hits) => hits.find((hit) => hit.iata === code)))))
      .filter((hit): hit is Airport => !!hit);
    if (airports.length) return { label: titled(place), airports };
  }
  /** The city itself before those it is part of: "Porto" is not Porto Seguro. */
  const itself = (hit: Airport) => hit.match !== "code" && normalize(cityOf(hit.city) ?? "") === place && hit.airport_type !== "heliport";
  const hits = [...await api.searchAirports(place, signal)].sort((a, b) => Number(itself(b)) - Number(itself(a)));
  // A code written after the name settles it: "Incheon ICN". In "Chiang Mai", MAI is only the name.
  const code = place.match(/^.+ \(?([a-z]{3,4})\)?$/)?.[1];
  if (code && !hits.some(itself)) {
    const hit = (await api.searchAirports(code, signal)).find((item) => item.match === "code");
    if (hit && (!region || hit.country === region)) return { label: cityOf(hit.city) || hit.iata || hit.icao, airports: [hit] };
  }
  const scoped = region ? hits.filter((hit) => hit.country === region) : hits;
  const exact = scoped.find((hit) => hit.match === "code");
  let others: Airport[] | undefined;
  let airports: Airport[];
  if (identify) {
    // "Goa" is a city and also Genoa's code: both are candidates. A code nobody shares stays alone.
    const named = scoped.filter((hit) => (hit.match === "name" || hit.match === "close") && hit !== exact);
    airports = exact ? [exact, ...named.filter((hit) => normalize(`${hit.name} ${hit.city ?? ""}`).split(/[^a-z]+/).includes(place))] : named;
    const main = airports.filter((hit) => hit.airport_type === "large_airport" && hit.scheduled_service);
    // Doha has two large airports, and one that everybody means.
    const hubs = main.length === 1 ? main : main.filter((hit) => HUBS[hit.country]?.split(" ").includes(hit.icao));
    if (!exact && hubs.length === 1 && airports.length > 1) {
      others = airports.filter((hit) => hit !== hubs[0]).slice(0, 3);
      airports = hubs;
    }
  } else airports = airportsOf(place, scoped);
  if (!airports.length) return { ...nothing, doubtful: lookalikes(scoped) };
  const [first] = airports;
  if (first.match === "close") {
    // Marseille's airport is in Marignane: say the name that was asked for.
    const city = cityOf(first.city);
    const says = (name: string) => normalize(name).split(/[ -]/).some((word) => word.length > 3 && place.split(" ").some((asked) => sameWord(asked, word)));
    return { label: city && (says(city) || !says(first.name)) ? city : first.name.replace(/ (?:International )?Airport\b.*$/i, ""), airports };
  }
  return { label: first.match === "code" ? cityOf(first.city) || first.iata || first.icao : titled(place), airports, ...(others ? { others } : {}) };
}

/** The airport a question Jet could not read still names: "je dois aller chercher ma soeur à Roissy ce soir". */
export async function placeWithin(question: string, signal: AbortSignal): Promise<Airport | undefined> {
  for (const place of placeAsked(question)) {
    const hit = (await api.searchAirports(bare(place), signal).catch(() => [])).find(({ match }) => match === "name" || match === "close");
    if (hit || signal.aborted) return hit;
  }
}

/** Only identity requests belong here. A report, route or timetable has its own resolver. */
export function airportIdentity(question: string) {
  const q = normalize(question).replace(/[?.!]+$/, "").trim()
    .replace(/,? (?:s'il (?:te|vous) plait|stp|svp|please)$/, "")
    .replace(/^(?:et|and|puis|ok|alors) /, "")
    .replace(/^(?:est-ce que )?(?:tu peux|peux-tu|pourrais-tu|can you|could you) (?:me |m')?(?:dire|donner|tell me|give me) /, "");
  // "The IATA code of Techo is TEH, right?": the premise is checked, not searched for.
  const premise = q.match(/^(?:(?:the|le) )?(?:(?:iata|icao|oaci) code|code (?:iata|icao|oaci)) (?:of|for|de|du|d') ?(.+?),? (?:is|est|c'est) [a-z]{3,4},? (?:right|correct|non|c'est ca|n'est-ce pas)$/)
    ?? q.match(/^(.+?)(?:'s)? (?:(?:iata|icao|oaci) code) is [a-z]{3,4},? (?:right|correct)$/);
  if (premise) return premise[1];
  // "No, I meant Dublin. What is its IATA code?"
  const corrected = q.match(/^(?:no|non),? (?:i meant|i mean|je voulais dire|je parlais de|je pensais a|plutot) (.+?)[.,;]? (?:(?:what is|what's|quel est) )?(?:(?:its|son) )?(?:(?:iata|icao|oaci) code|code (?:iata|icao|oaci))$/)?.[1];
  if (corrected) return corrected;
  // A four-letter code written in capitals is an ICAO code, whatever the verb.
  const icao = /\b[A-Z]{4}\b/.test(question) ? q.match(/^(?:locate|where is|where's|ou est) ([a-z]{4})$/)?.[1] : undefined;
  if (icao) return icao;
  if (/\b(vols?|flights?|arrivals?|departures?|departs?|meteo|weather|metar|taf|runways?|pistes?|delays?|retards?)\b/.test(q)) return;
  if (/^(?:does|do|can|are|est-ce|pourquoi|why)\b/.test(q) && !/^can you identify /.test(q)) return;
  if (/\b(?:meme aeroport|same airport|sont-ils|tous les aeroports)\b/.test(q)) return;
  const property = q.match(/^(?:which city does|what city does|quelle ville dessert|what is the time ?zone (?:of|at|for)|(?:donne|quel est) le fuseau horaire de|(?:can you )?identify|is) ([a-z]{3,4})(?: serve| and cite a source| a country or an airport code)?$/);
  if (property && (!q.startsWith("is ") || q.endsWith("airport code"))) return property[1];
  const code = q.replace(/ (?:exactement|please|svp)$/, "").match(/^(?:(?:what is|what's|give me|tell me|quel est|donne-moi|donne moi|c'est quoi) )?(?:(?:the|le) )?(?:(?:iata|icao|oaci|airport) code|code (?:iata|icao|oaci)) (?:for |of |de |du |d')?(.+)$/);
  const suffix = q.match(/^(.+?),? (?:iata|icao|oaci) code(?: please)?$/)?.[1].replace(/,$/, "");
  const location = q.match(/^([a-z]{3,4}),? c'est ou$/)?.[1];
  const subject = code?.[1] ?? suffix ?? location ?? q.replace(/^(?:trouve|cherche|ouvre|find|open|locate|where is|where's|ou est) /, "");
  const place = subject.replace(/^(?:(?:cet|cette|the|un|le) |l')/, "");
  const explicit = /^(?:airport|aeroport) .+|^.+ (?:airport|aeroport)$/.test(place);
  if (!code && !suffix && !location && !explicit && !/^(?:techo|kti|vdti)$/.test(place)) return;
  if (/\b(?:why|how|which|what|quels?|quelle|pourquoi|comment|nearest|closest|near me)\b/.test(place)) return;
  return place.replace(/^(?:airport|aeroport) (?=aeroport |airport )/, "");
}
