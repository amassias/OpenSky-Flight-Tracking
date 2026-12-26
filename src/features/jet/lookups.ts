import { api } from "../../shared/api";
import type { Airport, Flight, FlightAwareDetails, FlightMode } from "../../shared/types";
import { distanceKm, emergencyInfo, liveAircraftToFlight } from "../../shared/utils";
import { airportsOf, cityOf } from "./destinations";
import { normalize } from "./places";
import { jetText } from "./text";

/*
 * Questions the screen cannot answer: they are read from the site's own data. The page asks the API and
 * writes the answer itself, so no figure comes from the model: docs/adr/0021-jet-reads-the-site-data.md.
 */
export type Lookup =
  /** `between` is the two places as typed, when nothing in the sentence separates them. */
  | { kind: "trip"; from: string; to: string }
  | { kind: "trip"; between: string[] }
  | { kind: "aircraft"; ident: string }
  | { kind: "emergencies" };

export interface Found {
  answer: string;
  notice?: boolean;
  /** An aircraft in the air to show as a card, or to open. */
  flight?: Flight;
}

const TRIP = /\b(?:(?:temps|duree) (?:de |du |d'un |d')?(?:trajet|vol|voyage)|combien de temps|flight time|travel time|how long)\b/;
const TRIP_WORDS = new Set(
  "tu peux me m dire donne donner dis quel quelle est le la les l un une d de du des temps duree trajet vol voyage avion moyen moyenne combien faut il y a t pour aller en entre faire met on je jusqu jusqua stp svp en by plane what is the a an average flight travel time how long does it take to fly from between is".split(" "),
);
const REGISTRATION = /\b([a-z]-[a-z]{4}|[a-z]{2}-[a-z]{3}|n[1-9]\d{0,4}[a-z]{0,2}|(?:ec|cs|ph|oo|hb|oe|ei|tc|sp|se|ln|oy|oh|lx|cn|su|hz|ap|vt|ja|hl|vh|zk|zs|pp|pr|pt|xa|lv|cc|hk|9h|a6|a7|4x|7t|ts|5a)-[a-z0-9]{3,5})\b/;
const ABOUT_AN_AIRFRAME = /\b(?:immatricul\w*|registration|appareil|avion|aircraft|plane|proprietaire|owner|appartient|historique|history|ou est|where is|ouvre|open|trouve|find|montre|show|cherche|infos?)\b/;

