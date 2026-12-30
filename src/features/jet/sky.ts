import { bearingDeg, compassPoint, distanceKm } from "../../shared/utils";
import { aircraftModel } from "../../shared/aircraftIdentity";
import type { Airport, Flight } from "../../shared/types";
import { operationsMatchFlight } from "../flights/flightEvents";
import { nearestAirports } from "../map/airportMap";
import { recentPosition } from "./evidence";
import { flightStory } from "./flightStory";
import type { Turn } from "./history";
import { airborne } from "./worldSearch";
import { local, type Screen } from "./jet";
import { airportLabel, normalize } from "./places";
import { operator, search } from "./search";
import { NO_FILTERS } from "../map/mapFilters";

/*
 * Open questions about the sky, answered from the positions the page already has: what is up there, what is
 * worth a look, what is near a place, what one flight has been doing. No model is asked, so nothing is invented.
 */
export type SkyAsk =
  | { kind: "summary"; world: boolean }
  | { kind: "airlines"; world?: boolean }
  | { kind: "surprise" }
  /** No place: around the visitor. */
  | { kind: "nearest"; place?: string }
  | { kind: "story" }
  | { kind: "gate" }
  | { kind: "fact"; fact: keyof typeof FACTS };

type Card = NonNullable<Turn["result"]>;
export interface SkyAnswer {
  answer: string;
  notice?: boolean;
  /** Shown as cards, the first one in full. */
  flights?: Flight[];
}

const FACTS = {
  speed: ["vitesse", "speed", /^(?:vitesse|vite|speed|fast|quelle vitesse|a quelle vitesse)$/],
  altitude: ["altitude", "altitude", /^(?:altitude|haut|high|hauteur|height|quelle altitude|a quelle altitude)$/],
  destination: ["destination", "destination", /^(?:destination|ou va|va ou|going|headed|where going|where headed|ou atterrit|where land)$/],
  origin: ["il vient d'ou", "where is it from", /^(?:origine|origin|d'ou vient|vient d'ou|from|where from|coming from|where coming from)$/],
  eta: ["il atterrit quand", "when does it land", /^(?:quand (?:arrive|atterrit)|(?:arrive|atterrit) quand|when (?:land|arrive|lands|arrives)|heure arrivee|a quelle heure (?:arrive|atterrit)|what time (?:land|arrive))$/],
  position: ["", "", /^(?:ou|where|position|location|ou trouve|where now|ou vole|where flying|vole|vol|flying|fly|air|en vol)$/],
} as const satisfies Record<string, readonly [string, string, RegExp]>;

