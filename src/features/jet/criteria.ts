import { readDuration, type Duration } from "./duration";
import type { Flight } from "../../shared/types";
import { families } from "./actions";
import operators from "./operators.json";
import { countryCode } from "./airportSearch";
import { namesOf } from "./metros";
import { normalize } from "./places";
import { sameWord } from "./understand";

/** What to look for among the visible aircraft. Every field narrows the search; docs/adr/0020. */
export interface Criteria {
  duration?: Duration;
  near?: string;
  heading?: number;
  /** ISO countries of the operator, comma-separated: never the registration or the airport. */
  country?: string;
  airline?: string;
  /** ICAO type codes, their common start or a manufacturer, comma-separated. */
  type?: string;
  military?: boolean;
  minFt?: number;
  maxFt?: number;
  /** A place, by name or code. */
  to?: string;
  from?: string;
  moving?: "climbing" | "descending";
  /** A country, a continent or a sea the aircraft is above. */
  over?: string;
  /** `from` and `to` in either direction. */
  either?: boolean;
  /** A ranking of what matches instead of one aircraft. */
  top?: Top;
  /** Cargo airlines only. */
  cargo?: boolean;
  privateJet?: boolean;
  /** The next flight was asked for: the timetable has it, this search has those already in the air. */
  next?: boolean;
  sort?: Sort;
  /** Search every aircraft in the world, not only the view. */
  world?: boolean;
  /** Open the one found, not only show its card. */
  open?: boolean;
  /** Show one as a card, or filter the map on all of them. */
  mode: "find" | "filter";
}
export type Sort = "largest" | "smallest" | "highest" | "lowest" | "fastest" | "slowest" | "longest" | "shortest";
export type Top = "airlines" | "airports" | "destinations" | "origins";
type Slots = Omit<Criteria, "mode">;

export const OPERATORS = operators as unknown as Record<string, [country: string, name: string]>;

/** Words for "from this country", French then English. Endings and small typos are handled below. */
const NATIONALITIES = `AE emirien emirati;AR argentin argentinian;AT autrichien austrian;AU australien australian;BE belge belgian;BR bresilien brazilian;
BG bulgare bulgarian;CA canadien canadian;CH suisse helvetique swiss;CL chilien chilean;CN chinois chinese;CO colombien colombian;CY chypriote cypriot;CZ tcheque czech;
DE allemand german;DK danois danish;DZ algerien algerian;EE estonien estonian;EG egyptien egyptian;ES espagnol spanish;ET ethiopien ethiopian;FI finlandais finnois finnish;
FR francais french;GB anglais britannique british english;GR grec grecque greek;HK hongkongais;HR croate croatian;HU hongrois hungarian;ID indonesien indonesian;IE irlandais irish;
IL israelien israeli;IN indien indian;IS islandais icelandic;IT italien italian;JP japonais japanese;KE kenyan;KR coreen korean;KW koweitien kuwaiti;LB libanais lebanese;LT lituanien lithuanian;
LU luxembourgeois;LV letton latvian;MA marocain moroccan;MT maltais maltese;MX mexicain mexican;MY malaisien malaysian;NL neerlandais hollandais dutch;NO norvegien norwegian;
NZ neozelandais;PH philippin filipino;PK pakistanais pakistani;PL polonais polish;PT portugais portuguese;QA qatari qatarien;RO roumain romanian;RS serbe serbian;RU russe russian;
SA saoudien saudi;SE suedois swedish;SG singapourien singaporean;SN senegalais senegalese;TH thailandais thai;TN tunisien tunisian;TR turc turque turkish;TW taiwanais taiwanese;
UA ukrainien ukrainian;US americain american etatsunien;VN vietnamien vietnamese;ZA sudafricain`
  .split(";")
  .flatMap((entry) => {
    const [country, ...words] = entry.trim().split(" ");
    return words.map((word) => [word, country] as const);
  });
const NATIONALITY = new Map(NATIONALITIES);

