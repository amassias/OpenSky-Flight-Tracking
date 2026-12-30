import type { Airport, Flight } from "../../shared/types";
import { countryCode } from "./airportSearch";
import { airlineIn, KNOWN_WORDS, nationality, plain, SORTS, TYPES, typeCodes, type Criteria, type Top } from "./criteria";
import { flightAsked } from "./flightLookup";
import { regionOf } from "./regions";
import { oneTypo } from "./understand";
import { endOf, isWorldwide } from "./worldRoutes";

/*
 * Questions about traffic anywhere: "paris to new york", "Lufthansa flights over Spain", "which airlines fly to
 * Tokyo". People leave out the small words, so what is left once everything known is taken out may be the place
 * itself. Such a reading is a guess, checked against the airports before it counts.
 */
export interface WorldAsk {
  criteria: Criteria;
  /** Words that should name two places in a row: "paris new york". */
  pair?: string;
  /** A place was read without the word that introduces it. */
  guess?: boolean;
}

/** Questions these words belong to are not about who is in the air. */
const ELSEWHERE = /\b(?:why|pourquoi|comment|how (?:long|far|much|do|does|to|can)|price|prix|cheap(?:est)?|cher|ticket|billet|book|reserver?|tomorrow|demain|yesterday|hier|week|semaine|month|mois|schedules?|horaires?|timetable|delay(?:s|ed)?|retards?|weather|meteo|metar|taf|duration|duree|distance|temps|time|hours?|heures?|minutes?|min|h|history|historique|codes?|gate|porte|terminal|runways?|pistes?|compare|difference|safest|best|meilleure?s?|crash\w*|accidents?|explain|explique|translate|traduis|yesterday|usually|habituellement|route|filtre\w*|filter|ouvre|open|cancel\w*|annul\w*|emergenc\w*|urgences?|squawk|not|pas|sans|without|except|sauf)\b/;
const HERE = /\b(?:ici|vue|ecran|carte|zone|coin|visibles?|here|view|map|screen|area|near|pres|proche|autour|around|closest|nearest|(?:pres|autour|dessus|proche|cote) de moi|(?:near|around|above|over|to) me|tete|my|maison|house|chez)\b/;
/** Other features own these: a definition, a past day, the map's filters, the flight on screen. */
const NOT_A_SEARCH = new RegExp([
  "^(?:what(?: is| s| are)|qu est ce qu(?:e|un|une)?(?: c est)?(?: qu)?|c est quoi) (?:an? |une? |the |le |la |les )?(?:cargos?|freighters?|private jets?|jets? prives?|avions? cargos?)(?: planes?| aircraft| jets?| flights?)?$",
  "\\b(?:departed|landed|arrived|took off|flew|(?:ont|a|sont|est) (?:decolle|atterri|parti|arrive)e?s?)\\b.*\\b(?:today|aujourd hui|this morning|ce matin)\\b",
  "^(?:show|display|keep|affiche|montre|garde|laisse)(?: moi| me)? (?:only|just|seulement|uniquement|que)\\b(?!.*\\b(?:to|from|over|vers|pour|depuis|dessus)\\b)",
  "\\b(?:ce|cet|this|that) (?:vol|avion|appareil|flight|plane|aircraft)\\b(?! de\\b)|\\b(?:is|does|will) it (?:go|fly|head|land|arriv|com|leav|from|to|bound)\\w*|\\b(?:va|vient|arrive|part) t (?:il|elle)\\b|^(?:est ce qu )?(?:il|elle) (?:va|vient|part|arrive|vole)\\b",
].join("|"));
const NOW = /\b(?:right now|at (?:the|this) moment|currently|now|en ce moment|actuellement|maintenant|in the (?:air|sky)|in flight|en (?:plein )?vol|en l air|en lair|en train de voler|at present|just now|en vole|dans (?:le ciel|les airs)|live|airborne|today|aujourd hui|ce soir|tonight|rn|atm|yet|still|encore|deja|toujours|tjs|dans le ciel|en cours|a l instant)\b/g;
const WORLD = /\b(?:worldwide|(?:in|around|across|all over) the (?:whole |entire )?world|(?:dans|a travers|sur) (?:le monde(?: entier)?|toute la planete)|du monde(?: entier)?|globally|anywhere|n importe ou)\b/g;

