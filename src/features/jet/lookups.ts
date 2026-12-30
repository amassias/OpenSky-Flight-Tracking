import { nationality } from "./criteria";
import { api } from "../../shared/api";
import type { Airport, Flight, FlightAwareDetails, FlightMode } from "../../shared/types";
import { recentPosition } from "./evidence";
import { distanceKm, emergencyInfo, liveAircraftToFlight } from "../../shared/utils";
import type { AdvisoryResponse, VolcanoResponse } from "../weather/weatherData";
import { cityOf, findPlace } from "./airportSearch";
import { normalize } from "./places";
import { jetText } from "./text";
import { sameWord } from "./understand";
import { readAgain } from "./worldSearch";

/*
 * Questions the screen cannot answer: they are read from the site's own data. The page asks the API and
 * writes the answer itself, so no figure comes from the model: docs/adr/0021-jet-reads-the-site-data.md.
 */
export type Lookup =
  /** `between` is the two places as typed, when nothing in the sentence separates them. */
  | { kind: "trip"; from: string; to: string; distanceOnly?: true; unit?: "NM" | "mi" }
  | { kind: "trip"; between: string[] }
  | { kind: "aircraft"; ident: string }
  /** `code`: only that squawk was asked for. */
  | { kind: "emergencies"; code?: string }
  | { kind: "hazards"; volcanoes: boolean }
  | { kind: "history"; ident: string }
  /** Flights observed at one airport over one UTC day, `ago` days back. */
  | { kind: "day"; place: string; mode: FlightMode; ago: number };