function distance(a: string, b: string) {
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++) next[j] = Math.min(next[j - 1] + 1, row[j] + 1, row[j - 1] + Number(a[i - 1] !== b[j - 1]));
    row = next;
  }
  return row[b.length];
}
/** The closest entry of a word list, if it is close enough to be a typo. */
function closest(word: string, list: readonly string[]) {
  const allowed = word.length >= 8 ? 2 : word.length >= 6 ? 1 : 0;
  let best: string | undefined;
  let least = allowed + 1;
  for (const known of list) {
    if (Math.abs(known.length - word.length) > allowed || known[0] !== word[0]) continue;
    const gap = distance(word, known);
    if (gap < least) [best, least] = [known, gap];
  }
  return best;
}
const endings = (word: string) => [word, word.replace(/s$/, ""), word.replace(/e?s?$/, ""), word.replace(/nes?$/, ""), word.replace(/tes?$/, "")];
export function nationality(word: string) {
  for (const form of endings(word)) if (NATIONALITY.has(form)) return NATIONALITY.get(form);
  if (KNOWN_WORDS.has(word)) return undefined;
  const bare = word.length > 6 ? word.replace(/(?:nes|es|ne|e|s)$/, "") : word;
  const close = closest(bare, NATIONALITIES.map(([name]) => name)) ?? closest(word, NATIONALITIES.map(([name]) => name));
  return close && NATIONALITY.get(close);
}

/** Words that carry no criterion of their own. Anything else is something this parser did not understand. */
export const KNOWN_WORDS = new Set(
  `trouve trouver trouves cherche chercher recherche garde garder laisse keep montre montrer montres affiche afficher filtre filtrer donne donner vois voir voudrais veux veut aimerais existe
 moi me nous toi tu te peux pourrais peut je j ai as a t y il elle ils en est ce que qu quoi c qui quel quels quelle quelles lequel laquelle
 un une des du de la le les l d s au aux ou sur dans et avec par pour plus tres pas aussi bien alors seulement uniquement juste tous toutes tout toute
 vol vols avion avions appareil appareils compagnie compagnies aerienne aeriennes aerien ligne lignes
 ici la vue ecran carte zone coin moment actuellement maintenant cette cet mon ma visible visibles autour proche stp svp plait s te vous ciel
 volent vole volant passe passent circulent va vont
 find search show me filter give get list display see look for want would like can could you please i there is are any some the an of in on at my this view map screen area right now here currently
 and chez ca which what who one ones only just all flight flights plane planes aircraft airplane airplanes airline airlines carrier carriers company companies flying being s that jet sky`
    .split(/\s+/),
);
const FLIGHT_WORDS = ["compagnie", "compagnies", "aerienne", "aeriennes", "avions", "appareil", "aircraft", "airline", "airlines", "carrier", "company", "flights", "planes"];
const HERE = /\b(?:ici|vue|ecran|carte|zone|coin|visibles?|here|view|map|screen|area)\b/;