/** Common words worth reading through a typo, and the countries and airlines people name most. */
const SPELLED = `volent quelles quels which flying flights flight planes plane aircraft airplanes airborne worldwide between heading leaving departing departures arriving arrivals landing airports airport airlines airline airways currently moment country
 avions avion vols compagnies compagnie aeroports aeroport combien depart partent partis parties destination direction survolent survole dessus monde actuellement maintenant cherche trouve montre frequentes atterrissent entre right going above across
 turkey turquie canada morocco maroc spain espagne italy italie germany allemagne greece grece france japan japon china chine india brazil bresil mexico mexique portugal algeria algerie tunisia tunisie egypt egypte australia australie europe africa afrique asia america amerique colombie colombia peru perou senegal norway norvege sweden suede iceland islande ireland irlande suisse switzerland belgique croatia croatie thailand thailande vietnam indonesia indonesie korea atlantic atlantique pacific pacifique mediterranean mediterranee
 emirates ryanair lufthansa qantas iberia vueling easyjet transavia finnair jetblue etihad southwest american british singapore turkish ethiopian indigo cathay`.split(/\s+/);
/** Real words and cities a letter away from one of those. */
const NOT_A_TYPO = new Set("america american african africain italian italien indian pacific asian grande frank france frances planer verol bergen turin turing alger pairs paris malte landing leading reading china chino peron depart departs departed avons niger nigeria algiers germain germany entree entrer centre morocco monaco marco mondes monte trouver tunis canadian australian brasil sienne vienne french italia espana cathy".split(" "));
const respell = (word: string) =>
  word.length < 5 || known(word) || SPELLED.includes(word) || NOT_A_TYPO.has(word) || (nationality(word) && word.length < 6) ? word
    : SPELLED.find((right) => right.length > 4 && (right[0] === word[0] || right.slice(1) === word) && oneTypo(word, right)) ?? word;

const TO = "(?:arrivals )?bound for|destination|a destination (?:de la|de l|des|de|du|d)|en direction (?:de la|de l|des|de|du|d)|(?:qui )?(?:vont|va|allant|arrivent|arrive|arrivant|atterrissent|atterrit|se posent|se pose|se rendent|se dirigent|volent|vole)(?: bientot)? (?:a|au|aux|en|vers|jusqu a)|(?:going|headed|heading|bound|flying|fly|flies|travell?ing|en route|on (?:the|its|their) way)(?: in)? (?:to|for|towards?|into)|en route (?:vers|pour)|qui vont sur|(?:landing|arriving|arrives?|lands?) (?:at|in|into)|arrivals (?:at|in|to)|(?:arrivees|arrivals) (?:a|de|of)|towards?|into|vers|pour|to";
const FROM = "(?:(?:that|which|who) )?(?:left|(?:departing|departures|flying) out of|(?:after )?leaving|(?:came|come|coming) out of|took off from|out of)|decolles? (?:de la|de l|des|de|du|d)|au depart (?:de la|de l|des|de|du|d)|en provenance (?:de la|de l|des|de|du|d)|(?:qui )?(?:viennent|vient|venant|partent|part|partant|partis?|parties?|partits|decollent|decolle|arrivent) (?:de la|de l|des|de|du|d)|(?:coming|departing|departed|leaving|taking off|took off|flying|out) (?:from|of)|(?:leaving|departing)|depuis|from";
const OVER = "au dessus? (?:de la|de l|des|de|du|d)|qui survolent|survolent|survole|survolant|survol (?:de la|de l|des|de|du|d)|traversent|traverse|traversant|flying over|flying above|flying across|overflying|crossing|over|above|across";
const IN = "in|inside|within|en|au|aux|dans";
const STOP = `(?= (?:${FROM}|${TO}|${OVER}) |$)`;
const phrase = (words: string) => new RegExp(`(?:^|\\b)(?:${words}) ([a-z][a-z ]*?)${STOP}`);
const FROM_PLACE = phrase(FROM), TO_PLACE = phrase(TO), OVER_PLACE = phrase(OVER);
const BETWEEN = /\b(?:between|entre) ([a-z][a-z ]+?) (?:and|et) ([a-z][a-z ]+)$/;
const FRENCH_PAIR = /\b(?:vols?|avions?|liaisons?|trajets?|lignes?|va|vont|vole|volent|aller|allant|route) (?:de la |de l |des |de |du |d )?([a-z][a-z ]*?) (?:a|au|aux|jusqu a) ([a-z][a-z ]+)$/;
const ARTICLES = /^(?:(?:a|an|l|la|le|les|the|de|du|des|d|city|ville|of) )+/;

