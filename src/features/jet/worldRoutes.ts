import { operatorCode } from "../../shared/aircraftIdentity";
import type { Airport, Flight, GlobalRoutesResponse } from "../../shared/types";
import { bearingDeg, contradictsRoute, distanceKm } from "../../shared/utils";
import { positionAge } from "../flights/flightTelemetry";
import { NO_FILTERS } from "../map/mapFilters";
import { countryCode, findPlace } from "./airportSearch";
import { areaOf, type Area } from "./areas";
import type { Criteria } from "./criteria";
import { recentPosition } from "./evidence";
import type { BoardRoute, Turn } from "./history";
import { metroName, METROS } from "./metros";
import { normalize } from "./places";
import { regionName, regionOf } from "./regions";
import { operator, search } from "./search";
import { jetText } from "./text";
import { sameWord, type Doubt } from "./understand";
import { newest, readAgain } from "./worldSearch";

/*
 * Who flies where, anywhere in the world: the Global snapshot joined with the usual route of each callsign
 * (docs/adr/0025-jet-world-routes.md). It reads the whole sky, never the visitor's screen, and costs no paid
 * page. A usual route is not a confirmation: aircraft that are nowhere near theirs are left out, and the rest
 * is said to be usual.
 */
export interface WorldRead {
  snapshotTime: number;
  flights: readonly Flight[];
  routes: GlobalRoutesResponse;
  catalogue: ReadonlyMap<string, Airport>;
  /** The reading is incomplete. */
  partial?: boolean;
  /** Results already shown, when the visitor asks for another one. */
  seen?: ReadonlySet<string>;
}
export type WorldAnswer = Pick<Turn, "answer" | "notice" | "result" | "others" | "count" | "choices">;

/** One end of a journey: a city with all its airports, a country, a continent. */
export interface End {
  label: string;
  has: (icao: string) => boolean;
  /** The main airport, for a button. */
  main?: Airport;
}