export interface Found {
  answer: string;
  notice?: boolean;
  /** An aircraft in the air to show as a card, or to open. */
  flight?: Flight;
  /** The others found with it, that one included. */
  flights?: Flight[];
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
    && !/\b(?:c'est quoi|qu'est|veut dire|signifie|what is a|what does|mean|explique|explain|onglet|tab)\b/.test(q)) {
    const codes = q.match(/\b7[567]00\b/g);
    return { kind: "emergencies", ...(codes?.length === 1 ? { code: codes[0] } : {}) };
  }

  if (/\b(?:sigmets?|airmets?|volcans?|volcano(?:es)?|cendres volcaniques|volcanic ash|turbulences?|givrage|icing|orages?|thunderstorms?|cyclones?)\b/.test(q)
    && /\b(?:y a|a t il|y a t il|quels?|quelles?|liste|ou sont|ou y|any|are there|which|where are|list)\b/.test(q)) return { kind: "hazards", volcanoes: /volcan|cendre|ash/.test(q) };

  const day = q.match(/\b(?:hier|yesterday|avant hier|aujourd'hui|today)\b/)?.[0];
  const flown = day && /\b(?:vols?|flights?|departs?|arrivees?|departures?|arrivals?|decoll\w*|atterri\w*)\b/.test(q)
    && q.replace(/\b(?:avant hier|hier|yesterday|aujourd'hui|today)\b/, " ").trim().match(/^.*\b(?:de |d'|a |au |from |at |to )([a-z][a-z' -]{1,30}?)\s*$/)?.[1];
  if (day && flown) {
    return { kind: "day", place: flown.trim(), mode: /arriv|atterri|land|\bto\b/.test(q) ? "arrival" : "departure", ago: day === "avant hier" ? 2 : /hier|yesterday/.test(day) ? 1 : 0 };
  }

  const ident = q.match(REGISTRATION)?.[1];
  if (ident && /\b(?:derniers? vols?|ses vols|vols? recents?|historique (?:des vols|recent)|ou (?:est|etait) (?:il )?alle|recent flights|last flights|flight history)\b/.test(q)) return { kind: "history", ident: ident.toUpperCase() };
  if (ident && (q === ident || ABOUT_AN_AIRFRAME.test(q))) return { kind: "aircraft", ident: ident.toUpperCase() };

  const asksTime = TRIP.test(q);
  const asksDistance = /\b(?:distance|how far|quelle distance)\b/.test(q);
  if (!asksTime && !asksDistance) return;
  // "Combien de temps avant qu'il atterrisse" is about the open flight, not about two places.
  if (/\b(?:reste|avant|retard|delay|until|before|left|atterri\w*|landing)\b/.test(q)) return;
  // "... in nautical miles" names the unit, not the second place.
  const spoken = q.replace(/ (?:in|en) (?:milles? nautiques?|nautical miles?|miles?|nm|km|kilometres?)$/, "");
  const pair = spoken.match(/\b(?:entre|between) (.+?) (?:et|and) (.+)$/)
    ?? spoken.match(/\b(?:de|from|d') ?(.+?) (?:a|jusqu'a|vers|to) (.+)$/)
    ?? spoken.match(/^(?:.* )?(\S+(?:[ -]\S+)?) ?(?:-|–|→|>) ?(\S+(?:[ -]\S+)?)$/);
  const clean = (place: string) => place.replace(/'/g, " ").split(" ").filter((word) => word && !TRIP_WORDS.has(word)).join(" ");
  if (pair) {
    const from = clean(pair[1]), to = clean(pair[2]);
    const unit = /\b(?:milles? nautiques?|nautical miles?|nm)\b/.test(q) ? "NM" as const : /\bmiles?\b/.test(q) ? "mi" as const : undefined;
    if (from && to) return { kind: "trip", from, to, ...(unit ? {unit} : {}), ...(asksDistance && !asksTime ? { distanceOnly: true } : {}) };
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
  if (a.do === "hazards" && only("volcanoes")) return { kind: "hazards", volcanoes: a.volcanoes === true };
  if (a.do === "history" && only("query") && typeof a.query === "string" && /^[A-Za-z0-9-]{2,10}$/.test(a.query)) return { kind: "history", ident: a.query.toUpperCase() };
  if (a.do === "day" && only("airport", "direction", "ago")) {
    const at = place(a.airport);
    const ago = a.ago === undefined ? 1 : a.ago;
    return at && typeof ago === "number" && Number.isInteger(ago) && ago >= 0 && ago <= 30
      ? { kind: "day", place: at, mode: a.direction === "arrival" ? "arrival" : "departure", ago } : undefined;
  }
}

const clock = (minutes: number) => {
  const rounded = Math.round(minutes / 5) * 5;
  const hours = Math.floor(rounded / 60);
  return hours ? `${hours} h ${String(rounded % 60).padStart(2, "0")}` : `${rounded} min`;
};

const endsOf = async (place: string, signal: AbortSignal) => (await findPlace(place, signal)).airports;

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
  const label = (asked: string) => findPlace(asked, signal).then((place) => place.label);
  const places = { from: await label(names[0]), to: await label(names[1]) };
  const [a, b] = [from[0], to[0]];
  const km = a.latitude != null && a.longitude != null && b.latitude != null && b.longitude != null
    ? Math.round(distanceKm([a.latitude, a.longitude], [b.latitude, b.longitude]))
    : undefined;
  if ("distanceOnly" in lookup && lookup.distanceOnly) {
    if (km == null) return { answer: t("tripUnknown", places), notice: true };
    if (lookup.unit) {
      const converted = Math.round(km / (lookup.unit === "NM" ? 1.852 : 1.609344));
      return { answer: `${places.from} → ${places.to} ≈ ${converted.toLocaleString(fr ? "fr-FR" : "en-US")} ${lookup.unit}` };
    }
    return { answer: `${places.from} → ${places.to}. ${t("tripKm", { km: km.toLocaleString(fr ? "fr-FR" : "en-US") })}` };
  }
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

/** Where one airframe is and what it is, from its registration or ICAO24 code. `world` is null when it could not be read. */
export async function airframe(ident: string, fr: boolean, world: readonly Flight[] | null, signal: AbortSignal): Promise<Found> {
  const t = jetText(fr);
  const known = await api.aircraftLookup(ident, signal).catch(() => null);
  signal.throwIfAborted();
  if (!known) return { answer: t("noAircraft", { ident }), notice: true };
  const heard = world?.find((flight) => flight.icao24 === known.icao24 && recentPosition(flight));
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
  const where = live && recentPosition(live) && live.on_ground === false
    ? t("flyingNow", { callsign: live.callsign || name })
    : t(world || live ? "notFlying" : "flightUnknown");
  return {
    answer: `${name}${facts ? ` : ${facts}` : ""}. ${where}`,
    flight: live && { ...live, registration: known.registration ?? live.registration, aircraft_type: live.aircraft_type ?? known.registry?.type_code },
  };
}

/** Every 7500, 7600 and 7700 being squawked in the world. */
export async function emergencies(fr: boolean, signal: AbortSignal, code?: string): Promise<Found> {
  const t = jetText(fr);
  const all = await api.emergencies(signal);
  const feed = code ? { ...all, states: all.states.filter((state) => state.squawk === code) } : all;
  const heard = feed.states.map(liveAircraftToFlight);
  const fresh = heard.filter((flight) => recentPosition(flight));
  // The feed can be a few minutes old: read its other aircraft again, live, before giving up on placing them.
  const again = await Promise.all(heard.filter((flight) => !fresh.includes(flight)).slice(0, 4).map((flight) => readAgain(flight, signal)));
  const flights = [...fresh, ...again.filter((flight): flight is Flight => !!flight && (!code || flight.squawk === code) && !!emergencyInfo(flight))];
  // One that stopped squawking has been read again; one that was not heard keeps the code it had.
  const settled = new Set([...flights, ...again.filter((flight) => !!flight)].map((flight) => flight!.icao24));
  const unplaced = heard.filter((flight) => !settled.has(flight.icao24));
  // An old position does not erase the code: name the aircraft and say how old the data is.
  const old = unplaced.slice(0, 5).map((flight) => `${flight.callsign?.trim() || flight.icao24.toUpperCase()} (${flight.squawk ?? "?"})`).join(", ");
  if (unplaced.length && !flights.length) {
    const names = old;
    return { answer: fr ? `Codes d’urgence relevés, mais avec des positions trop anciennes pour situer les avions : ${names}.` : `Emergency codes were received, but the positions are too old to place the aircraft: ${names}.` };
  }
  const late = feed.status === "delayed" ? " " + t("feedLate") : "";
  if (!flights.length) {
    const others = code ? all.states.map(liveAircraftToFlight).filter((flight) => recentPosition(flight)).length : 0;
    const more = others ? (fr ? ` ${others} ${others > 1 ? "avions émettent" : "avion émet"} un autre code d’urgence.` : ` ${others} aircraft ${others > 1 ? "are" : "is"} squawking another emergency code.`) : "";
    return { answer: (code ? (fr ? `Aucun avion n’émet le code ${code} en ce moment dans le flux disponible.` : `No aircraft in the available feed is squawking ${code} right now.`) : t("noEmergency")) + more + late };
  }
  const names = flights.slice(0, 5)
    .map((flight) => `${flight.callsign || flight.registration || flight.icao24.toUpperCase()} (${flight.squawk ?? emergencyInfo(flight)?.code ?? "?"}${flight.airline_name ? `, ${flight.airline_name}` : ""})`)
    .join(", ");
  const also = !unplaced.length ? "" : fr ? ` Aussi reçu${unplaced.length > 1 ? "s" : ""}, avec une position trop ancienne : ${old}.` : ` Also received, with a position too old to place: ${old}.`;
  return { answer: t(flights.length === 1 ? "oneEmergency" : "someEmergencies", { n: flights.length, names }) + also + late, flight: flights[0], flights };
}

const some = (items: readonly (string | null | undefined)[], max: number) => [...new Set(items.filter(Boolean) as string[])].slice(0, max).join(", ");

export function requestedHazard(q: string) {
  if (/\b(?:volcanic ash|cendres volcaniques)\b/.test(q)) return "volcanic_ash";
  if (/\b(?:icing|givrage)\b/.test(q)) return "icing";
  if (/\b(?:turbulence|turbulences)\b/.test(q)) return "turbulence";
  if (/\b(?:thunderstorms?|orages?)\b/.test(q)) return "thunderstorm";
  if (/\b(?:cyclones?)\b/.test(q)) return "tropical_cyclone";
}

/** SIGMET and AIRMET warnings in force, or the volcanoes of the weekly report. */
export async function hazards(volcanoes: boolean, fr: boolean, signal: AbortSignal, question = ""): Promise<Found> {
  const t = jetText(fr);
  const q = normalize(question);
  const hazard = requestedHazard(q);
  if (volcanoes && !hazard) {
    const report = await api.weather<VolcanoResponse>("volcanoes", undefined, signal);
    return { answer: t("volcanoList", { n: report.volcanoes.length, list: some(report.volcanoes.map((v) => `${v.name} (${v.country})`), 8) }) };
  }
  const feed = await api.weather<AdvisoryResponse>("advisories", undefined, signal);
  const now = Date.now() / 1000;
  const advisories = feed.advisories.filter((item) => item.valid_from <= now && now < item.valid_to && (!hazard || item.hazard === hazard));
  const local = /\b(?:in|near|over|at|au|aux|en|sur|pres de) (?!ce moment|cours|the world|cours de)[a-z]/.test(q);
  if (hazard || feed.unavailable.length || local) {
    const regions = some(advisories.map((item) => item.region), 5);
    const summary = fr ? `${advisories.length} avis en cours dans les flux disponibles.` : `${advisories.length} current advisories in the available feeds.`;
    const coverage = local ? (fr ? " Je ne peux pas confirmer la couverture locale à partir de ce relevé." : " This does not establish coverage for the requested area.") : "";
    return { answer: summary + (regions ? " " + regions + "." : "") + coverage };
  }
  if (!advisories.length) return { answer: t("noHazards") };
  const byHazard = new Map<string, string[]>();
  for (const item of advisories) byHazard.set(item.hazard, [...(byHazard.get(item.hazard) ?? []), item.region?.replace(/^[A-Z]{4} /, "") ?? ""]);
  const list = [...byHazard].sort((a, b) => b[1].length - a[1].length)
    .map(([hazard, regions]) => `${hazard.replace(/_/g, " ")} ${regions.length} (${some(regions, 3).toLowerCase()})`).join(fr ? " ; " : "; ");
  return { answer: t("hazardList", { n: advisories.length, list }) };
}

/** The flights one aircraft flew lately, from FlightAware. */
export async function flownBy(ident: string, fr: boolean, signal: AbortSignal): Promise<Found> {
  const t = jetText(fr);
  const known = await api.aircraftLookup(ident, signal).catch(() => null);
  const result = await api.aircraftFlights(known?.registration || ident, signal);
  signal.throwIfAborted();
  if (!result.available) return { answer: t("noTimetable"), notice: true };
  const list = result.flights.filter((flight) => flight.actual_out || flight.actual_off).slice(0, 6).map((flight) => {
    const when = (flight.actual_off ?? flight.actual_out)!.slice(0, 10);
    return `${when} ${cityOf(flight.origin?.city) || "?"} → ${cityOf(flight.destination?.city) || "?"} (${flight.ident})`;
  }).join(fr ? " ; " : "; ");
  return { answer: list ? t("recentFlights", { ident, list }) : t("noRecent", { ident }), notice: !list };
}

/** Flights OpenSky observed at an airport over one day. Null when the words name no airport. */
export async function dayAt(lookup: Extract<Lookup, { kind: "day" }>, fr: boolean, signal: AbortSignal): Promise<Found | null> {
  const t = jetText(fr);
  const { airports, label } = await findPlace(lookup.place, signal);
  if (!airports.length) return null;
  const airport = airports[0];
  const date = new Date(Date.now() - lookup.ago * 86_400_000).toISOString().slice(0, 10);
  const result = await api.flights(airport.icao, date, lookup.mode, signal);
  signal.throwIfAborted();
  const place = airports.length > 1 ? `${label} (${airport.iata || airport.icao})` : label;
  // The source being down is not the same as no flight.
  if (result.source === "unavailable") return { answer: t("dayDown", { date }), notice: true };
  if (!result.flights.length) return { answer: t("noDay", { place, date }), notice: true };
  return {
    answer: t(lookup.mode === "arrival" ? "dayArrivals" : "dayDepartures",
      { n: result.count, place, date, list: some(result.flights.map((flight) => flight.callsign), 8) }),
  };
}

/** A schema-valid model action can still refer to a city copied from an example. */
export function grounded(action: object, question: string, ...context: (string | undefined)[]) {
  const a = action as Record<string, unknown>;
  const tokens = (s:string) => normalize(s).replace(/[^\p{L}\p{N}]+/gu, " ").trim();
  const q = tokens(question);
  const mentioned = (s:unknown) => typeof s === "string" && !!tokens(s) && (" "+q+" ").includes(" "+tokens(s)+" ");
  // The model may spell a place right that the visitor did not.
  const named = (s:unknown) => mentioned(s) || (typeof s === "string" && !!tokens(s) && tokens(s).split(" ").every(word => word.length < 4 || q.split(" ").some(asked => asked.length > 3 && sameWord(asked, word))));
  if (/^(?:what happens|how do|how can|comment|que se passe|ne .* pas|do not|don t)\b/.test(q) && !["trip","lookup","aircraft","history","day"].includes(String(a.do))) return false;
  if (a.do === "search" || a.do === "filter") {
    if (a.world && /\b(?:ici|here|near me|autour de moi|dans cette vue|in this view)\b/.test(q)) return false;
    if (!a.from && /\b(?:from|au depart de|en provenance de)\b/.test(q)) return false;
    if (!a.to && /\b(?:vers|bound for|headed to|a destination de)\b/.test(q)) return false;
    if (/\b(?:except|excluding|without|sauf|hormis|exclure|excepte)\b/.test(q)) return false;
    if (typeof a.country === "string") {
      const countries = new Set(q.split(" ").map(nationality));
      if (/\bscandinav/.test(q)) for (const code of ["NO","SE","DK"]) countries.add(code);
      if (a.country.split(/[, ]+/).some(code => !countries.has(code.toUpperCase()))) return false;
    }
    const numbers = tokens(question).replace(/(\d) (?=\d{3}\b)/g,"$1").match(/\d+/g)?.map(Number) ?? [];
    for (const limit of [a.minFt,a.maxFt,a.minM,a.maxM]) {
      if (typeof limit === "number" && !numbers.includes(limit)) return false;
    }
  }
  const explicit = /\b(?:ouvre|ouvrir|open|select|follow|suis|centre|center|zoom|montre|show|affiche)\b/.test(q);
  if ((a.open || a.do === "airport" || a.do === "flight") && !explicit) return false;
  if (a.do === "day" && /\b(?:demain|tomorrow|tonight|ce soir|next)\b/.test(q)) return false;
  if (a.do === "trip" && (!named(a.from) || !named(a.to))) return false;
  if (a.do === "aircraft" || a.do === "history") return mentioned(a.query);
  for (const value of [a.place,a.airport]) {
    if (value == null || named(value)) continue;
    if (typeof value !== "string" || !context.some(code=>code && tokens(code)===tokens(value))) return false;
  }
  return true;
}

export function lookupFailure(lookup: Lookup, fr: boolean) {
  switch (lookup.kind) {
    case "emergencies": return fr
      ? "Le flux des codes d’urgence est indisponible. Je ne peux pas confirmer les alertes en cours."
      : "The emergency squawk feed is unavailable. I can’t verify current alerts.";
    case "hazards": {
      const feed = lookup.volcanoes ? (fr ? "volcaniques" : "volcanic ash") : "SIGMET/AIRMET";
      return fr ? `Les avis ${feed} sont indisponibles. Je ne peux pas vérifier les risques actuels.`
        : `The ${feed} advisories are unavailable. I can’t verify current hazards.`;
    }
    case "history": return fr ? `L’historique des vols de ${lookup.ident} est indisponible.`
      : `Flight history for ${lookup.ident} is unavailable.`;
    case "aircraft": return fr ? `Les données de suivi de ${lookup.ident} sont indisponibles.`
      : `Tracking data for ${lookup.ident} is unavailable.`;
    case "day": return fr ? "Les observations de vols pour cette journée sont indisponibles." : "Flight observations for that day are unavailable.";
    case "trip": return fr ? "Les données nécessaires au calcul du trajet sont indisponibles." : "The data needed to calculate that route is unavailable.";
  }
}
