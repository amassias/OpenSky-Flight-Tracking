import { comparisonTable } from "./comparison";
import { aboutFlight, cardOf, readSky, REMARKABLE_TYPES, skyAirlines, skyNearest, skySummary, skySurprise, worldCount, type SkyAnswer, type SkyAsk } from "./sky";
import { readWorldAsk, settle } from "./worldAsk";
import { askWorld, isWorldwide, needsRoutes, matching, placeName, PRIVATE_JETS, sayLost } from "./worldRoutes";
import { around, confirmFound, newest, readAgain, SNAPSHOT_LIMIT } from "./worldSearch";
import { stationAnswer } from "./stationAnswer";
import { searchArea } from "./positionSearch";
import { search } from "./search";
import { distanceKm } from "../../shared/utils";
import { timedSearch } from "./timedSearch";
import { readDuration, utcArrival } from "./duration";
import { useEffect, useMemo, useRef, useState } from "react";
import { explanation, recentPosition, weatherMeasurement } from "./evidence";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { usePersistentState } from "../../shared/hooks/usePersistentState";
import { api } from "../../shared/api";
import { recentSnapshot } from "../../shared/recentSnapshot";
import { useLanguage, useT } from "../../shared/i18n";
import { airportConditionsQuery, airportBoardQuery, airportScheduleQuery } from "../airports/airportQueries";
import { setWeatherEnabled, useWeatherEnabled } from "../weather/weatherState";
import { mergeFlightDetails } from "../flights/flightDetails";
import { WEATHER_SECTIONS } from "../weather/weatherCatalogue";
import { useNow } from "../../shared/hooks/useNow";
import { callsignsForFlightNumber, formatDuration, liveAircraftToFlight, parseMapView } from "../../shared/utils";
import { fromModel, weatherCommand } from "./actions";
import { filterMap, findOne } from "./answer";
import { askModel, paused, quotaExhausted, resetOnlinePause } from "./askModel";
import { airportTopic, buildContext, wanted } from "./context";
import { Conversation } from "./Conversation";
import { fromProposal, isAgain, opensLast, parse, type Criteria, typeCodes } from "./criteria";
import { airportIdentity, bare, cityOf, countryCode, findPlace, placeWithin } from "./airportSearch";
import { boardOf } from "./destinations";
import { regionOf } from "./regions";
import { HEAVIEST, LIGHTEST, toFilters } from "./search";
import { callsignsOf, flightAsked, namedFlight } from "./flightLookup";
import { flightCard } from "./flightCard";
import { lastWith, recall, useHistory, type Turn } from "./history";
import { HistoryView } from "./HistoryView";
import { local, type Result } from "./jet";
import { applySettings, fromSettings, mapCommand, type Changes, type PageSettings } from "./mapSettings";
import { lookupFailure, dayAt, grounded, flownBy, hazards, airframe, emergencies, fromLookup, parseLookup, trip, type Found, type Lookup } from "./lookups";
import { JetScene } from "./JetScene";
import { isFrench } from "./language";
import { LineIcon, type LineIconName } from "./lineIcons";
import { comparisonPlaces, normalize, pickAirport, placeAsked } from "./places";
import { routeQuery, withoutBlanks } from "./route";
import { pickScene, topicScene, type Scene } from "./scene";
import { useJetText, jetText } from "./text";
import { airportChoice, fromAsk, lookalikes, plainly, withPlace, type Choice, type Doubt } from "./understand";
import type { Airport, Flight, TrackPoint } from "../../shared/types";
import { NO_FILTERS, activeFilterCount, filterAircraft, type MapFilters } from "../map/mapFilters";
import "./panel.css";

interface Props {
  available: boolean;
  replaying: boolean;
  viewKey: string;
  flight: Flight | null;
  path?: readonly TrackPoint[];
  traffic: readonly Flight[];
  airport?: Airport;
  airports?: ReadonlyMap<string, Airport>;
  filters: MapFilters;
  setFilters: (next: MapFilters) => void;
  openFlight: (flight: Flight) => void;
  openAirport: (airport: Airport) => void;
  menu: (id: "Weather" | "Filters" | "Widgets" | "Settings") => void;
  /** Display settings the page holds itself: theme, labels, trails and airport markers. */
  settings?: PageSettings;
}

/** A suggestion: a question to ask, or a change the page makes itself. */
interface Starter {
  icon: LineIconName;
  label: string;
  ask: string;
  /** Skips reading the question: the suggestion already knows what it wants. */
  criteria?: Criteria;
}
/** A position of the world reading: old for a map, good enough to show where a flight over an ocean is. */
const heardLately = (flight: Flight) => recentPosition(flight, flight.time_position ?? 0) && Date.now() / 1000 - flight.time_position! < SNAPSHOT_LIMIT / 2;
/** "This flight", "its speed": the question is about one aircraft. */
const ONE_AIRCRAFT = /\b(?:ce vol|cet avion|celui[ -]ci|this (?:flight|plane|aircraft))\b/;
const POINTS_BACK = /\b(?:sa|son|il (?:va|vient|arrive|atterrit|est|vole)|vient[- ]il|va[- ]t[- ]il|its?)\b/;