const EXTRA = new Set(`departures arrivals mais font fait trajet coin dans quel pas ou lequel tout suite classe parmi rank each going many show only of everything first routes put by fine okay ok number pourriez pouvez vous m indiquer isole isoler balance donner birds stuff actually leg run currently comptes bien sur fait say fly flyin anyone airframes active ones list service planes anything encore parmi suite hi anyone anybody someone whos whats got get put pull see let us just are is be am been up that this which who can could would want wanna like doing do up out all every everything something it its at the a an i you we have has those these they them still left live lives flite flites way ones pls please doing working headed bound stuff thing things
 ya yen yena y en a t il quoi koi kelle quel qui que ce ceux ces cette cela ca voit vois tu peux pouvez me te on je veux voudrais fais faire voir sortir liste lister lister montre mets mettre comme deja encore toujours tjs juste ta tas sont est ont etre avoir vers du monde plusieurs chaque quelqu quelques un une là la les des de en cours train actuel actuels appareil appareils air dans airs ciel stp passe passent there s sont ca any going travelling traveling heading fly flies flew volant number nombre count total y t il elle et and or ou where which what who how many much combien top most plus busiest biggest numerous popular
 destinations destination origins airports airport aeroport aeroports traffic trafic commercial passenger passagers jet jets route routes liaison liaisons trajet trajets world do does did have has got ont le frequentes frequentees frequente frequentee
 avons actifs active actives charge charges presentes nombreuses serve serves dessert desservent operating operate operates run runs tell know say dis sais connais moi me montre one ones other direct nonstop non stop directs its their les des of off out way being been find search looking check spot
 cargo freight freighter freighters fret cargos private prive prives affaires business bizjet bizjets military militaire militaires going come comes coming viennent viens d`.split(/\s+/));
const known = (word: string) => KNOWN_WORDS.has(word) || EXTRA.has(word);
const RANK = /\b(?:rank|classe|classement|leaderboard|le plus|les plus|plus de|most|top|busiest|biggest|plus (?:frequente|frequentee|active|actif|charge|presente|nombreuse)s?)\b/;

/** Names people use that no rule below would find. */
const SHORT_NAMES: Record<string, string> = { fedex: "fedex express", united: "united airlines", ethiopian: "ethiopian airlines", "air canda": "air canada", ups: "ups airlines", tap: "tap air portugal", dhl: "dhl", kwantas: "qantas" };

