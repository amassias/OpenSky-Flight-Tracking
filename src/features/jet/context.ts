import type {
  Airport, AirportBoardResponse, AirportConditionsResponse, AirportScheduleResponse, BoardFlight, Flight, FlightAwareDetails, FlightMode,
  MetarReport, TrackPoint,
} from "../../shared/types";
import { emergencyInfo, flightNumberForCallsign } from "../../shared/utils";
import { operationsMatchFlight } from "../flights/flightEvents";
import { positionObservation } from "../flights/flightTelemetry";
import { routeConfirmed, type flightCard } from "./flightCard";
import { profile } from "./jet";
import { airportLabel, normalize } from "./places";

/** The Worker refuses a body over 6,000 characters; the question and history take the rest. */
const LIMIT = 2800;

/** A change of place can keep the previous feed. Never copy the previous place. */
export function airportTopic(question: string, previous?: string) {
  if (!previous || !/^(?:et |and |plut[oô]t |instead |what about |how about )/i.test(question)) return question;
  const current = wanted(question);
  if (current.conditions || current.board.length) return question;
  const prior = wanted(previous);
  const feed = prior.conditions ? (normalize(previous).match(/\b(?:metar|taf|speci|qnh)\b/)?.[0] ?? "weather")
    : prior.board.length === 2 ? "flights" : prior.board[0];
  const next = normalize(question).replace(/^(?:et |and |plut[oô]t |instead |what about |how about )/, "");
  return feed && /^(?:a |au |pour |in |at |for |sur |[a-z]{3,4}[? ]*$)/.test(next) ? feed + " " + next : question;
}

/** Which of the open airport's feeds a question is worth a request for. */
export function wanted(question: string) {
  const q = normalize(question).replace(/combien de temps|temps de vol|en meme temps/g, "");
  const late = /\bretards?\b|\bdelay/.test(q);
  return {
    conditions:
      late || /\b(?:observation|thunderstorms?|metars?|speci|taf|forecast|previsions?|qnh|pression|pressure|dewpoint|rosee|plafond|ceiling|clouds?|nuages?|rafales?|gusts?|frequences?|frequenc(?:y|ies)|atis|elevation|cavok)\b/.test(q) ||
      /\bmeteo\b|\btemps\b|\btemperature|\bvent|\bpistes?\b|\bpluie|\bpleut\b|\bbrouillard|\bneige|\borage|\bil fait\b|\bweather\b|\bwind|\brunways?\b|\brain|\bfog|\bsnow|\bstorm|\bvisibilit/.test(q),
    /** The directions of the board the question is about. */
    // Planes in the air are searched in the world's traffic: a timetable would cost a paid page for nothing.
    board: (/\b(?:avions?|avons|appareils?|planes?|aircraft|airplanes?)\b/.test(q) && !late && !/\b(?:prochaine?s?|next|soon|bientot|when|quand|tomorrow|demain|tonight|ce soir|horaires?|schedules?|timetable|board|tableau|departs|departures|arrivees|arrivals)\b/.test(q) ? [] : [
      ["departure", /\bdeparts?\b|\bpart(?:ent)?\b|\bdecoll|\bdepart(?:ure|ing)|\btaking off\b/],
      ["arrival", /\barriv|\batterri|\blanding\b/],
    ] as [FlightMode, RegExp][]).filter(([, words], _, all) =>
      words.test(q) || (!all.some(([, other]) => other.test(q)) &&
        (late || /\bvols\b|\bflights\b|\bprochaine?s?\b|\bnext\b|\bboard\b|\btableau\b/.test(q))),
    ).map(([direction]) => direction),
  };
}

const short = (text: string | null | undefined) => text?.slice(0, 80) || undefined;
const feet = (meters: number) => Math.round(meters * 3.28084);
const kmh = (mps: number) => Math.round(mps * 3.6);