const plain = (question: string) => normalize(question).replace(/[?!.,;]+/g, " ").replace(/\s+/g, " ").trim()
  .replace(/^(?:jet|ok|dis|hey|et|and|stp|please|tu peux(?: me)?|peux-tu(?: me)?|can you|could you) /, "").replace(/ (?:stp|svp|please|s'il te plait)$/, "");
const HERE = /\b(?:ici|dans cette (?:vue|zone)|sur la carte|en vue|here|in (?:this )?view|on the map|on screen|around here|in this area)\b/;

/** Reads an open question about the sky. `code` is the flight number the sentence names, if any. */
export function readSky(question: string, code?: string): SkyAsk | undefined {
  const q = plain(question);
  if (/\b(?:gate|porte|terminal|tapis|baggage|bagages?|carousel)\b/.test(q) && /^(?:(?:de |a |from |at |which |what |quelle? )|.*\b(?:vol|flight|gate|terminal)\b)/.test(q) && !/\b(?:c'est quoi|what is a|explique|explain|pourquoi|why|comment|how)\b/.test(q)) return { kind: "gate" };
  if (code) {
    // What is left of the sentence once the flight and the small words are gone is what it asks for.
    const rest = ` ${q.replace(new RegExp(code.replace(/(\D)(\d+\D*)$/, "$1 ?$2"), "i"), " ")} `
      .replace(/['-]/g, (sign, at: number, all: string) => all.slice(at - 1, at) === "d" && sign === "'" ? sign : " ")
      .replace(/ (?=(?:t )?il )/g, " ");
    const words = rest.replace(/\b(?:le|la|du|de|des|vol|flight|avion|plane|aircraft|is|est|the|of|actuellement|now|right|currently|en ce moment|il|elle|it|t|se|ce|que|does|do|will|quelle|sa|son|its|what|s|how|at|a|this|en|in|maintenant)\b/g, " ").replace(/\s+/g, " ").trim();
    const asked = / en vol | in the air /.test(rest) ? "air" : words;
    const fact = (Object.keys(FACTS) as (keyof typeof FACTS)[]).find((key) => FACTS[key][2].test(asked));
    if (fact) return { kind: "fact", fact };
  }
  if (/^(?:surprends[- ]moi|surprise me|surprise|etonne[- ]moi|show me something (?:cool|interesting|fun)|montre[- ]moi (?:quelque chose|un truc) (?:d'interessant|de cool|de fou|interessant|cool)|(?:quoi|qu'est[- ]ce qu'il y a) (?:d'interessant|de beau|de special)(?: (?:dans le ciel|en vol))?(?: (?:en ce moment|maintenant|aujourd'hui))?|(?:what's|what is|anything|is there anything) (?:interesting|cool|special|unusual)(?: (?:in the sky|flying|up there|in the air))?(?: (?:right now|now|today))?|(?:un )?(?:avion|vol) (?:rare|insolite|interessant)|a rare (?:plane|aircraft))$/.test(q))
    return { kind: "surprise" };
  if (/^(?:(?:quelles|which|what)(?: sont)? (?:les )?(?:compagnies(?: aeriennes)?|airlines)(?: (?:volent|passent|sont|are|fly|flying|there))*|liste (?:les |des )?compagnies)(?: (?:ici|here|la|en vue|in view|dans (?:cette|la) (?:vue|zone)|sur la carte|on the map|around here|over here|en ce moment|right now|now))*$/.test(q))
    return { kind: "airlines", ...(HERE.test(q) || / (?:la|passent|there)\b/.test(q) ? {} : { world: true }) };
  if (/^(?:(?:resume|resumer|decris|fais (?:moi )?(?:un |le )?(?:resume|point)|donne(?:[- ]moi)? (?:un |le )?resume)(?: (?:moi|du|de|le|la|sur|ce|qui|se|passe|trafic|ciel|carte|vue|aerien|ici))*|(?:que se passe[- ]t[- ]il|qu'est[- ]ce qui se passe|quoi de neuf) (?:ici|dans (?:le|ce) ciel|sur la carte|en ce moment)|(?:summari[sz]e|describe|sum up)(?: (?:the|this|traffic|sky|map|view|air|here|what's|happening|going|on))*|(?:give me )?(?:a )?(?:traffic|sky) (?:summary|overview)|what's (?:happening|going on|up)(?: (?:here|in (?:the|this) sky|up there|on the map|right now))?)$/.test(q))
    return { kind: "summary", world: false };
  if (/^(?:il y a |y a[- ]t[- ]il )?(?:combien d'(?:avions|appareils)|how many (?:planes|aircraft|airplanes|flights))\b/.test(q) && !HERE.test(q)
    && /^(?:il y a |y a[- ]t[- ]il )?(?:combien d'(?:avions|appareils)|how many (?:planes|aircraft|airplanes|flights))(?: (?:are|sont|volent|il|y|a|t|there|en vol|flying|in the (?:air|sky|world)|dans (?:le ciel|le monde|les airs)|du monde|worldwide|en ce moment|actuellement|maintenant|right now|now|currently)| ?y a-t-il)+$/.test(q))
    return { kind: "summary", world: true };
  const nearest = q.match(/^(?:quel(?:le)? (?:est )?(?:l'|le |la )?(?:avion|vol|appareil)(?: est)? (?:le |la )?plus (?:proche|pres)|(?:montre|trouve|ouvre)(?:[- ]moi)? (?:l'avion|le vol) le plus proche|(?:l'avion|le vol) le plus proche|(?:which|what)(?: is the| plane is| aircraft is| flight is)? ?(?:the )?(?:closest|nearest)(?: (?:plane|aircraft|flight))?|(?:show me |find |open )?(?:the )?(?:closest|nearest) (?:plane|aircraft|flight))(?: (?:is |flying )?(?:de |d'|du |des |a |au |to |from |of )(.+))?$/);
  if (nearest) return { kind: "nearest", ...(nearest[1] && !/^(?:moi|me|ma position|my (?:location|position)|here|ici)$/.test(nearest[1]) ? { place: nearest[1] } : {}) };
  if (/^(?:(?:quel(?:s)?|qu'est[- ]ce qui|c'est quoi (?:l'|cet ))(?: ?(?:avions?|vols?))?(?: qui)? (?:passe|passent|vole|volent|est|sont)|c'est quoi (?:l'avion|cet avion|ce bruit)|(?:which|what)(?: (?:planes?|aircraft|flights?))? (?:is|are)(?: flying)?|what's(?: flying)?)(?: (?:en ce moment|qui passe))? (?:au[- ]dessus de (?:moi|chez moi|ma tete|nous)|(?:over|above) (?:me|my head|my house|us))$/.test(q))
    return { kind: "nearest" };
  if (/^(?:(?:raconte|resume|explique)(?:[- ]moi)? (?:ce vol|son vol|le vol|ce que fait (?:cet avion|ce vol))|(?:que|qu'est[- ]ce que?) (?:fait|fabrique)(?:[- ]il| cet avion| ce vol)|que vient[- ]il de faire|qu'est[- ]ce qu'il (?:fait|vient de faire|a fait)|pourquoi (?:est[- ]ce qu'il )?(?:tourne|fait)[- ]?(?:t[- ])?(?:il)?(?: (?:en rond|des ronds|en cercles?|des cercles))?|(?:est[- ]ce qu'il|il) (?:tourne en rond|est en attente|attend)|what (?:is|has) (?:it|this (?:plane|flight|aircraft)|the (?:plane|flight)) (?:been )?(?:doing|done)|what did (?:it|this (?:plane|flight)) (?:just )?do|why is (?:it|this (?:plane|flight)) (?:circling|turning|going (?:round|around)(?: in circles)?|flying in circles)|is (?:it|this (?:plane|flight)) (?:holding|circling|in a hold)|(?:tell me about|explain) (?:this flight|its flight|this plane))$/.test(q))
    return { kind: "story" };
}

const nameOf = (flight: Flight) => flight.callsign || flight.registration || flight.icao24.toUpperCase();
const airlineOf = (flight: Flight) => operator(flight)?.[1] ?? flight.airline_name ?? undefined;
export const cardOf = (flight: Flight): Card => ({
  icao24: flight.icao24, callsign: nameOf(flight), label: airlineOf(flight) ?? "", details: flight.aircraft_type ?? "",
});
const number = (value: number, fr: boolean) => Math.round(value).toLocaleString(fr ? "fr-FR" : "en-US");
/** Never below zero: on a high-pressure day the altimeter setting puts a landing aircraft under the sea. */
const feet = (flight: Flight) => Math.max(0, (flight.baro_altitude ?? 0) * 3.28084);
const knots = (flight: Flight) => (flight.velocity ?? 0) * 1.94384;

/** The airlines seen most, biggest first. */
function airlines(flights: readonly Flight[]) {
  const seen = new Map<string, number>();
  for (const flight of flights) {
    const name = airlineOf(flight);
    if (name) seen.set(name, (seen.get(name) ?? 0) + 1);
  }
  return [...seen].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
}

export function skyAirlines(traffic: readonly Flight[], fr: boolean): SkyAnswer {
  const list = airlines(traffic.filter((flight) => recentPosition(flight)));
  if (!list.length) return { answer: fr ? "Aucun avion de cette vue n’indique sa compagnie." : "No aircraft in this view reports its airline.", notice: true };
  const top = list.slice(0, 8).map(([name, n]) => `${name} (${n})`).join(", ");
  const more = list.length - 8;
  return { answer: fr
    ? `${list.length} ${list.length > 1 ? "compagnies" : "compagnie"} dans cette vue : ${top}${more > 0 ? ` et ${more} autres` : ""}.`
    : `${list.length} ${list.length > 1 ? "airlines" : "airline"} in this view: ${top}${more > 0 ? ` and ${more} more` : ""}.` };
}

/** What a view holds, with the three aircraft that stand out. */
export function skySummary(traffic: readonly Flight[], fr: boolean): SkyAnswer {
  const recent = traffic.filter((flight) => recentPosition(flight));
  const flying = recent.filter(airborne);
  if (!flying.length) return { answer: fr ? "Je ne vois aucun avion en vol dans cette vue." : "I can’t see any aircraft in the air in this view.", notice: true };
  const climbing = flying.filter((flight) => (flight.vertical_rate ?? 0) > 1.5).length;
  const descending = flying.filter((flight) => (flight.vertical_rate ?? 0) < -1.5).length;
  const ground = recent.filter((flight) => flight.on_ground).length;
  const top = airlines(flying).slice(0, 3).map(([name, n]) => `${name} (${n})`).join(", ");
  const best = (sort: "largest" | "highest" | "fastest") => search({ mode: "find", sort }, flying, NO_FILTERS).visible[0] as Flight | undefined;
  const biggest = best("largest"), highest = best("highest"), fastest = best("fastest");
  const n = flying.length;
  const lines = fr ? [
    `${n} ${n > 1 ? "avions" : "avion"} en vol dans cette vue${ground ? `, ${ground} au sol` : ""}. ${climbing} en montée, ${descending} en descente.`,
    top && `Compagnies les plus présentes : ${top}.`,
    highest && `Le plus haut est ${nameOf(highest)} à ${number(feet(highest), fr)} ft.`,
    fastest && `Le plus rapide est ${nameOf(fastest)} à ${number(knots(fastest), fr)} kt.`,
    biggest && `Le plus gros est ${nameOf(biggest)}, un ${aircraftModel(biggest.aircraft_type) ?? biggest.aircraft_type}.`,
  ] : [
    `${n} aircraft in the air in this view${ground ? `, ${ground} on the ground` : ""}. ${climbing} climbing, ${descending} descending.`,
    top && `Most present airlines: ${top}.`,
    highest && `The highest is ${nameOf(highest)} at ${number(feet(highest), fr)} ft.`,
    fastest && `The fastest is ${nameOf(fastest)} at ${number(knots(fastest), fr)} kt.`,
    biggest && `The biggest is ${nameOf(biggest)}, ${/^[aeiou]/i.test(aircraftModel(biggest.aircraft_type) ?? "") ? "an" : "a"} ${aircraftModel(biggest.aircraft_type) ?? biggest.aircraft_type}.`,
  ];
  const flights = [biggest, highest, fastest].filter((flight): flight is Flight => !!flight);
  return { answer: lines.filter(Boolean).join(" "), flights: [...new Map(flights.map((flight) => [flight.icao24, flight])).values()] };
}

/** How many aircraft the receivers hear in the whole world. */
export function worldCount(world: readonly Flight[] | null, partial: boolean, fr: boolean, asOf?: number): SkyAnswer {
  const flying = (world ?? []).filter((flight) => airborne(flight) && recentPosition(flight, asOf)).length;
  const minutes = asOf == null ? 0 : Math.round((Date.now() / 1000 - asOf) / 60);
  const when = minutes < 2 ? (fr ? "en ce moment" : "right now") : fr ? `au relevé d’il y a ${minutes} min` : `as of ${minutes} min ago`;
  if (!flying) return { answer: fr ? "Le relevé mondial est indisponible, je ne peux pas les compter." : "The worldwide feed is unavailable, so I can’t count them.", notice: true };
  const cut = partial ? (fr ? " Le relevé de cet instant est incomplet." : " This reading is incomplete.") : "";
  return { answer: fr
    ? `Mes flux suivent ${number(flying, fr)} avions en vol ${when}. Le nombre réel est plus élevé : les océans et certaines régions ont peu de récepteurs.${cut}`
    : `My feeds are tracking ${number(flying, fr)} aircraft in the air ${when}. The real number is higher: oceans and some regions have few receivers.${cut}` };
}

/** Types worth a detour, the rarest first, with what makes them so. The API reads at most twelve at once. */
const REMARKABLE: [types: string, fr: string, en: string][] = [
  ["BLCF", "Le Dreamlifter transporte des morceaux de Boeing 787. Il n’en existe que quatre.", "The Dreamlifter carries sections of the Boeing 787. Only four exist."],
  ["A3ST,A337", "Un Beluga d’Airbus, construit pour transporter des ailes et des fuselages.", "An Airbus Beluga, built to carry wings and fuselages."],
  ["A124", "Un Antonov An-124, l’un des plus gros avions-cargos en service.", "An Antonov An-124, one of the largest cargo aircraft in service."],
  ["C5M", "Un C-5M Galaxy, le plus gros avion de l’armée de l’air américaine.", "A C-5M Galaxy, the largest aircraft of the US Air Force."],
  ["E3TF", "Un avion radar : le disque sur son dos surveille le ciel à la ronde.", "A radar aircraft: the disc on its back watches the sky around it."],
  ["B52", "Un B-52, dont le premier vol remonte à 1952.", "A B-52, a design that first flew in 1952."],
  ["A388", "Un A380, le plus gros avion de ligne en service.", "An A380, the largest airliner in service."],
  ["B744", "Un 747-400. Les compagnies en exploitent de moins en moins.", "A 747-400. Fewer and fewer airlines still fly it."],
  ["B748", "Un 747-8, la dernière version du 747.", "A 747-8, the last version of the 747."],
  ["MD11", "Un MD-11, un triréacteur : il a un moteur dans la dérive.", "An MD-11, a trijet: one of its engines sits in the tail."],
];
export const REMARKABLE_TYPES = REMARKABLE.map(([types]) => types).join(",");

/** One aircraft worth a look, not one already shown. The rarest type first, then an exceptional height or speed. */
export function skySurprise(flights: readonly Flight[], shown: ReadonlySet<string>, fr: boolean, asOf?: number, types: ReadonlySet<string> = new Set()): SkyAnswer {
  const flying = flights.filter((flight) => airborne(flight) && !shown.has(flight.icao24) && recentPosition(flight, asOf));
  const tell = (flight: Flight, why: string): SkyAnswer => {
    const facts = [flight.baro_altitude != null && `${number(feet(flight), fr)} ft`, flight.velocity != null && `${number(knots(flight), fr)} kt`].filter(Boolean).join(fr ? " et " : " and ");
    return { answer: `${why}${facts ? (fr ? ` ${nameOf(flight)} vole à ${facts}.` : ` ${nameOf(flight)} is flying at ${facts}.`) : ""}`, flights: [flight] };
  };
  const kinds = REMARKABLE.map(([codes, french, english]) => ({ codes: codes.split(","), why: fr ? french : english }));
  // A kind already shown waits until there is nothing newer to show.
  const old = (codes: string[]) => codes.some((code) => types.has(code));
  const pick = (repeat: boolean) => {
    for (const { codes, why } of kinds) {
      const found = old(codes) === repeat && flying.find((flight) => codes.includes(flight.aircraft_type?.toUpperCase() ?? ""));
      if (found) return tell(found, why);
    }
  };
  const fresh = pick(false);
  if (fresh) return fresh;
  const best = (measure: (flight: Flight) => number) => flying.reduce<Flight | undefined>((top, flight) => (top && measure(top) >= measure(flight) ? top : flight), undefined);
  const highest = best((flight) => feet(flight) < 60_000 ? feet(flight) : 0);
  if (highest && feet(highest) > 43_000) return tell(highest, fr ? "Celui-ci vole plus haut que les avions de ligne, qui dépassent rarement 43 000 ft." : "This one flies higher than airliners, which rarely go above 43,000 ft.");
  const fastest = best((flight) => knots(flight) < 780 ? knots(flight) : 0);
  if (fastest && knots(fastest) > 560) return tell(fastest, fr ? "Celui-ci profite d’un fort vent arrière : un avion de ligne vole d’habitude autour de 450 à 500 kt." : "This one has a strong tailwind: airliners usually fly at around 450 to 500 kt.");
  return pick(true) ?? { answer: fr ? "Je n’ai rien trouvé d’autre qui sorte de l’ordinaire pour le moment." : "I found nothing else out of the ordinary for now.", notice: true };
}

/** The aircraft in the air closest to a point, with how far and which way. */
export function skyNearest(flights: readonly Flight[], centre: [number, number], place: string | undefined, fr: boolean): SkyAnswer {
  const away = (flight: Flight) => distanceKm(centre, [flight.latitude!, flight.longitude!]);
  const near = flights.filter((flight) => airborne(flight) && recentPosition(flight)).map((flight) => ({ flight, km: away(flight) })).sort((a, b) => a.km - b.km).slice(0, 4);
  if (!near.length) return { answer: fr ? "Je ne vois aucun avion en vol assez récent pour répondre." : "I can’t see any aircraft with a recent enough position to answer.", notice: true };
  const [{ flight, km }] = near;
  const side = compassPoint(bearingDeg(centre, [flight.latitude!, flight.longitude!]), fr);
  const from = place ?? (fr ? "toi" : "you");
  const distance = km < 10 ? km.toLocaleString(fr ? "fr-FR" : "en-US", { maximumFractionDigits: 1 }) : number(km, fr);
  const height = flight.baro_altitude != null ? (fr ? `, à ${number(feet(flight), fr)} ft` : `, at ${number(feet(flight), fr)} ft`) : "";
  return {
    answer: fr ? `Le plus proche de ${from} est ${nameOf(flight)}, à ${distance} km (${side})${height}.` : `The closest to ${from} is ${nameOf(flight)}, ${distance} km away (${side})${height}.`,
    flights: near.map((item) => item.flight),
  };
}

/** What one flight is doing or has been doing. Null: this is not something its data can tell. */
export function aboutFlight(ask: Extract<SkyAsk, { kind: "story" | "gate" | "fact" }>, screen: Screen & { flight: Flight }): string | null {
  const { flight, fr, path, airports } = screen;
  if (ask.kind === "gate") return gates(flight, fr);
  if (ask.kind === "story") {
    const story = path && flightStory(path, Date.now() / 1000, fr);
    const now = whereNow(flight, airports, fr);
    return story ? `${story}${now ? ` ${now}` : ""}` : now;
  }
  if (ask.fact === "position") return whereNow(flight, airports, fr);
  return local(FACTS[ask.fact][fr ? 0 : 1], screen)?.text ?? null;
}

function whereNow(flight: Flight, airports: ReadonlyMap<string, Airport> | undefined, fr: boolean) {
  if (!recentPosition(flight)) return null;
  const position: [number, number] = [flight.latitude!, flight.longitude!];
  const near = airports && nearestAirports([...airports.values()].filter((airport) => airport.iata && airport.latitude != null), position, 1)[0];
  const label = near && airportLabel(near.airport.icao, near.airport.name, airports);
  const around = near && near.distance < 400 ? (fr ? `à ${number(near.distance, fr)} km de ${label}` : `${number(near.distance, fr)} km from ${label}`)
    : `${Math.abs(position[0]).toFixed(1)}° ${position[0] < 0 ? "S" : "N"}, ${Math.abs(position[1]).toFixed(1)}° ${position[1] < 0 ? (fr ? "O" : "W") : "E"}`;
  if (flight.on_ground) return fr ? `${nameOf(flight)} est au sol, ${around}.` : `${nameOf(flight)} is on the ground, ${around}.`;
  const how = [flight.baro_altitude != null && `${number(feet(flight), fr)} ft`, flight.velocity != null && `${number(knots(flight), fr)} kt`].filter(Boolean).join(", ");
  const rate = flight.vertical_rate ?? 0;
  const doing = !airborne(flight) ? (fr ? "reçu" : "heard") : Math.abs(rate) < 1.5 ? (fr ? "en vol" : "in the air") : rate > 0 ? (fr ? "en montée" : "climbing") : fr ? "en descente" : "descending";
  return fr ? `${nameOf(flight)} est ${doing}, ${around}${how ? ` (${how})` : ""}.` : `${nameOf(flight)} is ${doing}, ${around}${how ? ` (${how})` : ""}.`;
}

/** Gates, terminals and belts, only as the timetable gives them. */
function gates(flight: Flight, fr: boolean) {
  const details = operationsMatchFlight(flight) ? flight.flightaware : undefined;
  const end = (gate: string | null | undefined, terminal: string | null | undefined) => [terminal && `terminal ${terminal}`, gate && `${fr ? "porte" : "gate"} ${gate}`].filter(Boolean).join(", ");
  const leaving = end(details?.gate_orig, details?.terminal_orig), landing = end(details?.gate_dest, details?.terminal_dest);
  const belt = details?.baggage_claim;
  const parts = [
    leaving && `${fr ? "Départ" : "Departure"}: ${leaving}`, landing && `${fr ? "Arrivée" : "Arrival"}: ${landing}`,
    belt && `${fr ? "Bagages : tapis" : "Baggage: belt"} ${belt}`,
  ].filter(Boolean);
  if (!parts.length) return fr
    ? `Les horaires ne donnent ni porte ni terminal pour ${nameOf(flight)}. L’écran de l’aéroport fait foi.`
    : `The timetable gives no gate or terminal for ${nameOf(flight)}. Check the airport’s own screens.`;
  const text = parts.join(". ").replace(/(Départ|Arrivée):/g, "$1 :");
  return `${text}. ${fr ? "Source : FlightAware. Cela peut changer." : "Source: FlightAware. This can change."}`;
}