export function readWorldAsk(question: string, traffic: readonly Flight[]): WorldAsk | undefined {
  if (flightAsked(question)) return;
  const arrows = question.replace(/\s*(?:<->|↔|<=>)\s*/g, " to ").replace(/\s*(?:->|→|=>|➔|➡)\s*/g, " to ").replace(/(\p{L}{3,})\s+[-–/]\s+(\p{L}{3,})/gu, "$1 to $2").replace(/\b([A-Z]{3})\s*[-–/]\s*([A-Z]{3})\b/g, "$1 to $2");
  const either = /\b(?:either (?:way|direction)|both (?:ways|directions)|(?:dans|ds) les (?:2|deux) sens|(?:peu )?importe le sens|dans un sens (?:ou|et) (?:dans )?l autre|aller retour)\b/;
  let q = plain(plain(arrows).split(" ").map(respell).join(" ")).replace(/^(?:(?:hey|ok|salut|hello|hi|jet|dis|et|and|please|stp|svp) )+/, "").replace(/(?: (?:please|pls|plz|stp|svp|thanks|merci|s il te plait|s il vous plait|rn|atm|yet|la|ici la|stp|yo))+$/, "");
  if (!q || q.length > 140) return;
  const asked = q;
  if (NOT_A_SEARCH.test(q)) return;
  if (HERE.test(q.replace(/\bdans quel coin\b/g, " "))) return;
  if (ELSEWHERE.test(q.replace(/\ben route\b/g, " "))) return;
  const slots: Omit<Criteria, "mode"> = {};
  const take = (pattern: RegExp) => {
    const match = q.match(pattern);
    if (match) q = q.replace(match[0], " ").replace(/\s+/g, " ").trim();
    return match;
  };
  const both = !!take(either) || /<->|↔|<=>/.test(question);
  const superlative = RANK.test(q);
  const now = NOW.test(q);
  NOW.lastIndex = 0;
  const world = WORLD.test(q);
  WORLD.lastIndex = 0;
  q = q.replace(NOW, " ").replace(WORLD, " ").replace(/\s+/g, " ").trim();
  const counting = !!take(/\b(?:how many|combien(?: de| d)?|(?:the )?number of|(?:le )?nombre (?:de|d))\b/);

  const next = !!take(/\b(?:next|prochaine?s?)\b/);
  if (take(/\b(?:trans ?atlantiques?|trans ?atlantic)\b/)) Object.assign(slots, { from: "europe", to: "north america", either: true });
  if (take(/\b(?:trans ?pacifiques?|trans ?pacific)\b/)) Object.assign(slots, { from: "asia", to: "north america", either: true });
  if (take(/\b(?:private|business|executive|corporate) (?:jets?|planes?|aircraft)\b|\b(?:jets?|avions?) (?:prives?|d affaires?|prive)\b|\bbizjets?\b/)) slots.privateJet = true;
  if (take(/\b(?:cargos?|freighters?|freight|fret|avions? cargos?|vols? cargos?)\b/)) slots.cargo = true;
  if (take(/\b(?:militaires?|military|armee|air force)\b/)) slots.military = true;
  if (take(/\b(?:(?:le |the )?(?:plus long(?:ue)?s?|longest)(?: (?:route|distance|trajet))?)\b/)) slots.sort = "longest";
  if (take(/\b(?:(?:le |the )?(?:plus courte?s?|shortest)(?: (?:route|distance|trajet))?)\b/)) slots.sort = "shortest";
  for (const [pattern, sort] of SORTS) if (!slots.sort && !/\b(?:airports?|aeroports?|airlines?|compagnies?)\b/.test(q) && take(pattern)) slots.sort = sort;

  for (const [short, name] of Object.entries(SHORT_NAMES)) if (!q.includes(name)) q = q.replace(new RegExp(`\\b${short}\\b`), name);
  const swiss = /\bswiss\b/.test(q) && !/\bswiss (?:airlines?|airports?)\b/.test(q) ? { words: "swiss", name: "SWISS" } : undefined;
  /** "To Japan" is not about Japan Airlines, nor "over the Atlantic" about Virgin Atlantic. */
  const place = (words: string) => !/ (?:airlines?|airways|air lines)$|^air /.test(words)
    && new RegExp(`\\b(?:to|from|for|into|in|over|vers|pour|de|d|depuis|leaving|departing|entre|between|and|et|a|au|across|above|crossing|survol\\w*|travers\\w*|dessus de|dessus du) (?:the |la |le |l )?${words}(?: ocean)?(?:$| (?:to|and|et|a|vers|pour|from|de|depuis)\\b)`).test(q);
  const first = airlineIn(q, traffic);
  const airline = (first && place(first.words) ? airlineIn(q.replace(first.words, " "), traffic) : first) ?? swiss;
  if (airline && !place(airline.words)) {
    take(new RegExp(`\\b${airline.words}(?: airlines?| airways)?\\b`));
    slots.airline = airline.name;
  }
  const types: string[] = [];
  for (const [pattern, codes] of TYPES) for (let match = take(pattern); match; match = take(pattern)) types.push(codes || typeCodes(match[1] ?? ""));
  if (types.length) slots.type = [...new Set(types)].join(", ");

  /** "Hong kong any": what follows a place is not part of it. */
  const trimmed = (value: string) => {
    const words = value.trim().split(" ");
    while (words.length > 1 && known(words.at(-1)!) && words.at(-1) !== "city") words.pop();
    return words.join(" ");
  };
  const clean = (value: string) => trimmed(value).replace(ARTICLES, "").replace(/ (?:airports?|aeroports?)$/, "").replace(/^(?:airport|aeroport) (?:de |d |du |of )?/, "").replace(ARTICLES, "");
  const isPlace = (value: string) => value.length > 1 && value.length < 40 && value.split(" ").length < 6 && !value.split(" ").every(known) && !(nationality(value) && !countryCode(value));
  const between = slots.from ? null : take(BETWEEN);
  if (between) Object.assign(slots, { from: clean(between[1]), to: clean(between[2]), either: true });
  const over = take(OVER_PLACE);
  if (over) slots.over = clean(over[1]);
  const leaves = slots.from ? null : take(/^([a-z][a-z ]*?) departures\b/);
  if (leaves) slots.from = clean(leaves[1]);
  if (!slots.from) {
    const from = take(FROM_PLACE);
    if (from) slots.from = clean(from[1]);
  }
  if (!slots.to) {
    const to = take(TO_PLACE);
    if (to) slots.to = clean(to[1]);
  }
  if (!slots.to && !slots.from) {
    const pair = q.match(FRENCH_PAIR);
    // "Un avion qui va de Lyon": the words before the city are not its name.
    if (pair) while (pair[1].includes(" ") && known(pair[1].split(" ")[0])) pair[1] = pair[1].slice(pair[1].indexOf(" ") + 1);
    if (pair && isPlace(clean(pair[1])) && isPlace(clean(pair[2]))) {
      take(FRENCH_PAIR);
      Object.assign(slots, { from: clean(pair[1]), to: clean(pair[2]) });
    }
  }
  if (both && slots.from && slots.to) slots.either = true;
  if (!slots.over) {
    const inside = q.match(new RegExp(`\\b(?:${IN}) ((?:the |la |l |les )?[a-z][a-z ]*)$`));
    if (inside && (countryCode(clean(inside[1])) || regionOf(clean(inside[1])))) {
      take(new RegExp(`\\b(?:${IN}) ${inside[1]}$`));
      slots.over = clean(inside[1]);
    }
  }
  // "Flying for Southwest".
  if (slots.to && !slots.airline && !countryCode(slots.to) && !regionOf(slots.to) && /\bfor [a-z ]+$/.test(asked)) {
    const carrier = airlineIn(slots.to, traffic);
    if (carrier?.words === slots.to) {
      slots.airline = carrier.name;
      delete slots.to;
    }
  }
  for (const name of [slots.from, slots.to, slots.over]) if (name !== undefined && !isPlace(name)) return;

  if (next && !(slots.from && slots.to)) return;
  if (next) slots.next = true;

  // What the ranking is about, before its words are dropped.
  const top = topOf(asked, slots, superlative, now || world);
  if (top) slots.top = top;

  const countries: string[] = [], unknown: string[] = [];
  for (const word of q.split(" ")) {
    if (!word || known(word)) continue;
    const country = nationality(word);
    if (country && !countryCode(word)) countries.push(country);
    else unknown.push(word);
  }
  if (countries.length) slots.country = [...new Set(countries)].join(",");
  const about = /\b(?:vols?|avions?|appareils?|compagnies?|flights?|planes?|aircraft|airplanes?|airlines?|carriers?|jets?|cargos?|liaisons?|volent|fly|flying|flies)\b/.test(asked);
  const mode = "find" as const;
  if (unknown.length) {
    // From the first word nobody knows to the last: "naples le caire".
    const all = q.split(" ");
    const words = all.slice(all.indexOf(unknown[0]), all.lastIndexOf(unknown.at(-1)!) + 1).join(" ");
    if (words.split(" ").length > unknown.length + 1 || unknown.length > 5 || /\d/.test(words)) return;
    if (slots.to && !slots.from && !slots.over) return { criteria: { ...slots, from: clean(words), ...(both ? { either: true } : {}), mode }, guess: true };
    const codes = unknown.length === 2 && unknown.every((word) => word.length === 3);
    if (!slots.to && !slots.from && !slots.over && unknown.length > 1 && (about || codes || slots.airline)) return { criteria: { ...slots, mode }, pair: words, guess: true };
    return;
  }
  const criteria: Criteria = { ...slots, mode };
  if (both && !slots.from) return;
  if (isWorldwide(criteria)) {
    // "Paris to New York" is a search; "to Paris" alone could be anything.
    if (!about && !counting && !(now && !/\b(?:go|va|aller|fly me|take)\b/.test(asked)) && !(slots.from && slots.to) && !slots.top && !slots.airline && !slots.type && !slots.over && !/\b(?:landing|arriving|going|headed|heading|leaving|departing|qui)\b/.test(asked)) return;
    // The longest flight there is, or the longest one up there now? Without a hint, that is general knowledge.
    if ((slots.sort === "longest" || slots.sort === "shortest") && !now && !slots.from && !slots.to && !slots.over && !slots.airline) return;
    return { criteria };
  }
  const flying = now || world || (about && /\b(?:volent|vole|flying|fly|are there)\b/.test(asked));
  if (flying && !slots.military && (slots.airline || slots.type || slots.sort)) return { criteria: { ...criteria, world: true } };
}