function movement(row: BoardFlight, direction: "from" | "to", now: number) {
  const other = direction === "from" ? row.origin : row.destination;
  const place = other?.city || other?.iata || other?.icao;
  const eta = row.eta && row.eta > now ? `, estimated in ${Math.round((row.eta - now) / 60)} min` : "";
  return [short(row.callsign), short(row.airline_name), place && `${direction} ${short(place)}`]
    .filter(Boolean)
    .join(" ") + `, ${row.phase}${eta}`;
}

/** The next rows of the timetable, in the airport's own time. */
function timetable(schedule: AirportScheduleResponse | null | undefined, direction: FlightMode, timeZone?: string) {
  if (!schedule?.available || !schedule.flights.length) return undefined;
  const leaving = direction === "departure";
  const clock = (time?: string | null) =>
    time ? new Date(time).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: timeZone || "UTC" }) : undefined;
  const row = (item: FlightAwareDetails) => {
    const planned = clock(leaving ? item.scheduled_out : item.scheduled_in);
    const expected = clock(leaving ? item.estimated_out : item.estimated_in) ?? planned;
    const terminal = leaving ? item.terminal_orig : item.terminal_dest;
    const gate = leaving ? item.gate_orig : item.gate_dest;
    const other = leaving ? item.destination : item.origin;
    return [
      [item.ident_iata || item.ident, short(item.airline_name), other && `${leaving ? "to" : "from"} ${short(other.city || other.name)}`,
        expected && `at ${expected}`, planned && expected !== planned && `instead of ${planned}`].filter(Boolean).join(" "),
      item.cancelled ? "cancelled" : [terminal && `terminal ${terminal}`, gate && `gate ${gate}`].filter(Boolean).join(", "),
    ].filter(Boolean).join(", ");
  };
  return schedule.flights.filter((item) => !(leaving ? item.actual_out : item.actual_in)).slice(0, 5).map(row);
}

const COVER: Record<string, string> = {
  CAVOK: "clear", SKC: "clear", CLR: "clear", NSC: "clear", NCD: "clear",
  FEW: "a few clouds", SCT: "scattered clouds", BKN: "mostly cloudy", OVC: "overcast", OVX: "sky hidden",
};
/** The flight category alone says nothing about the sky, so the model gets the cover too. */
function clouds({ cover, clouds: layers }: MetarReport) {
  const words = COVER[cover ?? layers?.at(-1)?.cover ?? ""];
  const bases = (layers ?? []).flatMap((layer) => layer.base_ft ?? []);
  return words && (bases.length ? `${words}, lowest at ${Math.min(...bases)} ft` : words);
}

function summarize(traffic: readonly Flight[]) {
  const counts = new Map<string, number>();
  const types = new Map<string, number>();
  let highest: Flight | undefined, fastest: Flight | undefined, onGround = 0, military = 0;
  const emergencies: string[] = [];
  for (const item of traffic) {
    if (item.airline_name) counts.set(item.airline_name, (counts.get(item.airline_name) ?? 0) + 1);
    if (item.aircraft_type) types.set(item.aircraft_type, (types.get(item.aircraft_type) ?? 0) + 1);
    if ((item.baro_altitude ?? -Infinity) > (highest?.baro_altitude ?? -Infinity)) highest = item;
    if ((item.velocity ?? -Infinity) > (fastest?.velocity ?? -Infinity)) fastest = item;
    if (item.on_ground) onGround++;
    if (item.military) military++;
    if (emergencies.length < 3) {
      const emergency = emergencyInfo(item);
      if (emergency) emergencies.push(`${item.callsign || item.registration || item.icao24} ${emergency.label}`);
    }
  }
  return { counts, types, highest, fastest, onGround, military, emergencies };
}

