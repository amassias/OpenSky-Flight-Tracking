import type { Airport, AirportBoardResponse, AirportConditionsResponse, BoardFlight, Flight, TrackPoint } from "../../shared/types";
import { emergencyInfo, flightNumberForCallsign } from "../../shared/utils";
import type { flightCard } from "./flightCard";
import { profile } from "./jet";

/** The Worker refuses a body over 5,000 characters; the question and history take the rest. */
const LIMIT = 2800;

/** Which of the open airport's feeds a question is worth a request for. */
export function wanted(question: string) {
  return {
    conditions: /m[eé]t[eé]o|\btemps\b|\bvent\b|piste|pluie|brouillard|weather|\bwind\b|runway|\brain\b|\bfog\b|retard|delay/i.test(question),
    board: /d[eé]part|arriv|\bvols?\b|departure|\bflights?\b|prochain|\bnext\b|\bboard\b|tableau|retard|delay/i.test(question),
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

function best(traffic: readonly Flight[], field: "baro_altitude" | "velocity") {
  return traffic.reduce<Flight | null>((a, b) => ((b[field] ?? -Infinity) > (a?.[field] ?? -Infinity) ? b : a), null);
}

/** Everything the model may state about this screen, each value marked for what it is. */
export function buildContext({ flight, card, path, airport, airports, traffic, conditions, board, now }: {
  flight?: Flight | null;
  card?: ReturnType<typeof flightCard> | null;
  path?: readonly TrackPoint[];
  airport?: Airport;
  airports?: ReadonlyMap<string, Airport>;
  traffic: readonly Flight[];
  conditions?: AirportConditionsResponse | null;
  board?: AirportBoardResponse | null;
  now: number;
}) {
  const place = (icao?: string | null, name?: string | null) => {
    if (!icao) return undefined;
    const known = airports?.get(icao);
    return `${short(known?.city || name || known?.name) ?? icao} (${known?.iata || icao})`;
  };
  const counts = new Map<string, number>();
  for (const item of traffic) if (item.airline_name) counts.set(item.airline_name, (counts.get(item.airline_name) ?? 0) + 1);
  const highest = best(traffic, "baro_altitude");
  const fastest = best(traffic, "velocity");
  const weather = conditions?.weather;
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
          route: flight.route_source === "callsign" ? "usual, unconfirmed" : card?.usual ? "unconfirmed" : "confirmed",
          routeKm: card?.routeKm ?? undefined,
          phase: card?.phase ?? undefined,
          altitudeFt: flight.on_ground || flight.baro_altitude == null ? undefined : feet(flight.baro_altitude),
          speedKmh: flight.velocity == null ? undefined : kmh(flight.velocity),
          verticalMps: flight.vertical_rate ?? undefined,
          minutesLeft: card?.etaSeconds == null ? undefined : Math.round(card.etaSeconds / 60),
          emergency: card?.emergency?.label,
          position: card?.late ? "last known, late" : "current",
          altitudeProfileUnixM: path?.length ? profile(path) : undefined,
        }
      : undefined,
    airport: airport
      ? {
          code: airport.iata || airport.icao,
          name: short(airport.name),
          city: short(airport.city),
          weather: weather
            ? {
                category: weather.flight_category ?? undefined,
                temperatureC: weather.temperature_c ?? undefined,
                windDeg: weather.wind_dir ?? undefined,
                windKt: weather.wind_kt ?? undefined,
                gustKt: weather.gust_kt ?? undefined,
                ceilingFt: weather.ceiling_ft ?? undefined,
                sky: short(weather.weather),
                minutesAgo: weather.observed_at ? Math.round((now - weather.observed_at) / 60) : undefined,
                stationKm: weather.station_distance_km ?? undefined,
              }
            : undefined,
          runways: conditions?.favoured_runways,
          usDelays: conditions?.delays?.slice(0, 3).map((delay) => short(`${delay.category} ${delay.reason ?? ""}`)),
          boardNote: board ? "live ADS-B observations, not a timetable" : undefined,
          // The live board also hears airport vehicles: keep rows that look like a flight.
          departures: board?.departures.filter((row) => row.airline_name || row.destination).slice(0, 5).map((row) => movement(row, "to", now)),
          arrivals: board?.arrivals.slice(0, 5).map((row) => movement(row, "from", now)),
        }
      : undefined,
    map: {
      aircraft: traffic.length,
      highest: highest?.baro_altitude == null ? undefined : `${highest.callsign} ${feet(highest.baro_altitude)} ft`,
      fastest: fastest?.velocity == null ? undefined : `${fastest.callsign} ${kmh(fastest.velocity)} km/h`,
      airlines: [...counts].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([name, n]) => `${short(name)} ${n}`),
      emergencies: traffic.filter((item) => emergencyInfo(item)).slice(0, 3)
        .map((item) => `${item.callsign} ${emergencyInfo(item)!.label}`),
    },
  };
  // Drop the bulkiest extras first; the flight and the weather matter most.
  const trims = [
    () => context.flight && delete context.flight.altitudeProfileUnixM,
    () => context.airport && delete context.airport.departures,
    () => context.airport && delete context.airport.arrivals,
  ];
  for (const trim of trims) if (JSON.stringify(context).length > LIMIT) trim();
  return context;
}