/** ICAO codes for a type as people write it. */
export const typeCodes = (written: string) => {
  const name = written.replace(" ", "");
  return families[name] || families["b" + name] || name.toUpperCase();
};
export const TYPES: [RegExp, string][] = [
  [/\b(?:jumbos?(?: jets?)?)\b/, "B74"],
  [/\b(?:airbus )?(a ?(?:220|3[1-8]0|319|321))s?\b/, ""],
  [/\b(?:boeings? )?(?:b ?)?(7[0-8]7)s?\b/, ""],
  [/\batrs?(?: ?[47]2)?\b/, "AT4, AT7"],
  [/\b(?:embraer )?(e1[79][05]|e2[79]5)s?\b/, ""],
  [/\b(a[123]\d[nk]|a35k|b[37][0-9][0-9a-z]|b7[0-9][a-z]|at7\d|crj\w|dh8[a-d]|e75[ls]|c17|c130|a400|gl[5-8]t|glex)\b/, ""],
  [/\b(airbus|boeing|embraer|bombardier|cessna|dassault|gulfstream|pilatus)s?\b/, ""],
];
export const SORTS: [RegExp, Sort][] = [
  [/\b(?:le |la |les |the )?(?:plus (?:gros|grosse|grand|grande)s?|biggest|largest)\b/, "largest"],
  [/\b(?:le |la |les |the )?(?:plus petite?s?|smallest)\b/, "smallest"],
  [/\b(?:le |la |les |the )?(?:plus (?:haute?s?)|highest)\b/, "highest"],
  [/\b(?:le |la |les |the )?(?:plus (?:basse?s?|bas)|lowest)\b/, "lowest"],
  [/\b(?:le |la |les |the )?(?:plus (?:rapides?|vite)|fastest)\b/, "fastest"],
  [/\b(?:le |la |les |the )?(?:plus (?:lente?s?|lentement)|slowest)\b/, "slowest"],
];
const TO = "vers|pour|a destination d(?:es|e|u)?|en direction d(?:es|e|u)?|(?:qui )?(?:vont|va|allant|arrivent|arrivant|atterrissent|se posent)(?: bientot)? (?:a|au|aux|en|vers)|qui (?:arrive|atterrit|se pose)(?: bientot)? (?:a|au|aux|en)|(?:going|headed|bound|flying) (?:to|for)|(?:landing|arriving) (?:at|in)|to";
const FROM = "au depart d(?:e|u|es)?|depuis|en provenance d(?:es|e|u)?|(?:qui )?(?:viennent|vient|venant|partent|partant|partis?) d[eu]|(?:coming|departing|departed) from|from";
const END = "(?= (?:ici|la|here|now|soon|bientot|maintenant|actuellement|en ce moment|stp|svp|please)\\b| (?:" + FROM + "|" + TO + ") |$)";
const toPlace = new RegExp(`\\b(?:${TO}) (.+?)${END}`);
const fromPlace = new RegExp(`\\b(?:${FROM}) (.+?)${END}`);

export const plain = (text: string) => normalize(text).replace(/œ/g, "oe").replace(/[^a-z0-9]+/g, " ").trim();
const GENERIC_END = / (?:air lines|airlines?|airways|aviation|international|lines|cargo)$/;
/** Names too ordinary to stand for an airline on their own. */
const COMMON = new Set(["hello", "mango", "peach", "viva", "niki", "l", "88", "direct", "national", "regional", "royal", "central", "air", "american", "euroline", "city"]);

const catalogue = new Map(Object.values(OPERATORS).map(([, name]) => [plain(name), name]));
/** "Qatar" for Qatar Airways, whether or not one of its aircraft is in view. A brand two airlines share names neither. */
const brands = new Map<string, string | null>();
for (const [, name] of Object.values(OPERATORS)) {
  if (!/ (?:airlines?|airways|air lines)$/i.test(name)) continue;
  const brand = plain(name).replace(/ (?:air lines|airlines?|airways)$/, "");
  if (brand.length > 3 && !catalogue.has(brand) && !nationality(brand)) brands.set(brand, brands.has(brand) ? null : name);
}
/** "Un vol pour Alaska" and "from Qatar" name places. */
const PLACE_BEFORE = "(?:to|from|in|at|near|over|for|de|du|vers|pour|a|au|aux|en|depuis|sur|pres de)";
export function airlineIn(q: string, traffic: readonly Flight[]) {
  const names = new Map(catalogue);
  for (const flight of traffic) {
    const name = flight.airline_name?.trim();
    if (!name) continue;
    names.set(plain(name), name);
    const brand = plain(name).replace(GENERIC_END, "");
    if (brand.length > 2 && !nationality(brand)) names.set(brand, brand.length === plain(name).length ? name : brand);
  }
  for (const [brand, name] of brands)
    if (name && !names.has(brand) && ` ${q} `.includes(` ${brand} `) && !new RegExp(`\\b${PLACE_BEFORE} ${brand}\\b`).test(q)) names.set(brand, name);
  let best = "";
  for (const known of names.keys())
    if (known.length > best.length && known.length > 2 && !COMMON.has(known) && !NATIONALITY.has(known) && ` ${q} `.includes(` ${known} `)) best = known;
  return best ? { words: best, name: names.get(best)! } : undefined;
}