/** The name of a region, country or large city in the language of the answer. */
export function placeName(place: string, fr: boolean): string | undefined {
  const name = normalize(place).replace(/[-']/g, " ").trim();
  const country = countryCode(name);
  return regionName(name, fr) ?? (country ? new Intl.DisplayNames([fr ? "fr" : "en"], { type: "region" }).of(country) : metroName(name, fr));
}

export async function endOf(place: string, catalogue: ReadonlyMap<string, Airport>, signal: AbortSignal, fr: boolean): Promise<End | Doubt> {
  const name = normalize(place).replace(/[-']/g, " ").trim();
  const title = name.replace(/(^| )[a-z]/g, (letter) => letter.toUpperCase());
  const region = regionOf(name);
  if (region) return { label: placeName(name, fr) ?? title, has: (icao) => /^[A-Z]{4}$/.test(icao) && region.test(icao) };
  const country = countryCode(name);
  if (country) return { label: placeName(name, fr) ?? title, has: (icao) => catalogue.get(icao)?.country === country };
  const metro = METROS.find(([names]) => names.split("|").includes(name))?.[1].split(" ");
  const airports = metro && [...catalogue.values()].filter((airport) => metro.includes(airport.iata ?? ""));
  if (airports?.length) {
    const codes = new Set(airports.map(({ icao }) => icao));
    return { label: placeName(name, fr) ?? title, has: (icao) => codes.has(icao), main: airports.find(({ iata }) => iata === metro![0]) };
  }
  const found = await findPlace(place, signal);
  if (!metro && !found.airports.length) {
    const city = METROS.find(([names]) => names.split("|").some((known) => known.length > 5 && sameWord(name, known)));
    if (city) return endOf(city[0].split("|")[0], catalogue, signal, fr);
  }
  if (!found.airports.length) return { place, airports: found.doubtful ?? [] };
  // "Toukyo", "washingon": once the airport is recognised, its city keeps all of its airports.
  const family = found.airports[0].match === "close" ? METROS.find(([names, iata]) => iata.split(" ").includes(found.airports[0].iata ?? "") && names.split("|").some((known) => sameWord(name, known))) : undefined;
  if (!metro && family) return endOf(family[0].split("|")[0], catalogue, signal, fr);
  const codes = new Set(found.airports.map(({ icao }) => icao));
  return { label: found.label.replace(/^[a-z]/, (letter) => letter.toUpperCase()), has: (icao) => codes.has(icao), main: found.airports[0] };
}

/** The place a search names. Words it dragged along are dropped: "portugal qui a decolle". */
async function placed(place: string, catalogue: ReadonlyMap<string, Airport>, signal: AbortSignal, fr: boolean): Promise<End | Doubt> {
  const whole = await endOf(place, catalogue, signal, fr);
  if ("has" in whole) return whole;
  const words = normalize(place).split(/[^a-z0-9]+/);
  for (let n = words.length - 1; n > 0; n--) {
    const name = words.slice(0, n).join(" ");
    if (name.length < 4) break;
    const end = await endOf(name, catalogue, signal, fr);
    if ("has" in end && end.main?.match !== "close") return end;
  }
  return whole;
}

/** Where an aircraft is on its usual route: the leg between stops `leg` and `leg + 1`. */
export interface Trip {
  stops: string[];
  leg: number;
  /** Only one leg fits where the aircraft is and where it is heading. */
  sure: boolean;
}

/** The part of the route an aircraft is flying. Undefined: it is not on that route, whatever its callsign says. */
export function tripOf(flight: Pick<Flight, "latitude" | "longitude" | "true_track">, route: string, catalogue: ReadonlyMap<string, Airport>): Trip | undefined {
  const stops = route.split("-");
  const at: [number, number] = [flight.latitude!, flight.longitude!];
  const points = stops.map((icao) => {
    const airport = catalogue.get(icao);
    return airport?.latitude != null && airport.longitude != null ? ([airport.latitude, airport.longitude] as [number, number]) : undefined;
  });
  const legs: { leg: number; score: number; away: boolean }[] = [];
  let blind = false;
  for (let leg = 0; leg < stops.length - 1; leg++) {
    const from = points[leg], to = points[leg + 1];
    if (!from || !to) {
      blind = true;
      continue;
    }
    const direct = distanceKm(from, to), behind = distanceKm(from, at), ahead = distanceKm(at, to);
    if (contradictsRoute(at, flight.true_track, from, to)) continue;
    const extra = behind + ahead - direct;
    const off = flight.true_track == null ? 0 : Math.abs(((flight.true_track - bearingDeg(at, to) + 540) % 360) - 180);
    legs.push({ leg, score: extra / (direct + 100) + off / 180, away: off > 110 });
  }
  if (!legs.length) return blind && stops.length === 2 ? { stops, leg: 0, sure: false } : undefined;
  legs.sort((a, b) => a.score - b.score);
  return { stops, leg: legs[0].leg, sure: !blind && !legs[0].away && (legs.length === 1 || legs[1].score - legs[0].score > 0.3) };
}

/** Stops the visitor's journey covers, as indexes of `stops`. A stop on the way does not break a pair. */
function covers({ stops, leg }: Trip, from?: End, to?: End): [number, number] | undefined {
  if (!from) return !to || to.has(stops[leg + 1]) ? [leg, leg + 1] : undefined;
  if (!to) return from.has(stops[leg]) ? [leg, leg + 1] : undefined;
  for (let start = leg; start >= 0; start--)
    if (from.has(stops[start])) for (let end = leg + 1; end < stops.length; end++) if (to.has(stops[end])) return [start, end];
}

/** Airlines that only carry freight. Others fly freight too, and nothing in the feed says so. */
const FREIGHT = new Set("FDX UPS GTI CLX BCS CKS ABX ATN NCA CKK SQC GEC ABW CAO CSS CYZ TAY ABR FPO BOX DHK DHX DAE LCO MPH SOO WGN AJT NPT HYT KYE SRR MNB ICV AHK CJT PAC LTG MSX SWN CLU TGO GSS AZG RUN SLN TUP VDA CVK SDX".split(" "));
const freight = (flight: Flight) => FREIGHT.has(operatorCode(flight)) || /\b(?:cargo|freight)/i.test(operator(flight)?.[1] ?? "");
/** The most common private jets; the type index reads twelve types at once. */
export const PRIVATE_JETS = "GLF5,GLF6,GLEX,GL5T,CL35,CL60,C68A,C56X,E55P,F2TH,FA7X,C25B";

const airlineOf = (flight: Flight) => operator(flight)?.[1] ?? flight.airline_name;
const counted = (items: readonly (string | undefined | null)[]) => {
  const seen = new Map<string, number>();
  for (const item of items) if (item) seen.set(item, (seen.get(item) ?? 0) + 1);
  return [...seen].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
};
const isDoubt = (end: End | Doubt | undefined): end is Doubt => !!end && "airports" in end;

/** Whether this module answers the search: one about a route, an area or a ranking of the whole sky. */
export const isWorldwide = (criteria: Criteria) =>
  !!(criteria.to || criteria.from || criteria.over || criteria.top || criteria.cargo || criteria.privateJet || (criteria.world && (criteria.airline || criteria.type) && !criteria.sort && !criteria.military) || criteria.sort === "longest" || criteria.sort === "shortest");

/** Whether the search is about journeys, and not only about where aircraft are. */
export const needsRoutes = (criteria: Criteria) =>
  !!(criteria.from || criteria.to || (criteria.top && criteria.top !== "airlines") || criteria.sort === "longest" || criteria.sort === "shortest");

/** Seconds after which a position no longer says where an aircraft is. The feed keeps some for hours. */
const OLD_FIX = 15 * 60;

interface Match { flight: Flight; trip?: Trip; span?: [number, number] }

function routeMatch(flight: Flight, { routes, catalogue }: Pick<WorldRead, "routes" | "catalogue">, criteria: Criteria, from?: End, to?: End): Match | undefined {
  const route = routes.routes[flight.callsign.trim().toUpperCase()];
  const trip = route ? tripOf(flight, route, catalogue) : undefined;
  const span = trip && (covers(trip, from, to) ?? (criteria.either ? covers(trip, to, from) : undefined));
  if (needsRoutes(criteria) && !span) return;
  return { flight, trip, span };
}

/** The aircraft a search is about. A place nobody knows comes back as a doubt. */
export async function matching(criteria: Criteria, { flights, routes, catalogue, snapshotTime }: Pick<WorldRead, "snapshotTime" | "flights" | "routes" | "catalogue">, signal: AbortSignal, fr: boolean) {
  const [from, to] = await Promise.all([criteria.from, criteria.to].map((place) => (place ? placed(place, catalogue, signal, fr) : undefined)));
  if (isDoubt(from)) return { doubt: from };
  if (isDoubt(to)) return { doubt: to };
  let area: Area | undefined;
  for (let words = criteria.over?.split(" ") ?? []; words.length && !area; words = words.slice(0, -1)) area = await areaOf(words.join(" "));
  if (criteria.over && !area) return { doubt: { place: criteria.over, airports: [] } };
  // "The busiest French airports": the country is that of the airports, not of the airlines.
  const land = criteria.top === "airports" ? criteria.country?.split(",") : undefined;
  const ranked = criteria.sort === "longest" || criteria.sort === "shortest" ? undefined : criteria.sort;
  const flying = search({ ...criteria, sort: ranked, ...(land ? { country: undefined } : {}) }, flights.filter((flight) => flight.on_ground === false), NO_FILTERS).visible;
  const matches: Match[] = [];
  for (const flight of flying) {
    if (criteria.cargo && !freight(flight)) continue;
    // Only the aircraft of the types asked for came back with one.
    if (criteria.privateJet && !flight.aircraft_type) continue;
    if ((positionAge(flight, snapshotTime) ?? Infinity) > OLD_FIX) continue;
    if (area && !area.contains(flight.latitude!, flight.longitude!)) continue;
    const match = routeMatch(flight, { routes, catalogue }, criteria, from, to);
    if (match) matches.push(match);
  }
  return { from, to, area, land, matches };
}

/** Aircraft out of receiver range: which route, when and where they were last heard. */
export function sayLost(lost: GlobalRoutesResponse["lost"], catalogue: ReadonlyMap<string, Airport>, fr: boolean): string {
  const t = jetText(fr);
  const code = (icao: string) => catalogue.get(icao)?.iata || icao;
  const nearby = (lat: number, lon: number) => {
    let best: Airport | undefined, least = 1500;
    for (const airport of catalogue.values()) {
      if (airport.airport_type !== "large_airport" || airport.latitude == null || Math.abs(airport.latitude - lat) > 14) continue;
      const away = distanceKm([lat, lon], [airport.latitude, airport.longitude!]);
      if (away < least) [best, least] = [airport, away];
    }
    return best ? ` ${t("kmFrom", { km: Math.round(least).toLocaleString(fr ? "fr-FR" : "en-US"), place: best.city?.split(/[,(/]/)[0].trim() || best.name })}` : "";
  };
  return lost.map(([, callsign, route, heard, lat, lon]) => {
    const stops = route.split("-");
    return `${callsign} (${code(stops[0])} → ${code(stops.at(-1)!)}), ${t("lastHeard", { time: new Date(heard * 1000).toISOString().slice(11, 16) })}${nearby(lat, lon)}`;
  }).join(fr ? " ; " : "; ");
}

/** Answers a search over the whole sky, with up to four aircraft read again before they are shown. */
export async function askWorld(criteria: Criteria, read: WorldRead, fr: boolean, signal: AbortSignal): Promise<{ found: WorldAnswer; flights: Flight[] } | { doubt: Doubt }> {
  const t = jetText(fr);
  const { routes, catalogue } = read;
  const result = await matching(criteria, read, signal, fr);
  if ("doubt" in result && result.doubt) return { doubt: result.doubt };
  const { from, to, area, land, matches } = result as Exclude<typeof result, { doubt: Doubt }> & { matches: Match[] };
  const say = (value: number) => Math.round(value).toLocaleString(fr ? "fr-FR" : "en-US");
  const km = (icaoA: string, icaoB: string) => {
    const a = catalogue.get(icaoA), b = catalogue.get(icaoB);
    return a?.latitude != null && b?.latitude != null ? distanceKm([a.latitude, a.longitude!], [b.latitude, b.longitude!]) : 0;
  };
  const code = (icao: string) => catalogue.get(icao)?.iata || icao;
  const city = (icao: string) => catalogue.get(icao)?.city?.split(/[,(/]/)[0].trim() || catalogue.get(icao)?.name || "";
  const minutes = Math.round((Date.now() / 1000 - read.snapshotTime) / 60);
  const title = [
    from && to ? `${from.label} ${criteria.either ? "↔" : "→"} ${to.label}` : from ? t("leaving", { place: from.label }) : to ? t("goingTo", { place: to.label }) : "",
    area?.label(fr).replace(/^[a-z]/, (letter) => letter.toUpperCase()),
  ].filter(Boolean).join(", ");
  const capital = (text: string) => text[0].toUpperCase() + text.slice(1);
  const header = title ? `${title}${fr ? " :" : ":"} ` : "";
  const known = Object.keys(routes.routes).length;
  const routed = needsRoutes(criteria);
  const basis = [
    minutes >= 2 ? t("readingAge", { n: minutes }) : "",
    routed ? t("routesKnown", { known: say(known), all: say(routes.airborne) }) : "",
    criteria.cargo ? t("cargoOnly") : "",
    criteria.privateJet ? t("privateTypes") : criteria.type ? t("typedOnly") : "",
    read.partial ? t("partialWorld") : "",
  ].filter(Boolean).join(" ");

  // Lost over an ocean: not in the count, but not absent either.
  const airline = criteria.airline && normalize(criteria.airline);
  const plain = !criteria.type && !criteria.over && !criteria.military && !criteria.privateJet && !criteria.country && !criteria.moving && criteria.minFt == null && criteria.maxFt == null && criteria.heading == null && !criteria.cargo;
  const lost = !routed || !plain || criteria.top || criteria.sort ? [] : routes.lost.filter(([icao24, callsign, route]) => {
    const stops = route.split("-");
    const all: Trip[] = stops.slice(1).map((_, leg) => ({ stops, leg, sure: false }));
    return (!airline || normalize(airlineOf({ icao24, callsign } as Flight) ?? "").includes(airline))
      && all.some((trip) => covers(trip, from, to) ?? (criteria.either ? covers(trip, to, from) : undefined));
  });
  const lostText = lost.length ? ` ${t(lost.length === 1 ? "lostOne" : "lostSome", { n: lost.length })} ${sayLost(lost.slice(0, 3), catalogue, fr)}.` : "";

  if (criteria.top) {
    const legs = matches.filter(({ trip }) => trip);
    const list = criteria.top === "airlines" ? counted(matches.map(({ flight }) => airlineOf(flight)))
      : counted(legs.flatMap(({ trip }) => [
        ...(criteria.top !== "destinations" ? [trip!.stops[trip!.leg]] : []),
        ...(criteria.top !== "origins" ? [trip!.stops[trip!.leg + 1]] : []),
      ]).filter((icao) => !land || land.includes(catalogue.get(icao)?.country ?? ""))).map(([icao, n]) => [`${city(icao)} ${code(icao)}`.trim(), n] as [string, number]);
    if (!list.length) return { found: { answer: `${header}${t("noneRoute")} ${basis}`.trim(), notice: true }, flights: [] };
    const total = criteria.top === "airlines" ? matches.length : legs.length;
    const name = criteria.airline ? `${criteria.airline}, ` : "";
    return { found: { answer: capital(`${header}${t(`top.${criteria.top}`, { n: say(total), name })} ${list.slice(0, 8).map(([label, n]) => `${label} (${say(n)})`).join(", ")}. ${basis}`.trim()), count: total }, flights: [] };
  }

  const length = ({ trip }: Match) => (trip ? km(trip.stops[trip.leg], trip.stops[trip.leg + 1]) : 0);
  let ordered = matches;
  if (criteria.sort === "longest" || criteria.sort === "shortest") {
    const sign = criteria.sort === "longest" ? -1 : 1;
    ordered = matches.filter((item) => item.trip?.sure && length(item) > 0).sort((a, b) => sign * (length(a) - length(b)));
  } else if (!criteria.sort) {
    // At cruise first: an aircraft on approach has landed by the time its card opens.
    const cruising = ({ flight }: Match) => Number((flight.baro_altitude ?? 0) > 6000);
    ordered = [...matches].sort((a, b) => Number(!!b.trip?.sure) - Number(!!a.trip?.sure) || cruising(b) - cruising(a) || Number(!!b.span) - Number(!!a.span) || a.flight.icao24.localeCompare(b.flight.icao24));
  }
  const count = ordered.length;
  const gate = from?.main && (from.main.iata || from.main.icao);
  const departures = gate ? [{ label: t("nextFrom", { code: gate }), ask: fr ? `prochains départs de ${gate}` : `next departures from ${gate}` }] : [];
  if (!count) {
    const far = from?.main && to?.main && km(from.main.icao, to.main.icao) > 3000;
    const choices = [
      ...(from && to && !criteria.either ? [{ label: `${to.label} → ${from.label}`, ask: fr ? `vols de ${to.label} à ${from.label}` : `flights from ${to.label} to ${from.label}` }] : []),
      ...(to && (from || criteria.airline || criteria.type || criteria.cargo) ? [{ label: t("allTo", { place: to.label }), ask: fr ? `vols vers ${to.label}` : `flights to ${to.label}` }] : []),
      ...departures,
    ];
    return { found: { answer: `${header}${t("noneRoute")}${lostText || (far ? ` ${t("oceanGap")}` : "")} ${basis}`.trim(), notice: true, ...(choices.length ? { choices } : {}) }, flights: [] };
  }

  const legOf = ({ trip, span }: Match): BoardRoute | undefined => {
    if (!trip) return;
    const [start, end] = span ?? [trip.leg, trip.leg + 1];
    const [a, b] = [trip.stops[start], trip.stops[end]];
    return { from: code(a), fromCity: city(a), to: code(b), toCity: city(b), board: "", source: trip.sure ? "usual" : "unsure" };
  };
  const named = (match: Match) => {
    const leg = legOf(match);
    return `${match.flight.callsign || match.flight.registration || match.flight.icao24.toUpperCase()}${leg ? ` (${leg.from} → ${leg.to})` : ""}`;
  };
  const waiting = ordered.filter(({ flight }) => !read.seen?.has(flight.icao24));
  if (!waiting.length) return { found: { answer: t(count === 1 ? "onlyOne" : "exhausted", { n: count }), notice: true }, flights: [] };
  // Count at snapshot time, but only offer cards for recent positions.
  const batch = waiting.slice(0, 4);
  const live = await Promise.all(batch.map(({ flight }) => readAgain(flight, signal)));
  signal.throwIfAborted();
  const shown = batch.flatMap((original, i) => {
    const flight = newest(original.flight, live[i]);
    if (!recentPosition(flight) || flight.on_ground !== false || (area && !area.contains(flight.latitude!, flight.longitude!))) return [];
    const match = flight === original.flight ? original : routeMatch(flight, read, criteria, from, to);
    return match ? [{ match, flight }] : [];
  });
  const said = read.seen?.size ? t("nextOne") : `${header}${t(count === 1 ? "foundOneWorld" : "foundWorld", { n: say(count), place: area ? t("inArea") : "" })}`;
  const best = ordered[0];
  const extreme = criteria.sort === "longest" || criteria.sort === "shortest" ? ` ${t(`sort.${criteria.sort}`)}${fr ? " :" : ":"} ${named(best)}, ${say(length(best))} km.` : "";
  const card = ({ match, flight }: (typeof shown)[number]) => ({
    icao24: flight.icao24, callsign: flight.callsign || flight.registration || flight.icao24.toUpperCase(),
    label: airlineOf(flight) ?? "", details: flight.aircraft_type ?? "", route: legOf(match),
  });
  const how = criteria.sort && !extreme ? ` ${t("here", { how: t(`sort.${criteria.sort}`) })}` : "";
  const older = shown.length ? how : ` ${t("unconfirmedFlights")} ${batch.map(named).join(", ")}.`;
  const [first, ...others] = shown.map(card);
  return {
    found: { answer: `${said}${extreme}${older}${lostText} ${basis}`.trim(), count, ...(first ? { result: first } : {}), ...(others.length ? { others } : {}), ...(criteria.next && departures.length ? { choices: departures } : {}) },
    flights: shown.map(({ flight }) => flight),
  };
}