/** Everything the model may state about this screen, each value marked for what it is. */
export function buildContext({ question = "", requestedConditions = false, flight, card, path, airport, airports, traffic, conditions, board, schedules, now, screen }: {
  question?: string;
  requestedConditions?: boolean;
  flight?: Flight | null;
  card?: ReturnType<typeof flightCard> | null;
  path?: readonly TrackPoint[];
  airport?: Airport;
  airports?: ReadonlyMap<string, Airport>;
  traffic: readonly Flight[];
  conditions?: AirportConditionsResponse | null;
  /** Live movements, for an airport without a timetable. */
  board?: AirportBoardResponse | null;
  schedules?: Partial<Record<FlightMode, AirportScheduleResponse | null>>;
  now: number;
  screen?: { mode:string; available:boolean; filters:number; country?:string; weather:string[] };
}) {
  const place = (icao?: string | null, name?: string | null) => airportLabel(icao, name, airports);
  const label = (item: Flight) => item.callsign || item.registration || item.icao24;
  // A schedule or a record has no live position, so nothing is said about its age.
  const seen = flight && positionObservation(flight, now);
  const { counts, types, highest, fastest, onGround, military, emergencies } = summarize(traffic);
  const ops = flight && operationsMatchFlight(flight, now * 1000) ? flight.flightaware : null;
  const weather = conditions?.weather;
  const topic = normalize(question);
  const infrastructure = requestedConditions || /\b(?:runways?|pistes?|frequences?|frequenc(?:y|ies)|atis|tower|tour|elevation)\b/.test(topic);
  const departures = timetable(schedules?.departure, "departure", airport?.timezone);
  const arrivals = timetable(schedules?.arrival, "arrival", airport?.timezone);
  const context = {
    flight: flight
      ? {
          callsign: flight.callsign,
          flightNumber: flightNumberForCallsign(flight.callsign) ?? undefined,
          airline: short(flight.airline_name),
          type: flight.aircraft_type ?? undefined,
          model: short(flight.aircraft_description),
          registration: flight.registration ?? undefined,
          from: place(flight.departure_airport, flight.departure_airport_name),
          to: place(flight.arrival_airport, flight.arrival_airport_name),
          route: !flight.departure_airport && !flight.arrival_airport
            ? "unknown"
            : routeConfirmed(flight) ? "confirmed" : flight.route_source === "callsign" ? "usual, unconfirmed" : "unconfirmed",
          routeKm: card?.routeKm ?? undefined,
          phase: card?.phase ?? undefined,
          altitudeFt: flight.on_ground || flight.baro_altitude == null ? undefined : feet(flight.baro_altitude),
          speedKmh: flight.velocity == null ? undefined : kmh(flight.velocity),
          aircraftYear: flight.aircraft_year ?? undefined,
          trackDeg: flight.true_track ?? undefined,
          squawk: flight.squawk ?? undefined,
          onGround: flight.on_ground ?? undefined,
          source: flight.data_source,
          operations: ops ? {
            source: ops.provider,
            scheduledOut: ops.scheduled_out ?? undefined,
            actualOut: ops.actual_out ?? undefined,
            scheduledIn: ops.scheduled_in ?? undefined,
            estimatedIn: ops.estimated_in ?? undefined,
            actualIn: ops.actual_in ?? undefined,
            departureDelaySeconds: ops.departure_delay ?? undefined,
            arrivalDelaySeconds: ops.arrival_delay ?? undefined,
            departureGate: short(ops.gate_orig),
            arrivalGate: short(ops.gate_dest),
            departureTerminal: short(ops.terminal_orig),
            arrivalTerminal: short(ops.terminal_dest),
            baggageClaim: short(ops.baggage_claim),
            diverted: ops.diverted ?? undefined,
          } : undefined,
          verticalMps: flight.vertical_rate ?? undefined,
          minutesLeft: card?.etaSeconds == null ? undefined : Math.round(card.etaSeconds / 60),
          emergency: card?.emergency?.label,
          position: seen ? { recent: "current", delayed: "last known, late", unknown: "of unknown age" }[seen.state] : undefined,
          altitudeProfileUnixM: path?.length ? profile(path) : undefined,
        }
      : undefined,
    airport: airport
      ? {
          icao: airport.icao,
          timezone: airport.timezone,
          country: airport.country,
          elevationFt: conditions?.airport?.elevation_ft ?? undefined,
          unavailable: conditions?.unavailable?.length ? conditions.unavailable : undefined,
          runwayBasis: conditions?.runway_basis,
          runwayDetails: infrastructure ? conditions?.runways?.slice(0, 6).map(({ ends, length_ft, surface, lighted }) => ({
            ends: ends.map(end => end.ident), lengthFt: length_ft, surface, lighted,
          })) : undefined,
          frequencies: infrastructure ? conditions?.frequencies?.slice(0, 10) : undefined,
          code: airport.iata || airport.icao,
          name: short(airport.name),
          city: short(airport.city),
          weather: weather
            ? {
                source: weather.source ?? "NOAA AWC",
                station: weather.station,
                observedUnix: weather.observed_at ?? undefined,
                rawMetar: weather.raw?.slice(0, 600),
                rawTaf: requestedConditions || /\b(?:taf|forecast|previsions?|demain|tomorrow)\b/.test(topic) ? weather.taf?.slice(0, 1200) : undefined,
                visibilityM: weather.visibility?.meters,
                visibilityAtLeast: weather.visibility?.at_least,
                variableWind: weather.wind_variable,
                dewpointC: weather.dewpoint_c ?? undefined,
                qnhHpa: weather.qnh_hpa ?? undefined,
                category: weather.flight_category ?? undefined,
                temperatureC: weather.temperature_c ?? undefined,
                windDeg: weather.wind_dir ?? undefined,
                windKt: weather.wind_kt ?? undefined,
                gustKt: weather.gust_kt ?? undefined,
                ceilingFt: weather.ceiling_ft ?? undefined,
                clouds: clouds(weather),
                sky: short(weather.weather),
                minutesAgo: weather.observed_at ? Math.round((now - weather.observed_at) / 60) : undefined,
                stationKm: weather.station_distance_km ?? undefined,
              }
            : undefined,
          runways: conditions?.favoured_runways,
          usDelays: conditions?.delays?.slice(0, 3).map((delay) => short(`${delay.category} ${delay.reason ?? ""}`)),
          boardNote: [
            (departures || arrivals) && `FlightAware timetable, ${airport?.timezone ? "airport local time" : "UTC"}`,
            board && `${departures ? "arrivals: " : arrivals ? "departures: " : ""}live ADS-B observations, not a timetable`,
          ].filter(Boolean).join("; ") || undefined,
          // The live board also hears airport vehicles: keep rows that look like a flight.
          departures: departures ?? board?.departures.filter((row) => row.airline_name || row.destination).slice(0, 5).map((row) => movement(row, "to", now)),
          arrivals: arrivals ?? board?.arrivals.slice(0, 5).map((row) => movement(row, "from", now)),
        }
      : undefined,
    // The latest signal of each aircraft, some of them minutes old.
    map: {
      ...screen,
      aircraft: traffic.length,
      onGround: onGround || undefined,
      types: [...types].sort((a, b) => b[1] - a[1]).slice(0, 5).map(([name, n]) => `${name} ${n}`),
      military: military || undefined,
      highest: highest?.baro_altitude == null ? undefined : `${label(highest)} ${feet(highest.baro_altitude)} ft`,
      fastest: fastest?.velocity == null ? undefined : `${label(fastest)} ${kmh(fastest.velocity)} km/h`,
      airlines: [...counts].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([name, n]) => `${short(name)} ${n}`),
      emergenciesInView: emergencies,
    },
  };
  // Drop the bulkiest extras first; the flight and the weather matter most.
  const trims = [
    () => context.flight && delete context.flight.altitudeProfileUnixM,
    () => context.airport && delete context.airport.departures,
    () => context.airport && delete context.airport.arrivals,
  ];
  for (const trim of trims) if (JSON.stringify(context).length > LIMIT) trim();
  if(JSON.stringify(context).length>LIMIT) return {...context,map:{...context.map,types:[],airlines:[],emergenciesInView:[],highest:undefined,fastest:undefined}};
  return context;
}