/** Another one of the same: "un autre", "le suivant", "next one". */
export const AGAIN = /^(?:(?:et|montre|trouve|donne|affiche|show|find|give)(?: (?:moi|m|me))?(?: en)? )?(?:(?:un|une|the|le|la) )?(?:autres?|another|suivante?|next|encore(?: une?)?|again)(?: (?:one|vol|avion|flight|plane))?(?: (?:stp|svp|please))?$/;
/** The flight just shown: "ouvre ce vol", "ouvre-le", "select it". */
export const OPEN_LAST = /^(?:ouvre|ouvrir|ouvres|selectionne|choisis|suis|montre|affiche|voir|open|select|follow|show)(?: (?:moi|me))? (?:le|la|celui la|celui ci|celle la|(?:ce|cet|le|this|that|the) (?:vol|avion|flight|plane|one)|it|this|that)(?: (?:sur la carte|on the map))?(?: (?:stp|svp|please))?$/;
export const isAgain = (question: string) => AGAIN.test(plain(question));
export const opensLast = (question: string) => OPEN_LAST.test(plain(question));
const SIGNS: Record<string, string> = { ">=": "at least", "≥": "at least", "<=": "at most", "≤": "at most", ">": "more than", "<": "less than" };

/**
 * Reads a search when the whole sentence is understood. One unknown word and the question goes to the
 * model instead: half a request must never be carried out as if it were the whole one.
 */