/** Reads a question for the site's data. Undefined: it is about something else. */
export function parseLookup(question: string): Lookup | undefined {
  const q = normalize(question).replace(/[?!.,]+/g, " ").replace(/\s+/g, " ").trim();
  if (/\b(?:urgences?|emergenc(?:y|ies)|detresse|7700|7600|7500)\b/.test(q)
    && /\b(?:y a|a t il|en ce moment|actuelle?s?|actuellement|en cours|quels?|liste|montre|affiche|any|are there|right now|current|list|show|dans le monde|worldwide)\b/.test(q)
    && !/\b(?:c'est quoi|qu'est|veut dire|signifie|what is a|what does|mean|explique|explain|onglet|tab)\b/.test(q)) return { kind: "emergencies" };

  const ident = q.match(REGISTRATION)?.[1];
  if (ident && (q === ident || ABOUT_AN_AIRFRAME.test(q))) return { kind: "aircraft", ident: ident.toUpperCase() };

  if (!TRIP.test(q)) return;
  // "Combien de temps avant qu'il atterrisse" is about the open flight, not about two places.
  if (/\b(?:reste|avant|retard|delay|until|before|left|atterri\w*|landing)\b/.test(q)) return;
  const pair = q.match(/\b(?:entre|between) (.+?) (?:et|and) (.+)$/)
    ?? q.match(/\b(?:de|from|d') ?(.+?) (?:a|jusqu'a|vers|to) (.+)$/)
    ?? q.match(/^(?:.* )?(\S+(?:[ -]\S+)?) ?(?:-|–|→|>) ?(\S+(?:[ -]\S+)?)$/);
  const clean = (place: string) => place.replace(/'/g, " ").split(" ").filter((word) => word && !TRIP_WORDS.has(word)).join(" ");
  if (pair) {
    const from = clean(pair[1]), to = clean(pair[2]);
    if (from && to) return { kind: "trip", from, to };
  }
  // "Le temps de trajet d'un Orly Marrakech": what is left once the question's words are gone.
  const left = clean(q).split(" ").filter((word) => word !== "et" && word !== "and");
  // Only for a journey time asked in so many words: "how long is a Boeing 777" is about its length.
  if (/\b(?:trajet|temps de vol|duree (?:de |du |d'un )?vol|flight time|travel time)\b/.test(q) && left.length >= 2 && left.length <= 5) return { kind: "trip", between: left };
}

/** Checks a lookup proposed by the model. One unexpected field and it is refused. */
export function fromLookup(input: unknown): Lookup | undefined {
  if (!input || typeof input !== "object") return;
  const a = input as Record<string, unknown>;
  const place = (value: unknown) => (typeof value === "string" && /^[\p{L}\p{N}][\p{L}\p{M}\p{N}' .-]{1,39}$/u.test(value.trim()) ? normalize(value) : undefined);
  const only = (...fields: string[]) => Object.keys(a).every((key) => key === "do" || fields.includes(key));
  if (a.do === "trip" && only("from", "to")) {
    const from = place(a.from), to = place(a.to);
    return from && to ? { kind: "trip", from, to } : undefined;
  }
  if (a.do === "aircraft" && only("query")) {
    return typeof a.query === "string" && /^[A-Za-z0-9-]{2,10}$/.test(a.query) ? { kind: "aircraft", ident: a.query.toUpperCase() } : undefined;
  }
  if (a.do === "emergencies" && only()) return { kind: "emergencies" };
}

const clock = (minutes: number) => {
  const rounded = Math.round(minutes / 5) * 5;
  const hours = Math.floor(rounded / 60);
  return hours ? `${hours} h ${String(rounded % 60).padStart(2, "0")}` : `${rounded} min`;
};

async function endsOf(place: string, signal: AbortSignal) {
  return airportsOf(place, await api.searchAirports(place, signal));
}

/** Two places written side by side: the first cut where both halves name an airport. */
async function split(words: string[], signal: AbortSignal): Promise<[string, Airport[], string, Airport[]] | undefined> {
  for (let cut = 1; cut < words.length; cut++) {
    const from = words.slice(0, cut).join(" "), to = words.slice(cut).join(" ");
    const [a, b] = await Promise.all([endsOf(from, signal), endsOf(to, signal)]);
    if (a.length && b.length) return [from, a, to, b];
  }
}

const codesOf = (airports: Airport[]) => new Set(airports.flatMap((airport) => [airport.icao, airport.iata ?? ""]).filter(Boolean));
const at = (place: FlightAwareDetails["origin"]) => [place?.code_icao, place?.code_iata, place?.code];

/** Gate to gate, in minutes, from a timetable row. */
function blockMinutes(row: FlightAwareDetails) {
  const planned = row.scheduled_in && row.scheduled_out ? (Date.parse(row.scheduled_in) - Date.parse(row.scheduled_out)) / 60_000 : NaN;
  if (planned > 10 && planned < 1200) return planned;
  return row.filed_ete ? row.filed_ete / 60 : undefined;
}

async function timetabled(from: Airport[], to: Airport[], signal: AbortSignal) {
  const origins = codesOf(from), destinations = codesOf(to);
  const read = (airport: Airport, mode: FlightMode) => api.airportSchedule(airport.icao, mode, signal).catch(() => null);
  const schedules = await Promise.all([read(from[0], "departure"), read(to[0], "arrival")]);
  signal.throwIfAborted();
  const rows = schedules.flatMap((schedule) => schedule?.flights ?? [])
    .filter((row) => !row.cancelled && at(row.origin).some((code) => code && origins.has(code)) && at(row.destination).some((code) => code && destinations.has(code)));
  return [...new Map(rows.map((row) => [row.fa_flight_id ?? row.ident, row])).values()];
}

/**
 * The usual journey between two places: from the timetables when they list it, else from the distance.
 * Null when the words name no airports: the question was about something else.
 */
export async function trip(lookup: Extract<Lookup, { kind: "trip" }>, fr: boolean, signal: AbortSignal): Promise<Found | null> {
  const t = jetText(fr);
  let from: Airport[], to: Airport[], names: [string, string];
  if ("between" in lookup) {
    const found = await split(lookup.between, signal);
    if (!found) return null;
    [names, from, to] = [[found[0], found[2]], found[1], found[3]];
  } else {
    names = [lookup.from, lookup.to];
    [from, to] = await Promise.all(names.map((name) => endsOf(name, signal))) as [Airport[], Airport[]];
  }
  signal.throwIfAborted();
  if (!from.length || !to.length) return null;
  // Say the place as it was asked, "Orly" and not its city; a code is turned into a city.
  const title = (airports: Airport[], name: string) =>
    airports[0].match === "code" ? cityOf(airports[0].city) || airports[0].iata || airports[0].icao : name.replace(/(^|[ -])[a-z]/g, (letter) => letter.toUpperCase());
  const places = { from: title(from, names[0]), to: title(to, names[1]) };
  const [a, b] = [from[0], to[0]];
  const km = a.latitude != null && a.longitude != null && b.latitude != null && b.longitude != null
    ? Math.round(distanceKm([a.latitude, a.longitude], [b.latitude, b.longitude]))
    : undefined;
  let reversed = false;
  let rows = await timetabled(from, to, signal);
  if (!rows.length) {
    rows = await timetabled(to, from, signal);
    reversed = rows.length > 0;
  }
  const times = rows.map(blockMinutes).filter((minutes): minutes is number => !!minutes);
  const distance = km == null ? "" : " " + t("tripKm", { km: km.toLocaleString(fr ? "fr-FR" : "en-US") });
  if (times.length) {
    const mean = times.reduce((sum, value) => sum + value, 0) / times.length;
    const airlines = [...new Set(rows.map((row) => row.airline_name).filter(Boolean))].slice(0, 3).join(", ");
    return {
      answer: t(reversed ? "tripReverse" : "trip", { ...places, time: clock(mean), n: times.length })
        + distance + (airlines ? " " + t("tripBy", { airlines }) : ""),
    };
  }
  if (km == null) return { answer: t("tripUnknown", places), notice: true };
  // Cruise near 780 km/h, plus half an hour of taxiing, climb and approach.
  return { answer: t("tripEstimate", { ...places, time: clock((km / 780) * 60 + 30) }) + distance };
}

/** Where one airframe is and what it is, from its registration or ICAO24 code. */
export async function airframe(ident: string, fr: boolean, world: readonly Flight[], signal: AbortSignal): Promise<Found> {
  const t = jetText(fr);
  const known = await api.aircraftLookup(ident, signal).catch(() => null);
  signal.throwIfAborted();
  if (!known) return { answer: t("noAircraft", { ident }), notice: true };
  const heard = world.find((flight) => flight.icao24 === known.icao24);
  const [history, info] = await Promise.all([
    api.airframeHistory(known.icao24, signal).catch(() => null),
    // The world snapshot is minutes old: a flight that just took off is not in it yet.
    heard ? null : api.flightInfo(known.icao24, undefined, signal).catch(() => null),
  ]);
  signal.throwIfAborted();
  const live = heard ?? (info?.live_state ? liveAircraftToFlight(info.live_state) : undefined);
  const current = history?.history.find((entry) => entry.current);
  const model = known.registry?.type || history?.airframe.model || current?.model;
  const owner = known.registry?.owner || current?.operator || (current?.private ? null : current?.owner);
  const year = history?.airframe.built?.toString().slice(0, 4);
  const facts = [model, owner && t("ownedBy", { owner }), year && t("builtIn", { year })].filter(Boolean).join(", ");
  const name = known.registration || ident;
  const where = live ? t("flyingNow", { callsign: live.callsign || name }) : t("notFlying");
  return {
    answer: `${name}${facts ? ` : ${facts}` : ""}. ${where}`,
    flight: live && { ...live, registration: known.registration ?? live.registration, aircraft_type: live.aircraft_type ?? known.registry?.type_code },
  };
}

/** Every 7500, 7600 and 7700 being squawked in the world. */
export async function emergencies(fr: boolean, signal: AbortSignal): Promise<Found> {
  const t = jetText(fr);
  const feed = await api.emergencies(signal);
  const flights = feed.states.map(liveAircraftToFlight);
  const late = feed.status === "delayed" ? " " + t("feedLate") : "";
  if (!flights.length) return { answer: t("noEmergency") + late };
  const names = flights.slice(0, 5)
    .map((flight) => `${flight.callsign || flight.registration || flight.icao24.toUpperCase()} (${flight.squawk ?? emergencyInfo(flight)?.code ?? "?"}${flight.airline_name ? `, ${flight.airline_name}` : ""})`)
    .join(", ");
  return { answer: t(flights.length === 1 ? "oneEmergency" : "someEmergencies", { n: flights.length, names }) + late, flight: flights[0] };
}