function topOf(q: string, slots: Omit<Criteria, "mode">, superlative: boolean, sky: boolean): Top | undefined {
  const asks = /\b(?:quelles?|which|what|top|list|liste|qui)\b/.test(q);
  if (/\b(?:compagnies?|airlines?|carriers?)\b/.test(q) && !slots.airline && (superlative || (asks && (sky || slots.from || slots.to || slots.over)))) return "airlines";
  if (/\b(?:airports?|aeroports?)\b/.test(q) && superlative) return "airports";
  if (/\bdestinations?\b/.test(q) && (superlative || slots.airline || slots.from) && !slots.to) return "destinations";
  const where = /\b(?:where|ou)\b/.test(q);
  if (where && slots.to && !slots.from && /\b(?:come|coming|from|viennent|vient)\b/.test(q)) return "origins";
  if (where && !slots.to && (slots.airline || slots.from || slots.type || slots.cargo)) return "destinations";
}

/** A guess, once the airports confirm the places it names. Undefined: the question was about something else. */
export async function settle(ask: WorldAsk, catalogue: ReadonlyMap<string, Airport>, signal: AbortSignal): Promise<Criteria | undefined> {
  if (!ask.guess) return ask.criteria;
  const real = async (name: string) => {
    const end = await endOf(name, catalogue, signal, false).catch(() => undefined);
    return !!end && "has" in end && (!end.main?.match || end.main.match === "name" || end.main.match === "code");
  };
  if (!ask.pair) return (await real(ask.criteria.from!)) ? ask.criteria : undefined;
  const words = ask.pair.split(" ");
  const splits = words.slice(1).map((_, i) => [words.slice(0, i + 1).join(" "), words.slice(i + 1).join(" ")]);
  for (const [from, to] of splits) {
    if (!(await real(from)) || !(await real(to))) continue;
    signal.throwIfAborted();
    return { ...ask.criteria, from, to };
  }
}