export function parse(question: string, traffic: readonly Flight[], previous?: Criteria): Criteria | undefined {
  // Signs are lost with the punctuation, and ">5 hours" would then read as exactly five.
  const spelled = question.replace(/(?:>=|≥|<=|≤|>|<)\s*(?=\d+\s*(?:h|min))/gi, (sign) => ` ${SIGNS[sign.trim()]} `);
  let q = plain(spelled).replace(/^(?:jet |ok |dis )+/, "");
  q = q.replace(/^(?:pick|find) (?:an aircraft|a flight|a plane) that took off (?:in|from) (.+) and open it$/, "open a flight from $1");
  if (previous && AGAIN.test(q)) return { ...previous, mode: "find" };
  if (previous && /^(?:et maintenant|what about now|and now)$/.test(q)) return previous;
  if (previous?.from && previous.to && /^(?:et |and )?(?:dans (?:le sens inverse|l autre sens)|en sens inverse|the other way(?: a?round)?|(?:the )?(?:reverse|opposite)(?: (?:it|route|direction|way))?|l inverse|(?:et )?le retour|vice versa)$/.test(q)) {
    const next = { ...previous, from: previous.to, to: previous.from };
    delete next.open;
    return next;
  }
  if (previous?.duration && /^(?:non je parle du |plutot |i mean )?(?:temps restant|remaining time|temps ecoule|elapsed time|duree totale|total duration)$/.test(q)) {
    const kind = /restant|remaining/.test(q) ? "remaining" : /elapsed|ecoule/.test(q) ? "elapsed" : "total";
    return { ...previous, open:false, duration: { ...previous.duration, kind } };
  }
  if (previous && /^(?:sans limite d altitude|remove (?:the )?altitude (?:limit|restriction))$/.test(q)) {
    const next = { ...previous };
    delete next.minFt;
    delete next.maxFt;
    delete next.open;
    return Object.keys(next).some(key=>key!=="mode" && key!=="world") ? next : undefined;
  }
  q = q.replace(/^(depuis|from) ([a-z ]{2,30}) (trouve|cherche|montre|find|show) (.+)$/, "$3 $4 $1 $2");
  const asked = q;
  const entire = /\b(?:sur tout(?:e)? la carte|on the (?:whole|entire) map|across the map)\b/;
  if (previous && entire.test(q) && !q.replace(entire,"").trim()) {
    const next = { ...previous, world: true, mode: "find" as const };
    delete next.near;
    delete next.from;
    delete next.to;
    delete next.open;
    return next;
  }
  q = q.replace(/\b(?:flight level|niveau de vol) (?=\d)/,"fl").replace(entire, "worldwide").replace(/\bvol direct de /,"vol de ").replace(/\b(?:airborne )?nonstop from /,"flight from ");
  if (previous) q = q.replace(/^(?:un autre|another)(?: avec| with)? /,"et ");
  const timed = readDuration(q);
  // With a duration, "qui arrive en Asie" can only be a destination, never a question about a timetable.
  if (timed) q = timed.rest
    .replace(/\b(?:arrive|arrivera|atterrit|atterrira|se pose|se posera) (?=(?:a|au|aux|en) )/, "arrivant ")
    .replace(/\b(?:will )?(?:lands?|arrives?) (?=(?:in|at) )/, "arriving ");
  const followUp = !!previous && /^(?:et|and|ou|plutot|what about|how about|only|seulement|uniquement|above|below|sous|au dessus) /.test(q);
  if (followUp) q = q.replace(/^(?:what|how) about /, "");
  // "Combien d'A380 a Emirates ?" is about a fleet, not about the map.
  let inAir = false;
  if (/\b(?:combien|how many)\b/.test(q)) {
    // "En vol en ce moment" asks about the sky, wherever it is; a fleet count does not say that.
    inAir = !HERE.test(q) && /\b(?:en vol|en ce moment|actuellement|in the air|right now|flying now)\b/.test(q);
    if (!HERE.test(q) && !inAir) return;
    q = q.replace(/\b(?:combien|how many)\b/, " ").replace(/\b(?:en vol|in the air|flying now)\b/, " ");
  }
  if (/\ba vole\b/.test(q)) return;
  const slots: Slots = timed ? { duration: timed.duration } : {};
  const take = (pattern: RegExp) => {
    const match = q.match(pattern);
    if (match) q = q.replace(match[0], " ").replace(/\s+/g, " ").trim();
    return match;
  };
  take(/\b(?:without opening it|sans l ouvrir)$/);
  const direction = take(/\b(?:heading|flying|cap au|vers le) (north|south|east|west|nord|sud|est|ouest)\b/);
  if (direction) slots.heading = ["north","east","south","west","nord","est","sud","ouest"].indexOf(direction[1]) % 4 * 90;
  const near = take(/\b(?:near|pres de|a proximite de) ([a-z][a-z ]{1,35})$/);
  if (near && !/^(?:me|moi)$/.test(near[1])) slots.near = near[1];
  const world = !!take(/\b(?:(?:dans|sur) (?:le monde|toute la planete)|(?:du|au) monde|in the world|worldwide)\b/) || inAir;
  const opens = /\b(?:ouvre|ouvres|ouvrir|open|suis|follow)\b/.test(q);
  if (opens) while (take(/\b(?:m )?(?:ouvre|ouvres|ouvrir|open|suis|follow)\b/));

  const altitude = /\b(?:(?:volant |flying )?(?:(au dessus|plus haut que|above|over)|(en dessous|sous|plus bas que|below|under)))(?: d[eu]| of)? (?:(?:fl|niveau) ?(\d{2,3})|(\d{1,2} \d{3}|\d{3,5}) ?(ft|pieds|feet|m|metres|meters)?)\b/;
  for (let height = take(altitude); height; height=take(altitude)) {
    const value = height[3] ? +height[3] * 100 : +height[4].replace(" ", "");
    const feet = Math.round(/^m/.test(height[5] ?? "") ? value * 3.28084 : value);
    if (height[1]) slots.minFt = Math.max(slots.minFt ?? 0,feet);
    else slots.maxFt = Math.min(slots.maxFt ?? Infinity,feet);
    if (slots.minFt != null && slots.maxFt != null) {
      if (slots.minFt >= slots.maxFt) return;
      take(/\b(?:mais|but)\b/);
    }
  }
  const airline = airlineIn(q, traffic);
  if (airline) {
    take(new RegExp(`\\b${airline.words}\\b`));
    slots.airline = airline.name;
  }
  const types: string[] = [];
  for (const [pattern, codes] of TYPES) {
    for (let match = take(pattern); match; match = take(pattern)) {
      const type = codes || typeCodes(match[1] ?? "");
      if (!types.includes(type)) types.push(type);
    }
  }
  if (types.length) slots.type = types.join(", ");
  if (take(/\b(?:militaires?|military|armee|air force)\b/)) slots.military = true;
  for (const [pattern, sort] of SORTS) if (!slots.sort && take(pattern)) slots.sort = sort;
  if (take(/\b(?:en descente|descendent|descend|descendant|descending)\b/)) slots.moving = "descending";
  if (take(/\b(?:en montee|montent|climbing)\b/)) slots.moving = "climbing";
  const frenchRoute = take(/\b(?:vol|avion) de ([a-z][a-z -]{2,40}?) a ([a-z][a-z -]{2,40})(?:\?|$)/);
  const from = frenchRoute?.[1] ?? take(fromPlace)?.[1];
  const to = frenchRoute?.[2] ?? take(toPlace)?.[1];
  const countries: string[] = [];
  const unknown: string[] = [];
  for (const word of q.split(" ")) {
    if (!word || KNOWN_WORDS.has(word)) continue;
    const country = nationality(word);
    if (country) {
      if (!countries.includes(country)) countries.push(country);
    } else if (!closest(word, FLIGHT_WORDS)) unknown.push(word);
  }
  if (unknown.length || countries.length > 4) return;
  if (countries.length) slots.country = countries.join(",");
  for (const [field, value] of [["to", to], ["from", from]] as const) {
    if (!value) continue;
    const place = value.replace(/^(?:(?:l|la|le|les|the|de|du|des|d|aeroports?|airports?) )+/, "");
    // "Pour moi" and "to see" name no place.
    if (!/^[a-z][a-z ]{2,40}$/.test(place) || place.split(" ").every((word) => KNOWN_WORDS.has(word)) || nationality(place)) return;
    slots[field] = place;
  }
  if (!Object.keys(slots).length) return;
  if (followUp) return merge(previous!, slots);

  const verb = /\b(?:trouve[rs]?|(?:re)?cherche[r]?|montre[rs]?|affiche[r]?|filtre[r]?|donne[r]?|voir|vois|veux|voudrais|garde[r]?|laisse[r]?|keep|find|search|show|filter|give|display|see|want|list)\b/.test(asked);
  const about = /\b(?:vols?|avions?|appareils?|compagnies?|comapgnies?|flights?|planes?|aircraft|airlines?|carriers?)\b/.test(asked);
  // "Ouvre Nice" is a place to fly to; "ouvre un vol pour Nice" asks for one of its flights.
  if (opens && !slots.duration && !(slots.type || (about && (slots.from || slots.to || slots.airline || slots.country)))) return;
  const constrainedRank = slots.sort && (slots.minFt != null || slots.maxFt != null || slots.moving);
  if (!constrainedRank && !opens && !verb && !about && !slots.duration && !(slots.from && slots.to && asked.includes("nonstop")) && !HERE.test(asked)) return;
  // The biggest aircraft there is, or the biggest one here? Without a hint, that is general knowledge.
  const aloft = /\b(?:en vol|dans le ciel|en ce moment|actuellement|in the (?:air|sky)|right now|flying(?: now)?)\b/.test(asked);
  if (!constrainedRank && (slots.sort === "largest" || slots.sort === "smallest") && !verb && !HERE.test(asked) && !aloft) return;
  const shows = /\b(?:filtre[r]?|filter|uniquement|seulement|only)\b/.test(asked)
    || (/\b(?:montre[rs]?|affiche[r]?|voir|show|display|see)\b/.test(asked) && !/\b(?:un|une|one|a|an)\b/.test(asked.replace(/\b(?:y )?a t (?:il|elle)\b/g, "")));
  // "Le plus rapide du monde" with nothing else is general knowledge, not a search of the sky right now.
  if (!constrainedRank && world && slots.sort && !verb && !/\b(?:en vol|en ce moment|actuellement|right now|flying)\b/.test(asked)) return;
  return { ...slots, ...(world ? { world } : {}), ...(opens ? { open: true } : {}), mode: !opens && !world && shows && filterable(slots) ? "filter" : "find" };
}