export default function JetPanel({
  available,
  replaying,
  viewKey,
  flight,
  path,
  traffic,
  airport,
  airports,
  filters,
  setFilters,
  openFlight,
  openAirport,
  menu,
  settings,
}: Props) {
  const t = useJetText();
  const title = useT();
  const weatherOn = useWeatherEnabled();
  const uiFrench = useLanguage() === "fr";
  const [query, setQuery] = useState("");
  const [busy, setBusy] = useState(false);
  const [online, setOnline] = usePersistentState("skytrace-jet-cloud", true);
  const [fallback, setFallback] = usePersistentState("skytrace-jet-providers", false);
  const history = useHistory();
  const { turns } = history;
  const record = (turn: Turn) => history.append({ ...turn, selected: airport?.icao, open: flight?.icao24 });
  const client = useQueryClient();
  const [browsing, browse] = useState(false);
  const cardRequest = useRef<AbortController | null>(null);
  // Another conversation, or none: a card asked for in the one before no longer opens.
  useEffect(() => () => cardRequest.current?.abort(), [history.active]);
  const latest = useRef({ traffic, viewKey, filters, replaying });
  useEffect(() => {
    latest.current = { traffic, viewKey, filters, replaying };
  }, [traffic, viewKey, filters, replaying]);
  const last = turns.at(-1);
  const shown = lastWith(turns, "result");
  /** Jet's last answer is about an aircraft found after the open one: "how fast is it" means that one. */
  const justFound = !!last?.result && last.result.icao24 !== flight?.icao24 && last.open === flight?.icao24;
  const inView = useMemo(() => filterAircraft(traffic, filters), [traffic, filters]);
  /** Aircraft found outside the view: their cards stay live and can be opened. */
  const [elsewhere, setElsewhere] = useState<Flight[]>(() => client.getQueryData<Flight[]>(["jet-results"]) ?? []);
  // The last card stays live although its aircraft is not on the map.
  const away = shown?.result && !traffic.some((item) => item.icao24 === shown.result!.icao24) ? elsewhere.find((item) => item.icao24 === shown.result!.icao24) : undefined;
  const { data: awayNow } = useQuery({
    queryKey: ["jet-away", away?.icao24], enabled: !!away, queryFn: async ({ signal }) => (await readAgain(away!, signal)) ?? null,
    initialData: away, initialDataUpdatedAt: (away?.time_position ?? 0) * 1000, staleTime: 25_000, refetchInterval: 30_000, retry: false,
  });
  const known = useMemo(() => {
    const found = new Map(elsewhere.map((item) => newest(item, awayNow?.icao24 === item.icao24 ? awayNow : undefined)).filter((item) => heardLately(item)).map((item) => [item.icao24, item]));
    // The map can hold an older position of an aircraft Jet has just read again.
    const here = traffic.map((item) => {
      const newer = found.get(item.icao24);
      found.delete(item.icao24);
      return newest(item, newer);
    });
    return [...here, ...found.values()];
  }, [traffic, elsewhere, awayNow]);
  const remember = (...found: Flight[]) => {
    const ids = new Set(found.map((item) => item.icao24));
    const next = [...found, ...elsewhere.filter((item) => !ids.has(item.icao24))].slice(0, 20);
    client.setQueryData(["jet-results"], next);
    setElsewhere(next);
  };
  /** The question on its way, and what Jet is reading to answer it. */
  const [asked, setAsked] = useState("");
  const [draft, setDraft] = useState("");
  const [reading, setReading] = useState<string | null>(null);
  /** The airport the last answer was about, when it is not the open one. */
  const [about, setAbout] = useState<Airport | null>(null);
  /** Another airport was opened since the last answer: it replaces the one the chat was about. */
  const switched = !!airport && !!last && last.selected !== airport.icao;
  const selected = airport?.icao;
  useEffect(() => {
    if (selected) setAbout(null);
  }, [selected]);
  const [undo, setUndo] = useState<(() => void) | null>(null);
  const pending = useRef<AbortController | null>(null);
  useEffect(() => () => pending.current?.abort(), []);
  const [failed, setFailed] = useState(false);
  const [acting, setActing] = useState<Scene | null>(null);
  const [settled, setSettled] = useState<Scene>("hello");
  const [idle, setIdle] = useState(false);
  const scene = pickScene({ acting, typing: !!query.trim(), asleep: failed || paused(), idle, settled });
  // Left alone for a while, Jet takes a break.
  useEffect(() => {
    setIdle(false);
    if (acting || query) return;
    const timer = setTimeout(() => setIdle(true), 15_000);
    return () => clearTimeout(timer);
  }, [acting, query, turns]);
  const now = useNow(10_000) / 1000;
  const card = flight ? flightCard(flight, airports, now) : null;
  const left = formatDuration(card?.etaSeconds);
  const status = flight
    ? [
        flight.callsign || flight.registration || flight.icao24.toUpperCase(),
        card!.from && card!.to ? `${card!.from} → ${card!.to}` : null,
        card!.late ? t("lateShort") : card!.phase && !(card!.from && card!.to) ? t(`phase.${card!.phase}`) : null,
      ]
        .filter(Boolean)
        .join(", ")
    : airport
      ? airport.name || airport.iata || airport.icao
      : !available ? t("noTraffic") : t(inView.length === 1 ? "inViewOne" : "inView", { n: inView.length });

  // The card of the last result fetches this route; reading it here costs no extra request.
  const shownRoute = useQuery({ ...routeQuery(last?.result?.callsign), enabled: false }).data;
  const choices = suggestions();
  function suggestions(): Starter[] {
    const list: Starter[] = [];
    if (last?.hidden && activeFilterCount(filters)) list.push({ icon: "filter", label: t("clear"), ask: t("clear") });
    if (last?.again) list.push({ icon: "next", label: t("another"), ask: t("another") });
    if (about) list.push({ icon: "place", label: t("open", { code: about.iata || about.icao }), ask: t("open", { code: about.iata || about.icao }) });
    // Once that aircraft is open, the suggestions are about the flight itself.
    if (last?.result && last.criteria && last.result.icao24 !== flight?.icao24) {
      const { count = 1, criteria } = last;
      if (count > 1) {
        list.push({ icon: "next", label: t("another"), ask: t("another") });
        if (!criteria.duration && !criteria.sort && !criteria.to && !criteria.from && !criteria.moving)
          list.push({ icon: "filter", label: t("showAll", { n: count }), ask: t("showAllAsk", { n: count }), criteria: { ...criteria, mode: "filter" } });
      }
      const place = last.result.route?.toCity ?? shownRoute?.arrival_airport_city;
      if (place) list.push({ icon: "weather", label: t("weatherAt", { place }), ask: t("weatherAtAsk", { place }) });
    }
    if (flight) {
      if (left) list.push({ icon: "clock", label: t("landing"), ask: t("when") });
      list.push({ icon: "chart", label: t("story"), ask: t("storyAsk") }, { icon: "place", label: t("destination"), ask: t("where") });
      if (path && path.length > 1) list.push({ icon: "chart", label: t("chart"), ask: t("chartAsk") });
    } else if (airport) {
      list.push(
        { icon: "weather", label: t("rain"), ask: t("weatherHere") },
        { icon: "plane", label: t("departures"), ask: t("departuresAsk") },
        { icon: "place", label: t("arrivals"), ask: t("arrivalsAsk") },
      );
    } else if (inView.length) {
      // The first questions show what Jet does best; the next ones go on from an answer.
      if (!last) list.push({ icon: "next", label: t("surprise"), ask: t("surprise") }, { icon: "chart", label: t("summary"), ask: t("summaryAsk") });
      list.push(
        { icon: "plane", label: t("largest"), ask: t("largestAsk"), criteria: { sort: "largest", mode: "find" } },
        { icon: "height", label: t("highest"), ask: t("highestHere"), criteria: { sort: "highest", mode: "find" } },
        { icon: "speed", label: t("fastest"), ask: t("fastestAsk"), criteria: { sort: "fastest", mode: "find" } },
      );
    }
    if (!list.some((item) => item.icon === "weather")) list.push({ icon: "weather", label: t("weather"), ask: t("weatherAsk") });
    return list.filter(({ ask, criteria }) => ask !== last?.question && !(criteria?.sort && criteria.sort === last?.criteria?.sort)).slice(0, 3);
  }

  function switchChat(id: string) {
    history.select(id);
    browse(false);
    setAbout(null);
    setUndo(null);
    setQuery("");
  }
  /** One card opens at a time; a newer click, a new question or leaving the panel drops the one before. */
  function opening() {
    cardRequest.current?.abort();
    cardRequest.current = new AbortController();
    return cardRequest.current.signal;
  }
  async function view(turn: Turn, target = turn.result!, question = jetText(turn.fr)("view"), signal = opening()) {
    const words = jetText(turn.fr);
    const match = known.find((item) => item.icao24 === target.icao24 &&
      (item.callsign || item.registration || item.icao24.toUpperCase()) === target.callsign && recentPosition(item))
      ?? (replaying ? undefined : await readAgain({ icao24: target.icao24, callsign: target.callsign, aircraft_type: target.details }, signal))
      // Over an ocean the live feed hears nobody: open it where the world reading saw it.
      ?? known.find((item) => item.icao24 === target.icao24 && item.callsign === target.callsign && item.on_ground === false);
    if (signal.aborted) return;
    if (match && !replaying) openFlight(match);
    else record({ question, answer: words(replaying ? "replaying" : available ? "noLonger" : "unavailable"), date: Date.now(), fr: turn.fr, notice: true });
  }
  /** The flight a question points at without naming it: the open one, else the one Jet just showed. */
  async function pointedAt(question: string, signal: AbortSignal, resolveNamed: boolean): Promise<Flight | null> {
    const named = resolveNamed ? await namedFlight(question, traffic, signal) : null;
    if (named) {
      const lookup = routeQuery(named.callsign);
      const [route, info] = await Promise.all([
        lookup.enabled ? client.fetchQuery(lookup).catch(() => undefined) : undefined,
        client.fetchQuery({
          queryKey: ["flight-info", named.icao24, named.callsign],
          queryFn: ({ signal }) => api.flightInfo(named.icao24, named.callsign, signal),
          staleTime: 5 * 60_000, gcTime: 10 * 60_000, retry: false,
        }).catch(() => undefined),
      ]);
      signal.throwIfAborted();
      return mergeFlightDetails({ selectedFlight: named, liveSelected: null, route, flightInfo: info });
    }
    if (flightAsked(question)) return null;
    const q = normalize(question);
    if (flight && !(justFound && POINTS_BACK.test(q))) return flight;
    if (!shown || !(ONE_AIRCRAFT.test(q) || (shown === last && POINTS_BACK.test(q)))) return null;
    const live = known.find((item) => item.icao24 === shown.result!.icao24 && recentPosition(item));
    if (!live) return null;
    const { enabled, ...lookup } = routeQuery(live.callsign);
    const route = enabled ? await Promise.race([client.fetchQuery(lookup).catch(() => null), new Promise<null>((done) => setTimeout(done, 5000, null))]) : null;
    signal.throwIfAborted();
    return { ...route, ...withoutBlanks(live) };
  }

  /** What the model gets to see: the screen, plus the airport the question is about. */
  async function gather(question: string, subjectFlight: Flight | null, signal: AbortSignal, lookup?: { feed: string; place?: string }, unsure?: Doubt[]) {
    const needs = wanted(question);
    const addresses = comparisonPlaces(question);
    const flightSpecific = !!flightAsked(question) && !/\b(?:metar|taf|meteo|weather|airport|aeroport)\b/.test(normalize(question));
    if (flightSpecific && !lookup) { needs.conditions = false; needs.board = []; }
    // "Compare Nice et Lyon" names no report: the latest one of each is the comparison there is.
    const comparing = !lookup && addresses.length === 2 && (needs.conditions || !needs.board.length);
    if (lookup) {
      needs.conditions ||= lookup.feed === "conditions";
      needs.board = lookup.feed === "board" ? ["arrival", "departure"]
        : lookup.feed === "arrival" || lookup.feed === "departure" ? [lookup.feed] : needs.board;
    }
    const recalled = about ?? (last && Date.now() - last.date < 30 * 60_000 ? last.airport : undefined);
    let subject = flightSpecific && !lookup ? undefined : switched ? airport : recalled ?? airport;
    if (!comparing && (needs.conditions || needs.board.length)) {
      const places = lookup ? (lookup.place ? [lookup.place] : []) : placeAsked(question);
      if (places.length && subject && places[0].toUpperCase() === subject.icao) places.shift();
      if (places.length) { subject = undefined; setAbout(null); }
      for (const place of places) {
        signal.throwIfAborted();
        const hits = await api.searchAirports(place, signal).catch(() => []);
        const hit = pickAirport(hits);
        if (!hit) {
          unsure?.push({ place, airports: lookalikes(hits) });
          continue;
        }
        subject = hit;
        unsure?.splice(0);
        break;
      }
      // "Quel temps à l'arrivée ?" is about where the open flight is going.
      if (!places.length) {
        const atDestination = /\b(?:arrivee|destination|arrival|landing)\b/.test(normalize(question));
        const destination = airports?.get(subjectFlight?.arrival_airport ?? "");
        if (atDestination && destination) subject = destination;
        else subject ??= destination;
      }
    }
    signal.throwIfAborted();
    if (comparing) setReading(addresses.join(" / "));
    else if (subject && (needs.conditions || needs.board.length)) setReading(subject.iata || subject.icao);
    const comparisonPromise = comparing ? Promise.all(addresses.map(async place => {
      const hits = await api.searchAirports(place, signal).catch(() => []);
      const match = pickAirport(hits);
      if (!match) unsure?.push({ place, airports: lookalikes(hits) });
      if (!match || signal.aborted) return { requested: place, unavailable: true };
      const data = await client.fetchQuery({ ...airportConditionsQuery(match.icao), retry: false }).catch(() => null);
      const airport = buildContext({ question, airport: match, conditions: data, traffic: [], now: Date.now() / 1000 }).airport;
      return { requested: place, ...airport };
    })) : Promise.resolve(undefined);
    const [conditions, ...schedules] = await Promise.all([
      !comparing && subject && needs.conditions ? client.fetchQuery({ ...airportConditionsQuery(subject.icao), retry: false }).catch(() => null) : null,
      ...needs.board.map((direction) =>
        !comparing && subject ? client.fetchQuery(airportScheduleQuery(subject.icao, direction)).catch(() => null) : null,
      ),
    ]);
    // Without a timetable, what the receivers hear around the airport is the next best thing.
    signal.throwIfAborted();
    const missing = !schedules.every((schedule) => schedule?.available && schedule.flights.length);
    const board = !comparing && subject && missing ? await client.fetchQuery({ ...airportBoardQuery(subject.icao), retry: false }).catch(() => null) : null;
    const sides = await comparisonPromise;
    // "Compare Airbus et Boeing" names no airports: the model answers it without them.
    const comparison = sides?.every((side) => side.unavailable === true) && !needs.conditions ? undefined : sides;
    if (signal.aborted) return null;
    setReading(null);
    if (!comparing && subject && subject.icao !== airport?.icao) setAbout(subject);
    return { ...buildContext({
      question,
      requestedConditions: lookup?.feed === "conditions",
      flight: subjectFlight,
      card: subjectFlight ? flightCard(subjectFlight, airports, Date.now() / 1000) : null,
      path: flight?.icao24 === subjectFlight?.icao24 ? path : undefined,
      airport: comparing ? undefined : subject,
      airports,
      conditions,
      board,
      schedules: needs.board.length
        ? Object.fromEntries(needs.board.map((direction, index) => [direction, schedules[index]]))
        : undefined,
      traffic: filterAircraft(latest.current.traffic, filters),
      screen: {
        mode: replaying ? "replay" : "live",
        available,
        filters: activeFilterCount(filters),
        country: filters.country,
        weather: WEATHER_SECTIONS.filter(({ id }) => weatherOn(id)).map(({ id }) => id),
      },
      now: Date.now() / 1000,
    }), comparison, requestedFlight: flightAsked(question), flightUnavailable: !!flightAsked(question) && !subjectFlight || undefined };
  }

  async function send(input: string, given?: Criteria) {
    const typed = input.trim();
    // The rules read the question in their own words; the conversation keeps it as it was typed.
    const question = plainly(typed);
    if (!question || pending.current || busy || !history.ready) return;
    const fr = isFrench(question, last?.fr ?? uiFrench);
    const t = jetText(fr);
    browse(false);
    cardRequest.current?.abort();
    const controller = new AbortController();
    pending.current = controller;
    const { signal } = controller;
    setBusy(true);
    setFailed(false);
    setSettled("rest");
    setIdle(false);
    setUndo(null);
    setAsked(typed);
    setDraft("");
    setQuery("");
    const show = (next: Scene) => setActing(next);
    const append = (turn: Turn) => record({ ...turn, question: typed });
    let answerAirport: Airport | undefined;
    let answerTopic: string | undefined;
    let answerFlight: string | undefined;
    const respond = (answer: string, notice?: boolean) => append({ question, answer, notice, date: Date.now(), fr, airport: answerAirport, topic: answerTopic, flightCallsign: answerFlight });
    const unchanged = () => {
      if (signal.aborted) return false;
      const current = latest.current;
      if (current.viewKey === viewKey && current.filters === filters && current.replaying === replaying) return true;
      respond(t("moved"), true);
      return false;
    };
    const live = () => {
      if (available && !replaying) return true;
      respond(t(replaying ? "replaying" : "unavailable"), true);
      return false;
    };
    /**
     * Every aircraft in the world, as the map's widest view has them; `types` names those of these types.
     * Null: it could not be read, which is never the same as nothing found.
     */
    const readWorld = async (types?: string) => {
      const [snapshot, codes] = await Promise.all([
        client.fetchQuery({ queryKey: ["jet-world"], queryFn: ({ signal: fetchSignal }) => recentSnapshot(AbortSignal.any([fetchSignal,AbortSignal.timeout(6000)])), staleTime: 10_000, retry: false }).catch(() => null),
        types
          ? client.fetchQuery({ queryKey: ["jet-types", types], queryFn: ({ signal: fetchSignal }) => api.aircraftByType(types, AbortSignal.any([fetchSignal,AbortSignal.timeout(6000)])), staleTime: Infinity, retry: false }).catch(() => null)
          : ({} as Record<string, string>),
      ]);
      signal.throwIfAborted();
      // Without the types, a search by type over the world would wrongly find nothing.
      if (!snapshot || !codes) return null;
      const age = snapshot.time ? Date.now() / 1000 - snapshot.time : 0;
      if (age > SNAPSHOT_LIMIT) return null;
      return {
        snapshotTime: snapshot.time ?? Date.now() / 1000,
        flights: snapshot.states.map((state) => ({ ...liveAircraftToFlight(state), aircraft_type: codes[state.icao24] })),
        partial: (!!snapshot.degraded && age < 60) || snapshot.coverage_complete === false,
        /** Set when the reading is not of this minute: positions are then judged at its own time. */
        asOf: age > 30 ? snapshot.time! : undefined,
      };
    };
    /** Every airport, by ICAO code: what a route is made of. */
    const catalogue = async () => {
      const list = await client.fetchQuery({ queryKey: ["map-airports"], queryFn: ({ signal: fetchSignal }) => api.mapAirports(fetchSignal), staleTime: Infinity, retry: false }).catch(() => []);
      signal.throwIfAborted();
      return new Map(list.map((item) => [item.icao, item]));
    };
    /** The world with the usual route of its aircraft. Null: one of its parts could not be read. */
    const readRoutes = async (types?: string, needed = true) => {
      const [world, routes, places] = await Promise.all([
        readWorld(types),
        client.fetchQuery({ queryKey: ["jet-routes"], queryFn: ({ signal: fetchSignal }) => api.globalRoutes(AbortSignal.any([fetchSignal, AbortSignal.timeout(6000)])), staleTime: 60_000, retry: false }).catch(() => null),
        catalogue(),
      ]);
      signal.throwIfAborted();
      if (!world?.flights.length) return null;
      const usable = routes && Object.keys(routes.routes ?? {}).length && places.size && Date.now() / 1000 - routes.time <= SNAPSHOT_LIMIT ? routes : null;
      if (!usable && needed) return null;
      // Where aircraft are is known without where they are going.
      return { flights: world.flights, snapshotTime: world.snapshotTime, partial: world.partial, catalogue: places,
        routes: usable ?? { time: world.asOf ?? Date.now() / 1000, airborne: world.flights.length, routes: {}, lost_fields: [], lost: [] } };
    };
    const everywhere = async (types?: string) => (await readWorld(types))?.flights ?? null;
    /** `unsure`: with a place nobody knows, says false and leaves the question to the next rule. */
    const run = async (criteria: Criteria, unsure = false): Promise<void | false> => {
      // The world is read from the API: it needs no local feed, only that no replay is on screen.
      if (replaying) {
        respond(t("replaying"), true);
        return;
      }
      const answer = (found: Pick<Turn, "answer" | "notice" | "hidden" | "result" | "count" | "others">, scope?: "view") =>
        append({ ...found, scope, question, criteria, date: Date.now(), fr });
      /** A card for what was found; "ouvre" also opens it. */
      const finish = (found: ReturnType<typeof findOne>, among: readonly Flight[], scope?: "view") => {
        const flight = found.result && among.find((item) => item.icao24 === found.result!.icao24);
        setSettled(found.result ? "found" : "rest");
        answer(criteria.open ? { ...found, others: undefined } : found, scope);
        if (!flight) return;
        const others = new Set(found.others?.map((item) => item.icao24));
        remember(flight, ...among.filter((item) => others.has(item.icao24)));
        if (criteria.open && unchanged()) openFlight(flight);
      };
      // No airport board covers a continent: the timetable of each flight says where it lands.
      const region = !!(regionOf(criteria.to) || regionOf(criteria.from));
      const to = regionOf(criteria.to) ? undefined : criteria.to;
      const from = regionOf(criteria.from) ? undefined : criteria.from;
      const place = to ?? from;
      const seen = isAgain(question) ? turns : undefined;
      const timed = async (items: readonly Flight[], scope = "", down = false) => {
        setActing("search");
        const excluded = new Set(seen?.map(turn => turn.result?.icao24));
        const result = await timedSearch({
          criteria, fr, signal, progress: setReading,
          traffic: items.filter(f => !excluded.has(f.icao24)),
          refresh: async f => {
            const response = await api.callsignLookup(f.callsign, AbortSignal.any([signal, AbortSignal.timeout(3000)])).catch(() => null);
            return response?.aircraft ? liveAircraftToFlight(response.aircraft) : undefined;
          },
          read: f => client.fetchQuery({
            queryKey: ["flight-info", f.icao24, f.callsign],
            queryFn: () => api.flightInfo(f.icao24, f.callsign, AbortSignal.any([signal, AbortSignal.timeout(6000)])),
            staleTime: 30_000, retry: false,
          }).catch(() => undefined),
        });
        if (region && !criteria.duration && !result.found.result) {
          result.found.answer = fr
            ? "Aucun vol correspondant confirmé dans les vols consultés. La couverture est partielle."
            : "No matching flight could be confirmed among the flights checked. Coverage is partial.";
        }
        result.found.answer = scope + result.found.answer + (down && !result.found.result ? " " + t("worldDown") : "");
        if (!signal.aborted) finish(result.found, result.flights);
      };
      const worldwide = isWorldwide(criteria) && !criteria.near;
      if (worldwide && criteria.military) return respond(t("militaryWorld"), true);
      if (worldwide && criteria.privateJet && (criteria.to || criteria.from)) return respond(t("privateRoute"), true);
      const sized = criteria.sort === "largest" ? HEAVIEST : criteria.sort === "smallest" ? LIGHTEST : undefined;
      if (worldwide) {
        setActing("search");
        setReading([from, to, criteria.over].filter(Boolean).map((name) => name!.replace(/^[a-z]/, (letter) => letter.toUpperCase())).join(" → ") || null);
        const read = await readRoutes(criteria.privateJet ? PRIVATE_JETS : criteria.type?.replace(/ /g, "") ?? sized, needsRoutes(criteria));
        if (read && !criteria.duration) {
          const shown = seen && new Set(seen.map((turn) => turn.result?.icao24 ?? ""));
          const result = await askWorld(criteria, { ...read, seen: shown }, fr, signal);
          if (signal.aborted) return;
          if ("doubt" in result) {
            // Over a town: what the live feeds hear around it.
            if (criteria.over === result.doubt.place) return run({ ...criteria, over: undefined, near: criteria.over }, unsure);
            if (unsure && !result.doubt.airports.length) return false;
            if (!offerPlaces(result.doubt)) answer({ answer: t("noAirport"), notice: true });
            return;
          }
          finish(result.found, result.flights);
          return;
        }
        if (read) {
          const result = await matching({ ...criteria, over: undefined }, read, signal, fr);
          if (result.matches?.length) return timed(result.matches.map(({ flight }) => flight));
        }
        // Without the routes, only a town can still be answered, from the traffic heard around its airports.
        const beyondABoard = region || criteria.over || criteria.cargo || criteria.privateJet || criteria.either || criteria.top || criteria.sort;
        if (!criteria.duration && (beyondABoard || (!place && !criteria.world))) return respond(t("worldDown"), true);
      }
      if (criteria.near) {
        setActing("search");
        const area = await searchArea(criteria, latest.current.traffic, everywhere, signal);
        if (!area?.centre) {
          if (unsure) return false;
          answer({notice:true,answer:fr ? "Précise un aéroport pour délimiter la zone de recherche." : "Please name an airport to centre the search area."});
          return;
        }
        const {flights:nearby,centre:code,down} = area;
        const scope = (fr ? "Dans un rayon de 50 km autour de " : "Within 50 km of ") + code + ". ";
        if (criteria.duration) return timed(nearby,scope,down);
        const found = findOne(criteria,{fr,traffic:nearby,filters:NO_FILTERS,world:true,seen});
        found.answer = scope + (found.result ? (seen ? t("nextOne") : t(found.count === 1 ? "foundOneWorld" : "foundWorld", { n: found.count ?? 1 }) + " " + (fr ? "Voici " : "Here is ") + found.result.callsign + ".") : (fr ? "Aucune correspondance vérifiée." : "No verified match.") + (down ? " " + t("worldDown") : ""));
        finish(found,nearby);
        return;
      }
      if (place) {
        setActing("search");
        setReading(place.replace(/^[a-z]/, (letter) => letter.toUpperCase()));
        const all = await readWorld();
        const board = await boardOf(place, to ? "arrivals" : "departures", signal, all?.flights);
        if (signal.aborted) return;
        if (!board.known && offerPlaces({ place, airports: (await findPlace(place, signal)).doubtful ?? [] })) return;
        if (!board.aircraft) {
          const title = (name: string) => name.replace(/^[a-z]/, letter => letter.toUpperCase());
          const route = from && to ? title(from) + " → " + title(to)
            : (from ? (fr ? "au départ de " : "from ") : (fr ? "à destination de " : "to ")) + board.label;
          const missing = board.known
            ? (fr ? `Je ne peux pas vérifier les vols ${route}. Les données de trafic sont indisponibles.`
              : `I cannot verify flights ${route}. Airport traffic data is unavailable.`)
            : t("noAirport");
          const limitation = criteria.duration ? (fr ? " Je ne peux pas vérifier la durée des vols." : " I cannot verify flight durations.") : "";
          answer({ answer: missing + limitation, notice: true });
          return;
        }
        // Both ends named: keep only the flights seen to join them.
        const other = to ? from : undefined;
        let aircraft = board.aircraft;
        let origin = other;
        if (other) {
          const start = await findPlace(other, signal);
          if (!start.airports.length) {
            if (!offerPlaces({ place: other, airports: start.doubtful ?? [] })) answer({ answer: t("noAirport"), notice: true });
            return;
          }
          const ends = start.airports.flatMap((hit) => [hit.icao, hit.iata]);
          aircraft = new Map([...aircraft].filter(([, leg]) => leg && ends.includes(leg.from)));
          if (start.airports[0].match === "close") origin = start.label;
        }
        const { viewKey } = latest.current;
        if (criteria.duration || region) return timed(board.flights.filter(f => aircraft.has(f.icao24)), "", !all);
        const found = findOne(criteria, { fr, traffic: board.flights, filters: NO_FILTERS, route: { label: board.label, aircraft }, view: centre(viewKey), world: true, partial: !all || all.partial, asOf: all?.asOf, seen });
        if (board.codes.length && countryCode(place)) {
          const coverage = board.codes.filter((code) => code.length === 4).join(", ");
          found.answer += (fr ? " Aéroports consultés : " : " Airports checked: ") + coverage + ".";
        }
        if (other) found.answer = origin!.toUpperCase() + " → " + (board.label || place).toUpperCase() + ". " + found.answer;
        // Part of the traffic was read: not finding one there proves nothing.
        if (!found.result && !seen) Object.assign(found, { answer: t("worldDown"), notice: true });
        const confirmed = await confirmFound(found, board.flights, all?.asOf, fr, signal, (flights) => search(criteria, flights, NO_FILTERS, centre(viewKey), aircraft).visible, latest.current.traffic);
        finish(confirmed.found, confirmed.flights);
        return;
      }
      const { traffic, filters, viewKey } = latest.current;
      const localOnly = !criteria.world && (isAgain(question) && lastWith(turns, "criteria")?.scope === "view" || /\b(?:ici|autour de moi|dans (?:cette|la) (?:vue|zone)|visibles?|near me|here|in (?:this|the) view|on screen)\b/.test(normalize(question)));
      if (criteria.duration || region) {
        if (localOnly) return timed(traffic);
        const area = await searchArea(criteria,traffic,everywhere,signal);
        return timed(area?.flights ?? [], "", area?.down);
      }
      const world = { fr, traffic, filters, view: centre(viewKey), seen };
      // Only aircraft heard around the view say whether they are military.
      if (criteria.military && criteria.world && criteria.mode === "find") {
        const found = findOne(criteria, { ...world, world: false });
        found.answer = jetText(fr)("militaryHere") + " " + found.answer;
        finish(found, traffic);
        return;
      }
      // The world feed carries no military flag, and a search by size or maker needs the list of types.
      const size = sized;
      const reachable = !criteria.military;
      /** The same search over every aircraft in the air. Null: the world could not be read. */
      const beyond = async () => {
        setActing("search");
        const read = await readWorld(criteria.type?.replace(/ /g, "") ?? size);
        // A sky without a single aircraft is a feed that failed.
        if (!read?.flights.length) return null;
        const { flights: all, partial, asOf } = read;
        const found = findOne(criteria, { ...world, traffic: all, filters: NO_FILTERS, world: true, partial, asOf });
        if (found.result && (criteria.type || size)) found.answer += " " + jetText(fr)("typedOnly");
        const confirmed = await confirmFound(found, all, asOf, fr, signal, (flights) => search(criteria, flights, NO_FILTERS, world.view).visible, traffic);
        return { found: confirmed.found, all: confirmed.flights };
      };
      if (criteria.mode === "find") {
        const here = criteria.world || !available ? null : findOne(criteria, world);
        const beyondView = reachable && !localOnly;
        const further = beyondView ? await beyond() : null;
        if (signal.aborted) return;
        if (!further && !here) respond(t(beyondView ? "worldDown" : "unavailable"), true);
        else if (!further?.found.result && here?.result && !criteria.world) finish(here, traffic, "view");
        else {
          const found = further?.found ?? here ?? findOne(criteria, world);
          if (beyondView && !further && !found.result) found.answer += " " + t("worldDown");
          finish(found, further?.all ?? traffic, localOnly ? "view" : undefined);
        }
        return;
      }
      let missed = false;
      // "Montre les A380" with none in view: show one from elsewhere and leave the map as it is.
      if (criteria.type && reachable && !localOnly && !filterAircraft(traffic, { ...NO_FILTERS, ...toFilters(criteria) }).length) {
        const further = await beyond();
        if (signal.aborted) return;
        if (further?.found.result) {
          finish(further.found, further.all);
          return;
        }
        missed = !further;
      }
      const { filters: next, ...said } = filterMap(criteria, world);
      if (missed) said.answer += " " + t("worldDown");
      if (next) {
        setUndo(() => () => setFilters(filters));
        setFilters(next);
      }
      setSettled("filter");
      answer(said);
    };
    /** A question for the site's data: the page reads it and writes the answer itself. */
    const consult = async (lookup: Lookup) => {
      setActing("search");
      let found: Found | null;
      try {
        if (lookup.kind === "trip") found = await trip(lookup, fr, signal);
        else if (lookup.kind === "aircraft") found = await airframe(lookup.ident, fr, await everywhere(), signal);
        else if (lookup.kind === "hazards") found = await hazards(lookup.volcanoes, fr, signal, question);
        else if (lookup.kind === "history") found = await flownBy(lookup.ident, fr, signal);
        else if (lookup.kind === "day") found = await dayAt(lookup, fr, signal);
        else found = await emergencies(fr, signal, lookup.code);
      } catch {
        if (!signal.aborted) respond(lookupFailure(lookup, fr), true);
        return true;
      }
      if (signal.aborted) return true;
      if (!found) return false;
      const flight = found.flight;
      if (flight) remember(flight, ...(found.flights ?? []));
      setSettled(flight ? "found" : "rest");
      append({
        question, answer: found.answer, notice: found.notice, date: Date.now(), fr,
        result: flight && { icao24: flight.icao24, callsign: flight.callsign || flight.registration || flight.icao24.toUpperCase(), label: flight.airline_name ?? "", details: flight.aircraft_type ?? "" },
        others: found.flights?.slice(1, 4).map(cardOf),
      });
      if (flight && recentPosition(flight) && !replaying && /\b(?:ouvre|ouvrir|open|suis|follow)\b/.test(normalize(question)) && unchanged()) openFlight(flight);
      return true;
    };
    /** Tells what was found in the positions, with a card for each aircraft it names. */
    const tell = ({ answer, notice, flights = [] }: SkyAnswer, more: Partial<Turn> = {}) => {
      if (signal.aborted) return;
      if (flights.length) remember(...flights);
      setSettled(flights.length ? "found" : "rest");
      const [result, ...others] = flights.map(cardOf);
      append({ question, answer, notice, date: Date.now(), fr, result, ...(others.length ? { others } : {}), ...more });
    };
    /** An open question about the sky. False: the positions cannot answer it, so the question goes on as usual. */
    const present = (found: SkyAnswer) => {
      tell(found);
      if (found.flights && !signal.aborted && unchanged() && /^(?:ouvre|open)\b/.test(normalize(question))) openFlight(found.flights[0]);
    };
    const watch = async (ask: SkyAsk): Promise<boolean> => {
      if (ask.kind === "story" || ask.kind === "gate" || ask.kind === "fact") {
        const named = flightAsked(question);
        // Speed, height and place need nothing more than a fresh position.
        const quick = ask.kind === "fact" && ["speed", "altitude", "position"].includes(ask.fact);
        const heard = named && quick ? await namedFlight(question, known, signal) : null;
        const subject = heard && recentPosition(heard) ? heard : named && !heard && quick ? null : named ? await pointedAt("flight " + named, signal, true) : justFound ? await pointedAt("its", signal, false) : flight;
        if (signal.aborted) return true;
        answerFlight = subject?.callsign ?? named;
        if (!subject) {
          // Not heard live: the world reading may have it, or remember where it was lost.
          const read = named && !replaying ? await readRoutes() : null;
          const names = named ? callsignsOf(named) : [];
          const seenAt = read?.flights.find((item) => item.on_ground === false && names.includes(item.callsign.trim().toUpperCase()));
          const lost = read?.routes.lost.find(([, callsign]) => names.includes(callsign));
          if (seenAt) {
            const at = Math.floor((Date.now() / 1000 - read!.routes.time) / 60);
            const where = aboutFlight({ kind: "fact", fact: "position" }, { flight: { ...seenAt, time_position: Date.now() / 1000 }, fr, traffic: inView, airports: airports ?? read!.catalogue });
            tell({ answer: `${where} ${t("readingAge", { n: at })}`, flights: [seenAt] }, { flightCallsign: answerFlight });
          } else if (lost) respond(`${sayLost([lost], read!.catalogue, fr)}. ${t("lostAlone")}`);
          else if (named) respond(t("noFlight", { code: named }), true);
          else respond(t("pickOne"), true);
          return true;
        }
        const seconds = Date.now() / 1000;
        const text = aboutFlight(ask, {
          flight: subject, fr, traffic: inView, airports, etaSeconds: flightCard(subject, airports, seconds).etaSeconds,
          path: flight?.icao24 === subject.icao24 ? path : ask.kind === "story" ? (await api.track(subject.icao24, 0, signal, subject.callsign).catch(() => null))?.track.path : undefined,
        });
        if (!text) return false;
        if (subject.icao24 === flight?.icao24) respond(text);
        else tell({ answer: text, flights: [subject] }, { flightCallsign: answerFlight });
        return true;
      }
      if (replaying) {
        respond(t("replaying"), true);
        return true;
      }
      setActing("search");
      if (ask.kind === "airlines" && ask.world) {
        await run({ top: "airlines", mode: "find" });
        return true;
      }
      if (ask.kind === "airlines" || (ask.kind === "summary" && !ask.world)) {
        if (!live()) return true;
        tell(ask.kind === "airlines" ? skyAirlines(inView, fr) : skySummary(inView, fr));
        return true;
      }
      if (ask.kind === "summary") {
        const world = await readWorld();
        tell(worldCount(world?.flights ?? null, !!world?.partial, fr, world?.asOf));
        return true;
      }
      if (ask.kind === "surprise") {
        const world = await readWorld(REMARKABLE_TYPES);
        const seen = new Set(turns.map((turn) => turn.result?.icao24 ?? ""));
        const types = new Set(turns.filter((turn) => turn.again).map((turn) => turn.result?.details ?? ""));
        let found = skySurprise(world?.flights ?? traffic, seen, fr, world?.asOf, types);
        // The reading can be a few minutes old: read five candidates again, of several kinds, and show the first still flying.
        if (world?.asOf && found.flights) {
          const passed = new Set(seen), kinds = new Set(types), picked: Flight[] = [];
          for (let next = found; next.flights && picked.length < 5; next = skySurprise(world.flights, passed, fr, world.asOf, kinds)) {
            const [candidate] = next.flights;
            passed.add(candidate.icao24);
            picked.push(candidate);
            if (picked.filter((item) => item.aircraft_type === candidate.aircraft_type).length > 1) kinds.add(candidate.aircraft_type ?? "");
          }
          const live = (await Promise.all(picked.map((candidate) => readAgain(candidate, signal)))).map((item) => item && newest(item, traffic.find((other) => other.icao24 === item.icao24)));
          if (signal.aborted) return true;
          found = live.filter((item) => !!item).map((item) => skySurprise([item], new Set(), fr)).find((item) => item.flights) ?? { answer: t("noneConfirmed"), notice: true };
        }
        if (!world && found.flights) found = { ...found, answer: `${found.answer} ${t("fromMap")}` };
        tell(found, { again: "surprise" });
        return true;
      }
      if (ask.place) {
        const place = await findPlace(ask.place, signal);
        const [hit] = place.airports;
        if (hit?.latitude == null || hit.longitude == null) return false;
        const at: [number, number] = [hit.latitude, hit.longitude];
        const near = await around(at, signal);
        if (!near) respond(t("noPositions"), true);
        else present(skyNearest(near, at, place.label.replace(/^[a-z]/, (letter) => letter.toUpperCase()), fr));
        return true;
      }
      const position = await whereAmI(signal);
      if (signal.aborted) return true;
      if (!position) respond(t("noPosition"), true);
      else {
        // Without the feeds, the map helps only if it shows the same place.
        const live = await around(position, signal);
        const near = live ?? traffic.filter((item) => item.latitude != null && item.longitude != null && distanceKm(position, [item.latitude, item.longitude]) < 150);
        if (near.length) {
          const found = skyNearest(near, position, undefined, fr);
          present(live ? found : { ...found, answer: `${found.answer} ${t("fromMap")}` });
        }
        else respond(t("noPositions"), true);
      }
      return true;
    };
    let doubt: Doubt | undefined;
    const find = async (place: string) => {
      const { airports, doubtful = [] } = await findPlace(place, signal);
      doubt = airports.length ? undefined : { place, airports: doubtful };
      return airports[0];
    };
    /** Changes what the map looks like, with an Undo. */
    const adjust = (changes: Changes) => {
      const undo = applySettings(changes, settings ?? {});
      setUndo(() => undo);
      setSettled("filter");
      const said = (Object.entries(changes) as [keyof Changes, boolean][])
        .map(([name, on]) => jetText(fr)(`set.${name}.${on ? "on" : "off"}`));
      respond(jetText(fr)("done", { changes: said.join(", ") }));
    };

    const open = async (target: Airport) => {
      await show("airport");
      if (!unchanged()) return;
      openAirport(target);
    };
    /** What to say if the model can do no better with a command that led nowhere. */
    let deadEnd: string | undefined;
    /** Jet hesitates: the visitor presses the answer instead of typing the question again. */
    const offer = (answer: string, choices: Choice[], more: Partial<Turn> = {}) =>
      append({ question, answer, choices, notice: true, date: Date.now(), fr, ...more });
    const code = (hit: Airport) => hit.iata || hit.icao;
    /** Airports the visitor may have meant by `place`. False: there are none to propose. */
    const offerPlaces = ({ place, airports }: Doubt) => {
      if (!airports.length) return false;
      offer(t(airports.length > 1 ? "whichAirport" : "didYouMean"), airports.map((hit) => airportChoice(hit, fr, withPlace(typed, bare(place) || place, code(hit)))), { ambiguousPlace: place });
      return true;
    };
    /** A guess on bare words, kept in case the model can do no better. */
    let hunch: Doubt | undefined;
    /** Carries out a command. False: it was only a guess, so the question goes to the model. */
    async function act(result: Result): Promise<boolean> {
      if (result.menu) {
        if (result.menu === "Weather" || result.menu === "Filters") await show(result.menu === "Weather" ? "weather" : "filter");
        if (unchanged()) menu(result.menu);
        return true;
      }
      if (result.weather) {
        const { layers, on } = result.weather;
        const all = WEATHER_SECTIONS.map(({ id }) => id);
        const changed = (layers.length ? layers : all).filter((id) => weatherOn(id) !== on);
        changed.forEach((id) => setWeatherEnabled(id, on));
        if (changed.length) setUndo(() => () => changed.forEach((id) => setWeatherEnabled(id, !on)));
        setSettled("weather");
        const names = layers.map((id) => title(`weather.${id}.title`)).join(", ");
        respond(names ? t(on ? "weatherOn" : "weatherOff", { layers: names }) : t("weatherCleared"));
        return true;
      }
      let target = result.flight;
      if (!target && result.callsign) {
        setActing("search");
        const code = result.callsign.toUpperCase();
        for (const callsign of [...new Set([...callsignsForFlightNumber(result.callsign), code])].slice(0, 2)) {
          const found = await api.callsignLookup(callsign.toUpperCase(), signal);
          target = found.aircraft ?? undefined;
          if (signal.aborted) return true;
          if (target) break;
        }
        if (!target) {
          respond(t("noFlight", { code }), true);
          return true;
        }
      }
      if (target) {
        await show("search");
        if (signal.aborted) return true;

        if (!unchanged()) return true;
        const current = result.flight
          ? latest.current.traffic.find((f) => f.icao24 === target.icao24 && f.callsign === target.callsign)
          : target;
        if (!current || !recentPosition(current)) respond(t("noLonger"), true);
        else openFlight(current);
        return true;
      }
      if (result.text) {
        setSettled(topicScene(question));
        respond(result.text);
        return true;
      }
      if (result.place) setActing(result.soft ? "think" : "airport");
      // A guess must not cost the visitor an answer when the search is down.
      let focus = result.place
        ? await find(result.place).catch((error) => {
            if (result.soft) return undefined;
            throw error;
          })
        : undefined;
      // A guess of several words must name that airport: a last word that happens to be a code is not enough.
      if (result.soft && focus && result.place!.includes(" ")) {
        const own = normalize(`${focus.name} ${focus.city ?? ""}`);
        if (!result.place!.split(" ").some((word) => word.length > 2 && own.includes(word))) focus = undefined;
      }
      // Bare words that only resemble a place may be about anything else.
      if (result.soft && focus?.match === "close") {
        hunch = { place: result.place!, airports: [focus] };
        focus = undefined;
      } else if (result.soft && doubt) hunch = doubt;
      if (!unchanged()) return true;
      if (result.place && !focus && !result.soft) {
        if (doubt && offerPlaces(doubt)) return true;
        deadEnd = t("noAirport");
        return false;
      }
      const window = result.minFt != null || result.maxFt != null;
      if (result.query || result.type || result.military || result.reset || result.ground !== undefined || window) {
        const chosen = !!(result.query || result.type || result.military);
        const next: MapFilters = result.reset
          ? NO_FILTERS
          : {
              // An altitude or ground request narrows what is shown; a new search replaces it.
              ...(chosen
                ? { ...NO_FILTERS, query: result.query ?? "", aircraftType: result.type, militaryOnly: !!result.military }
                : filters),
              ...(result.ground !== undefined ? { hideGround: result.ground } : {}),
              ...(window ? { minAltitudeFt: result.minFt ?? null, maxAltitudeFt: result.maxFt ?? null } : {}),
            };
        const found = filterAircraft(latest.current.traffic, next).length;
        // An empty map helps nobody: keep it as it was, unless Jet is about to fly somewhere else.
        if (!found && !focus && !result.reset) {
          const place = result.query && !result.type ? await find(result.query) : undefined;
          if (signal.aborted) return true;
          if (place) {
            await open(place);
            return true;
          }
          if (result.query && !result.type && doubt && offerPlaces(doubt)) return true;
          deadEnd = t("none");
          return false;
        }
        const before = filters;
        setUndo(() => () => setFilters(before));
        setFilters(next);
        setSettled("filter");
        respond(t(result.reset ? "cleared" : "count", { n: found }));
      }
      if (focus) {
        if (!signal.aborted) openAirport(focus);
        return true;
      }
      return !result.soft;
    }
    try {
      const arrival = utcArrival(question, fr);
      if (arrival) {
        respond(arrival);
        return;
      }
      // Who is where in the world, read word for word: no other rule should answer it from the screen.
      const read = given ? undefined : readWorldAsk(question, traffic);
      // "Et en Espagne ?" after the weather goes on about the weather.
      const goesOn = /^(?:et|and|what about|how about)\b/.test(normalize(question)) && !/\b(?:vols?|avions?|flights?|planes?|aircraft)\b/.test(normalize(question)) && !!last && !last.criteria;
      const world = goesOn ? undefined : read;
      if (world && !world.guess) {
        if (await run(world.criteria, online) !== false) return;
        deadEnd = t("noAirport");
      }
      const fact = explanation(question, fr);
      if (fact) {
        append({ ...fact, question, date: Date.now(), fr });
        return;
      }
      const q = normalize(question).replace(/[?.!]+$/, "");
      if (/\b(?:replay|relecture)\b/.test(q) && /\b(?:live|direct)\b/.test(q) && /^(?:is|est-ce|suis-je|am i)\b/.test(q)) {
        const mode = replaying ? (fr ? "La carte est en mode replay." : "The map is in replay mode.")
          : available ? (fr ? "La carte affiche le trafic en direct." : "The map is displaying live traffic.")
          : t("unavailable");
        const selected = !flight && /\b(?:vol|flight)\b/.test(q) ? " " + t("pickOne") : "";
        respond(mode + selected);
        return;
      }
      const sky = given ? undefined : isAgain(question) && last?.again ? { kind: last.again } : readSky(question, flightAsked(question));
      if (sky && await watch(sky)) return;
      if (signal.aborted) return;
      // "Another one" goes back to the last search, past the questions asked about its result.
      const earlier = isAgain(question) ? lastWith(turns, "criteria") : last;
      const prior = earlier && Date.now() - earlier.date < 30 * 60_000 ? earlier.criteria : undefined;
      const everyone = world?.guess ? await settle(world, await catalogue(), signal) : undefined;
      if (everyone) {
        if (await run(everyone, online) !== false) return;
        deadEnd = t("noAirport");
      }
      const parsed = given ?? parse(question, traffic, prior);
      if (parsed?.near || parsed?.duration || (parsed?.from && parsed.to)) {
        if (await run(parsed, online) !== false) return;
        deadEnd = t("noAirport");
      }
      if (readDuration(q) && /\b(?:vols?|avion|flight|plane|aircraft|aloft|courrier)\b/.test(q)) {
        respond(fr ? "Je ne peux pas vérifier tous ces critères de durée. Peux-tu préciser la durée totale, écoulée ou restante ?" : "I cannot verify all those time constraints. Do you mean total, elapsed or remaining time?", true);
        return;
      }
      const clauses = q.split(/ (?:mais|but|et|and) /);
      if (clauses.length > 1) {
        const commands = clauses.map((part) => weatherCommand(part)?.weather);
        if (commands.every((command) => command && command.layers.length)) {
          const changes = commands.flatMap((command) => command!.layers.map((id) => ({ id, on: command!.on, before: weatherOn(id) })));
          if (new Set(changes.map(({ id }) => id)).size !== changes.length) {
            respond(t("cannot"), true);
            return;
          }
          changes.forEach(({ id, on }) => setWeatherEnabled(id, on));
          setUndo(() => () => changes.forEach(({ id, before }) => setWeatherEnabled(id, before)));
          setSettled("weather");
          respond(changes.map(({ id, on }) => t(on ? "weatherOn" : "weatherOff", { layers: title(`weather.${id}.title`) })).join(" "));
          return;
        }
      }
      const onlyTheCode = /^(?:et |and )?(?:son |its |le |the )?(?:code (?:iata|oaci|icao)|(?:iata|icao) code)$/.test(q.trim());
      const remembered = switched ? airport : last && Date.now() - last.date < 30 * 60_000 ? last.airport : undefined;
      const unresolved = !switched && last && Date.now() - last.date < 30 * 60_000 ? last.ambiguousPlace : undefined;
      const identityFollowUp = onlyTheCode ? remembered?.icao ?? unresolved : undefined;
      // A code with no airport named or just shown: ask, rather than let a model pick one.
      if (onlyTheCode && !identityFollowUp) {
        respond(t("whichAirport"), true);
        return;
      }
      const place = !given && (identityFollowUp ?? airportIdentity(question));
      let identified: { hit: Airport; also?: string } | undefined;
      if (place) {
        const resolved = await findPlace(place, signal, true);
        if (signal.aborted) return;
        const hit = resolved.airports[0];
        if (hit) identified = { hit, also: resolved.others?.map((item) => `${item.iata || item.icao} (${item.country})`).join(", ") };
        if (resolved.airports.length > 1) {
          offerPlaces({ place, airports: resolved.airports.slice(0, 5) });
          return;
        }
        if (!hit && offerPlaces({ place, airports: resolved.doubtful ?? [] })) return;
        // No such name: the model may know what the visitor calls it.
        if (!hit) deadEnd = t("noAirport");
      }
      const unknownPlace = !!deadEnd;
      if (identified) {
        const { hit, also } = identified;
        setAbout(hit);
        const country = new Intl.DisplayNames([fr ? "fr" : "en"], { type: "region" });
        const region = /^[A-Z]{2}$/.test(hit.country) ? country.of(hit.country) : hit.country;
        const location = [hit.city || hit.region, region].filter(Boolean).join(", ");
        const codes = [hit.iata, hit.icao].filter(Boolean).join(" / ");
        const zone = /\b(?:time ?zone|fuseau horaire)\b/.test(q) ? hit.timezone || (fr ? "Fuseau horaire indisponible" : "Time zone unavailable") : "";
        const name = fr && hit.icao === "VDTI" ? "Aéroport international Techo" : hit.name;
        append({ question, fr, date: Date.now(), airport: hit, topic: hit.icao,
          answer: [name, codes, location, zone, also && `${fr ? "Autres" : "Others"} : ${also}`].filter(Boolean).join(" · "),
          source: hit.icao === "VDTI" ? "techo" : undefined });
        if (/^(ouvre|open) /.test(q)) await open(hit);
        return;
      }
      if (shown && (!flight || justFound) && opensLast(question)) {
        await view(shown, undefined, question, signal);
        return;
      }
      const topic = airportTopic(question, last && Date.now() - last.date < 30 * 60_000 ? last.topic ?? last.question : undefined);
      const recentFlight = !flight && last?.flightCallsign && Date.now() - last.date < 30 * 60_000
        && (ONE_AIRCRAFT.test(normalize(question)) || POINTS_BACK.test(normalize(question))) ? last.flightCallsign : undefined;
      const flightCode = flightAsked(question) ?? recentFlight;
      const namedQuestion = !!flightCode && !/^(?:ouvre|open|montre|show|affiche|find|trouve)\b/.test(normalize(question));
      if (!given && flightCode && /^(?:ouvre|open)\b/.test(q)) {
        const match = await namedFlight("flight " + flightCode, traffic, signal);
        answerFlight = flightCode;
        if (!match || !recentPosition(match)) respond(t("noFlight", { code: flightCode }), true);
        else if (!replaying && unchanged()) {
          respond(flightCode);
          openFlight(match);
        } else if (replaying) respond(t("replaying"), true);
        return;
      }
      if (!given && last?.notice && last.flightCallsign && POINTS_BACK.test(q) && !flightAsked(question)) {
        answerFlight = last.flightCallsign;
        respond(t("noFlight", { code: answerFlight }), true);
        return;
      }
      const command = given ? undefined : mapCommand(question);
      if (command) {
        // "Change la météo et mets la vue satellite": the other parts are read as commands too.
        let weather = false;
        for (const part of command.rest) {
          const other = local(part, { flight: null, fr, traffic: inView });
          if (other?.weather) await act(other);
          else if (/\b(?:meteo|weather)\b/.test(part)) weather = true;
        }
        adjust(command.settings);
        if (weather) menu("Weather");
        // "Montre les A380 en vue satellite": the search in the same sentence still runs.
        const search = command.rest.map((part) => parse(part, inView)).find(Boolean);
        if (search) await run(search);
        return;
      }
      const lookup = given || unknownPlace ? undefined : parseLookup(question);
      // False: the words named nothing the site knows, so the question goes on as usual.
      if (lookup && await consult(lookup)) return;
      const report = namedQuestion || comparisonPlaces(topic).length === 2 || topic !== question || /\b(?:metars?|speci|taf|qnh)\b/i.test(question);
      const criteria = given ?? (!report && !unknownPlace && parsed);
      if (criteria) {
        if (await run(criteria, online && !given) !== false) return;
        deadEnd = t("noAirport");
      }
      const subject = await pointedAt(recentFlight && !flightAsked(question) ? "flight " + recentFlight : question, signal, namedQuestion);
      answerFlight = subject?.callsign;
      if (!subject && ONE_AIRCRAFT.test(normalize(question))) {
        respond(shown ? t("noLonger") : t("pickOne"), true);
        return;
      }
      const result = report || unknownPlace ? null : local(question, {
        flight: subject,
        fr,
        path: flight?.icao24 === subject?.icao24 ? path : undefined,
        airports,
        etaSeconds: subject && flightCard(subject, airports, Date.now() / 1000).etaSeconds,
        traffic: inView,
      });
      if (result && /\b(?:international arrivals|cargo|freighters?|partage de code|codeshares?|hors europe)\b/.test(q) && !result.text) {
        respond(fr ? "Je ne peux pas vérifier cette restriction dans les données disponibles." : "I cannot verify that restriction with the available data.", true);
        return;
      }
      if (result && (result.type || result.query || result.flight || result.military) && !result.place && !live()) return;
      if (result?.final && result.text) {
        setSettled(topicScene(question));
        respond(result.text);
        return;
      }
      if (result && !result.text && (await act(result))) return;
      if (signal.aborted) return;
      setActing("think");
      const measurement = /inches|inhg|pouces/.test(q) ? undefined : weatherMeasurement(question);
      const feeds = wanted(topic);
      const nextBoard = feeds.board.length === 1 && /\b(?:prochaine?s?|next)\b/.test(normalize(topic));
      const comparing = comparisonPlaces(topic).length === 2;
      const directReport = feeds.conditions && !/\b(?:why|pourquoi|comment|how does|what is a|explain|explique)\b/.test(q);
      const unsure: Doubt[] = [];
      const context = measurement || nextBoard || directReport || comparing || (online && !paused()) ? await gather(topic, subject, signal, undefined, unsure) : null;
      const missing = unsure.find(({ airports }) => airports.length);
      if (!signal.aborted && missing && offerPlaces(missing)) return;
      if (unsure.length && !context?.airport) deadEnd ??= t("noAirport");
      answerTopic = topic;
      const rememberAirport = (contextAirport: NonNullable<typeof context>["airport"]) => {
        if (!contextAirport) return;
        const { icao, code, name, city, timezone, country } = contextAirport;
        answerAirport = airports?.get(icao) ?? { icao, iata: code, name: name ?? code, city, timezone, country: country ?? "", display_name: name ?? code, region: "", latitude: null, longitude: null };
      };
      rememberAirport(context?.airport);
      if (signal.aborted) return;
      if (nextBoard && context?.airport) {
        const field = feeds.board[0] === "departure" ? "departures" : "arrivals";
        const airportData = context.airport;
        const rows = airportData[field];
        if (rows?.length && airportData.boardNote) {
          respond(airportData.code + " · " + airportData.boardNote + "\n" + rows.join("\n"));
          return;
        }
        if (!online || paused()) {
          respond(t("noBoard", { place: airportData.name || airportData.code }), true);
          return;
        }
      }
      if (measurement) {
        const observation = context?.airport?.weather;
        const value = observation?.[measurement];
        if (!observation || value == null) {
          respond(fr ? "Cette mesure météo est indisponible pour le lieu demandé." : "This weather measurement is unavailable for the requested location.", true);
          return;
        }
        const label = measurement === "dewpointC" ? (fr ? "Point de rosée" : "Dew point") : "QNH";
        const unit = measurement === "dewpointC" ? "°C" : "hPa";
        const time = observation.observedUnix ? new Date(observation.observedUnix * 1000).toISOString().slice(0, 16).replace("T", " ") + " UTC" : null;
        respond([label + " · " + value + " " + unit, observation.station || context?.airport?.icao, time, observation.source].filter(Boolean).join(" · "));
        return;
      }
      if (directReport && context?.airport && (!online || paused() || /\b(?:runway length|longueur des pistes|gusts?|rafales?|visibility|visibilite)\b/.test(q))) {
        const observed = stationAnswer(topic,fr,context.airport);
        if (observed) {
          respond(observed);
          return;
        }
      }
      const said = turns
        .filter((turn) => (!turn.notice || turn.criteria) && Date.now() - turn.date < 30 * 60_000)
        .slice(-4)
        .flatMap((turn) => [turn.question, recall(turn)]);
      const update = (text: string) => { if (!signal.aborted) setDraft(text); };
      // Both reports side by side are the whole answer, unless the question asks for more than that.
      const table = comparisonTable(context?.comparison, fr);
      if (table && !/\b(?:why|pourquoi|which|quel(?:le)?|better|best|mieux|meilleure?|should|explain|explique|difference|taf|forecasts?|previsions?|demain|tomorrow)\b/.test(q)) {
        setSettled("weather");
        append({ question, answer: t("compared"), table, date: Date.now(), fr, topic: answerTopic });
        return;
      }
      let reply = online && context ? (await askModel(question, context, said, signal, true, update, fallback)) : null;
      if (signal.aborted) return;
      const asks = reply && "action" in reply ? fromAsk(reply.action) : undefined;
      if (asks) {
        offer(asks.question, asks.choices);
        return;
      }
      if (reply && "action" in reply && !grounded(reply.action, question, context?.airport?.icao, context?.airport?.code)) {
        // "The big airport of the city of light": the model has an idea, the visitor confirms it.
        const { do: kind, place: named, airport: spot, feed } = reply.action as Record<string, unknown>;
        const idea = named ?? spot;
        if (typeof idea === "string" && idea.length <= 64 && (kind === "airport" || kind === "lookup")) {
          const hits = await api.searchAirports(idea, signal).catch(() => []);
          if (signal.aborted) return;
          const hit = pickAirport(hits);
          const ask = (at: string) => kind === "airport" ? (fr ? `Ouvre l’aéroport ${at}` : `Open ${at} airport`)
            : feed === "arrival" ? (fr ? `Arrivées à ${at}` : `Arrivals at ${at}`)
            : feed === "departure" ? (fr ? `Départs de ${at}` : `Departures from ${at}`) : (fr ? `Météo à ${at}` : `Weather at ${at}`);
          if (hit) {
            offer(t("didYouMean"), [airportChoice(hit, fr, ask(code(hit)))]);
            return;
          }
        }
        // "La grosse pomme": same thing for a route.
        const { from, to } = reply.action as Record<string, unknown>;
        const places = [from, to].filter((name): name is string => typeof name === "string" && /^[\p{L}][\p{L}' .-]{1,39}$/u.test(name)).map((name) => placeName(name, fr) ?? name);
        if (kind === "search" && places.length) {
          const route = from && to ? places.join(" → ") : t(to ? "goingTo" : "leaving", { place: places[0] });
          offer(t("didYouMean"), [{ label: route, ask: from && to ? (fr ? `vols de ${places[0]} à ${places[1]}` : `flights from ${places[0]} to ${places[1]}`) : to ? (fr ? `vols vers ${places[0]}` : `flights to ${places[0]}`) : fr ? `vols au départ de ${places[0]}` : `flights from ${places[0]}` }]);
          return;
        }
        respond(fr ? "Je ne peux pas confirmer ces critères. Peux-tu préciser le trajet ou le lieu ?" : "I can’t confirm these criteria. Which route or location do you mean?", true);
        return;
      }
      if (reply && "action" in reply && "do" in reply.action && reply.action.do === "lookup") {
        const { feed, place } = reply.action as { feed?: unknown; place?: unknown };
        if (typeof feed !== "string" || !["conditions", "arrival", "departure", "board"].includes(feed)
          || (place !== undefined && (typeof place !== "string" || !/^[\p{L}\p{M}0-9 .’'-]{2,64}$/u.test(place)))) {
          respond(t("cannot"), true);
          return;
        }
        const extra = await gather(topic, subject, signal, { feed, place: place ?? context?.airport?.icao });
        if (!extra || signal.aborted) return;
        rememberAirport(extra.airport);
        reply = await askModel(question, { ...extra, comparison: context?.comparison ?? extra.comparison }, said, signal, false, update, fallback);
        if (reply && "action" in reply) reply = null;
      }
      if (signal.aborted) return;
      if (reply && "action" in reply) {
        // An action was meant for the map as it was; an answer in words still holds.
        if (!unchanged()) return;
        const changes = fromSettings(reply.action);
        if (changes) {
          adjust(changes);
          return;
        }
        const wantedData = fromLookup(reply.action);
        if (wantedData) {
          if (!(await consult(wantedData))) respond(t("noAirport"), true);
          return;
        }
        const search = fromProposal(reply.action, question, prior);
        if (search) {
          await run(search);
          return;
        }
        // "Put the A350s on the map" with none in view: say where they are.
        const { do: command, type } = reply.action as Record<string, unknown>;
        if (command === "filter" && typeof type === "string" && !inView.some((item) => item.aircraft_type?.startsWith(typeCodes(normalize(type)).slice(0, 3)))) {
          const elsewhere = fromProposal({ do: "search", mode: "find", type }, question.replace(/\b(?:map|carte)\b/gi, ""), undefined);
          if (elsewhere) {
            await run({ ...elsewhere, world: true });
            return;
          }
        }
        const proposed = fromModel(reply.action, filterAircraft(latest.current.traffic, filters));
        if (!proposed || !(await act(proposed))) respond(deadEnd ?? t("cannot"), true);
        return;
      }
      if (!reply && directReport && context?.airport) {
        const observed = stationAnswer(topic,fr,context.airport);
        if (observed) {
          respond(observed);
          return;
        }
      }
      if (table) {
        setSettled("weather");
        append({ question, answer: reply ? reply.answer : t("compared"), table, date: Date.now(), fr, topic: answerTopic });
        return;
      }
      if (!reply && result?.text && (await act(result))) return;
      setFailed(!reply && online);
      if (!reply && hunch && offerPlaces(hunch)) return;
      if (!reply && !deadEnd) {
        // Without the model, the place named still says what can be done about it.
        const hit = await placeWithin(question, signal);
        if (signal.aborted) return;
        if (hit) {
          offer(t("offers", { place: `${cityOf(hit.city) || hit.name} (${code(hit)})` }), (fr
            ? [`Ouvre l’aéroport ${code(hit)}`, `Météo à ${code(hit)}`, `Trouve un vol vers ${code(hit)}`]
            : [`Open ${code(hit)} airport`, `Weather at ${code(hit)}`, `Find a flight to ${code(hit)}`]).map((ask) => ({ label: ask, ask })));
          return;
        }
      }
      if (reply && /(?:humidite|humidity)[^.!?\n]{0,20}\d\s*°\s*[cf]\b/i.test(normalize(reply.answer))) {
        respond(fr ? "Je ne peux pas confirmer l’humidité relative avec ces données." : "I can’t verify relative humidity from this report.", true);
        return;
      }
      if (reply) setSettled("found");
      respond(reply ? reply.answer : (deadEnd ?? t(!online ? "off" : quotaExhausted() ? "quota" : "offline")), !reply);
    } catch {
      if (!signal.aborted) respond(t("failed"), true);
    } finally {
      if (!signal.aborted) {
        pending.current = null;
        setBusy(false);
        setActing(null);
        setAsked("");
        setDraft("");
        setReading(null);
      }
    }
  }
  const empty = !turns.length && !asked && !browsing;
  const jet = <JetScene scene={scene} fr={uiFrench} />;
  return (
    <div className={empty ? "jet-panel jet-empty" : "jet-panel"} data-scene={scene}>
      <header className="jet-title">
        {jet}
        <div>
          <strong>Jet</strong>
          <small>{status}</small>
        </div>
        <button type="button" className="jet-tool" disabled={busy || !history.ready} aria-label={t("newChat")} title={t("newChat")} onClick={() => switchChat("")}>
          <LineIcon name="plus" />
        </button>
        <button
          type="button"
          className="jet-tool"
          disabled={busy || !history.ready}
          aria-label={t("history")}
          title={t("history")}
          aria-expanded={browsing}
          onClick={() => {
            if (!browsing) history.refresh();
            browse(!browsing);
          }}
        >
          <LineIcon name="clock" />
        </button>
      </header>
      {card?.emergency && (
        <p className="jet-alert">
          {card.emergency.code}, {card.emergency.label}
        </p>
      )}
      {history.temporary && <small role="alert">{t("temporary")}</small>}
      {browsing ? (
        <HistoryView
          threads={history.threads}
          online={online}
          fallback={fallback}
          setFallback={(on) => {
            setFallback(on);
            resetOnlinePause();
            setFailed(false);
          }}
          setOnline={(on) => {
            setOnline(on);
            resetOnlinePause();
            setFailed(false);
          }}
          resume={switchChat}
          remove={(id) => {
            history.remove(id);
            setUndo(null);
            setAbout(null);
          }}
        />
      ) : (
        <>
          {!empty && (
            <Conversation
              turns={turns}
              asked={asked}
              draft={draft}
              reading={reading}
              busy={busy}
              traffic={known}
              airports={airports}
              view={view}
              choose={(ask) => void send(ask)}
              undo={
                undo
                  ? () => {
                      undo();
                      setUndo(null);
                    }
                  : undefined
              }
            />
          )}
          {!asked && !(last?.choices?.length && !empty) && (
            <div className={empty ? "jet-choices jet-starters" : "jet-choices"}>
              {choices.map(({ icon, label, ask, criteria }) => (
                <button type="button" className="jet-choice" aria-label={ask} title={ask} key={ask} disabled={busy} onClick={() => send(ask, criteria)}>
                  <LineIcon name={icon} size={16} />
                  {empty ? ask : label}
                </button>
              ))}
            </div>
          )}
          <form
            className="jet-composer"
            onSubmit={(event) => {
              event.preventDefault();
              void send(query);
            }}
          >
            <input
              disabled={!history.ready}
              maxLength={600}
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder={t("ask")}
              aria-label={t("ask")}
              autoComplete="off"
              enterKeyHint="send"
            />
            {busy ? (
              <button type="button" aria-label={t("stop")} onClick={() => {
                pending.current?.abort();
                pending.current = null;
                setBusy(false);
                setActing(null);
                setAsked("");
                setDraft("");
                setReading(null);
              }}><LineIcon name="stop" /></button>
            ) : query.trim() && (
              <button type="submit" disabled={busy} aria-label={t("send")}>
                <LineIcon name="up" />
              </button>
            )}
          </form>
        </>
      )}
    </div>
  );
}

/** Where the visitor is, asked of the browser only when a question needs it. It stays on this page. */
function whereAmI(signal: AbortSignal) {
  return new Promise<[number, number] | null>((done) => {
    if (!navigator.geolocation) return done(null);
    signal.addEventListener("abort", () => done(null), { once: true });
    navigator.geolocation.getCurrentPosition(({ coords }) => done([coords.latitude, coords.longitude]), () => done(null), { timeout: 10_000, maximumAge: 60_000 });
  });
}

/** The middle of the map, from the key that identifies the view. */
function centre(viewKey: string) {
  const view = JSON.parse(viewKey || "null") as { latitude: number; longitude: number; zoom: number } | null;
  return view && parseMapView(`${view.latitude},${view.longitude},${view.zoom}`);
}