/** A route, a ranking or a movement cannot be expressed as a map filter. */
const filterable = (slots: Slots) => !slots.near && !slots.over && !slots.top && !slots.cargo && !slots.privateJet && slots.heading == null && !slots.duration && !slots.to && !slots.from && !slots.sort && !slots.moving;

function merge(previous: Criteria, slots: Slots): Criteria {
  const next = { ...previous, ...slots };
  if (!slots.open) delete next.open;
  if (slots.country && !slots.airline) delete next.airline;
  if (slots.airline && !slots.country) delete next.country;
  if (next.mode === "filter" && !filterable(next)) next.mode = "find";
  return next;
}

const SORT_NAMES = new Set<unknown>(SORTS.map(([, sort]) => sort));
const FIELDS = new Set(["do", "mode", "world", "open", "country", "airline", "type", "military", "minFt", "maxFt", "minM", "maxM", "to", "from", "moving", "sort", "over", "either", "cargo", "privateJet", "top"]);
const TOPS = new Set<unknown>(["airlines", "airports", "destinations", "origins"]);
/** "10 000 m", but not "10 000 ft": the model tends to copy the number and drop the unit. */
const inMetres = (question: string, value: number) =>
  [...normalize(question).replace(/(\d)[ \u00a0\u202f.,](?=\d{3}\b)/g, "$1").matchAll(/(\d+) ?m(?:etres?|eters?)?\b/g)].some((match) => +match[1] === value);
const COUNTRIES = new Set(Object.values(OPERATORS).map(([country]) => country));

/** The question names a type or a maker. The model likes to add the most common one in view. */
const NAMES_A_TYPE = /\d{3}|\b(?:airbus|boeings?|embraer|bombardier|cessna|dassault|gulfstream|pilatus|atr|crj|dash|falcon|global|learjet|beech\w*|piper|cirrus|jumbos?|dreamliners?|superjumbos?|concorde|antonov|c ?1[37]0?)\b/;

/** The visitor wrote that place, give or take a typo: the model must not bring its own. */
export function named(place: string, question: string) {
  const asked = plain(question).split(" ");
  // Short words ("new", "de") prove nothing alone, and one mistyped is no reason to refuse the rest.
  const written = (name: string) => {
    const words = name.split(" "), long = words.filter((word) => word.length > 3);
    return (long.length ? long : words).every((word) => asked.some((other) => other === word || (word.length > 3 && other.length > 3 && sameWord(word, other))));
  };
  return namesOf(plain(place)).some(written)
    || (!!countryCode(place) && asked.some((_, i) => [1, 2, 3].some((n) => countryCode(asked.slice(i, i + n).join(" ")) === countryCode(place))));
}

/** Checks a search proposed by the model. One unexpected field and all of it is refused. */
export function fromProposal(input: unknown, question: string, previous?: Criteria): Criteria | undefined {
  if (!input || typeof input !== "object") return;
  const a = input as Record<string, unknown>;
  if (a.do !== "search" || Object.keys(a).some((key) => !FIELDS.has(key))) return;
  const q = normalize(question);
  if (readDuration(plain(question))) return;
  if (/\b(?:rain\w*|snow\w*|weather|forecast|wind|pleu\w*|pluie|neige\w*|meteo|vent|metar|taf|qnh)\b/.test(plain(question))) return;
  const geography = /\b(?:au-dessus de|au dessus de|survole\w*|over|above) [\p{L}]/u;
  if ((a.to || a.from) && geography.test(q) && !toPlace.test(q) && !fromPlace.test(q)) return;
  const slots: Slots = {};
  const words = (value: unknown) => (typeof value === "string" && /^[\p{L}\p{N}][\p{L}\p{N}' .,&!-]{1,39}$/u.test(value.trim()) ? value.trim() : undefined);
  const feet = (value: unknown) => (typeof value === "number" && value >= 0 && value <= 60_000 ? Math.round(value) : undefined);
  const given = (value: unknown) => value !== undefined && value !== null && value !== "" && value !== false;
  if (given(a.country)) {
    const list = typeof a.country === "string" ? a.country.toUpperCase().split(/[ ,]+/) : [];
    if (!list.length || list.length > 4 || list.some((country) => !COUNTRIES.has(country))) return;
    slots.country = /\bscandinav/.test(q) && list.every(code => ["NO","SE","DK"].includes(code)) ? "NO,SE,DK" : list.join(",");
  }
  for (const key of ["airline", "to", "from", "over"] as const) {
    if (!given(a[key])) continue;
    const value = words(a[key]);
    if (!value) return;
    if (key !== "airline" && !named(value, question)) return;
    // "York" out of "New York".
    if (key !== "airline" && new RegExp(`\\bnew ${plain(value)}\\b`).test(plain(question))) return;
    slots[key] = key === "airline" ? value : normalize(value);
  }
  if (given(a.type) && (previous?.type || NAMES_A_TYPE.test(normalize(question)))) {
    const name = words(a.type)?.toLowerCase();
    if (!name || !/^[a-z0-9, -]{2,24}$/.test(name)) return;
    slots.type = families[name] ?? families["b" + name] ?? name.toUpperCase();
  }
  if (given(a.top)) {
    if (!TOPS.has(a.top)) return;
    slots.top = a.top as Top;
  }
  for (const key of ["world", "open", "either", "cargo", "privateJet"] as const) {
    if (!given(a[key])) continue;
    if (a[key] !== true) return;
    slots[key] = true;
  }
  if (given(a.military)) {
    if (a.military !== true) return;
    slots.military = true;
  }
  const hasAltitude = (value: unknown) => {
    if (typeof value !== "number") return false;
    const compact = normalize(question).replace(/(\d)[ \u00a0\u202f.,](?=\d{3}\b)/g, "$1");
    return new RegExp("\\b" + value + "\\s*(?:ft|feet|foot|pieds?|m|metres?|meters?)\\b", "i").test(compact);
  };
  for (const key of ["minFt", "maxFt"] as const) {
    if (!given(a[key])) continue;
    if (!hasAltitude(a[key]) && previous?.[key] !== a[key]) return;
    const value = feet(inMetres(question, a[key] as number) ? (a[key] as number) * 3.28084 : a[key]);
    if (value === undefined) return;
    slots[key] = value;
  }
  for (const [key, field] of [["minM", "minFt"], ["maxM", "maxFt"]] as const) {
    if (!given(a[key])) continue;
    if (!hasAltitude(a[key])) return;
    const value = typeof a[key] === "number" ? feet(a[key] * 3.28084) : undefined;
    if (value === undefined) return;
    slots[field] = value;
  }
  if (given(a.moving)) {
    // "Still flying" is not "climbing": only the visitor's own word counts.
    if (/\b(?:climb\w*|descend\w*|en montee|mont(?:e|ent|ant)|en descente|taking off|decoll\w*|landing|atterri\w*)\b/.test(q)) {
      if (a.moving !== "climbing" && a.moving !== "descending") return;
      slots.moving = a.moving;
    }
  }
  if (given(a.sort)) {
    const byRoute = a.sort === "longest" || a.sort === "shortest";
    if (!byRoute && (!SORT_NAMES.has(a.sort) || (previous?.sort !== a.sort && !SORTS.some(([pattern, sort]) => sort === a.sort && pattern.test(q))))) return;
    slots.sort = a.sort as Sort;
  }
  if (!Object.keys(slots).length) return;
  // The map only changes when the visitor asked to see it change.
  const shows = /\b(?:filtr\w*|filter|affich\w*|montr\w*|voir|gard\w*|laiss\w*|only|show|display|see|keep)\b/i.test(normalize(question));
  const mode = a.mode === "filter" && shows && filterable(slots) ? "filter" : "find";
  // The whole sky, unless the visitor speaks of what is on the screen.
  if (mode === "find" && (slots.airline || slots.type || slots.sort) && !HERE.test(q)) slots.world = true;
  return { ...slots, mode };
}
