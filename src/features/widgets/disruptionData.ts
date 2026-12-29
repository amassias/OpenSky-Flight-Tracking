import { api } from "../../shared/api";
import type { Airport, AirportScheduleResponse, DisruptionReport } from "../../shared/types";

export async function fetchDisruptions(signal: AbortSignal): Promise<DisruptionReport> {
  const report = await api.disruptions(signal);
  if (!Array.isArray(report.items) || !report.available) throw Error("FAA report unavailable");
  return report;
}

// Compare only known outcomes in fresh boards already opened by the visitor.
// Never fetch a paid schedule here. Delay values are seconds, fetched_at is Unix time.
export function scheduleRate(board: AirportScheduleResponse, now: number) {
  const age = now - (board.fetched_at ?? 0) * 1000;
  if (!board.success || !board.available || board.stale || age < -60000 || age > 15 * 60000 || board.direction === "departed") return null;
  const departures = board.direction === "departure";
  const sample = new Map<string, boolean>();
  for (const flight of board.flights) {
    const id = flight.fa_flight_id;
    const time = departures ? flight.scheduled_out : flight.scheduled_in;
    const delay = departures ? flight.departure_delay : flight.arrival_delay;
    if (!id || !time || !/(Z|[+-]\d\d:\d\d)$/.test(time) || flight.diverted || flight.position_only) continue;
    if (departures ? flight.actual_out : flight.actual_in) continue;
    const seconds = (Date.parse(time) - now) / 1000;
    if (!(seconds >= 0 && seconds < 7200)) continue;
    if (!flight.cancelled && (!Number.isFinite(delay) || flight.cancelled !== false)) continue;
    sample.set(id, !!flight.cancelled || (delay ?? 0) >= 900);
  }
  const count = sample.size;
  if (count < 10) return null;
  const affected = [...sample.values()].filter(Boolean).length;
  return { affected, count, rate: Math.round(100 * affected / count) };
}

export interface DisruptionRow {
  code: string;
  airport: Airport | null;
  label: string;
  detail: string;
  score?: number;
}

export function faaRows(report: DisruptionReport, fr: boolean): DisruptionRow[] {
  return report.items.map(({ code, airport, alerts }) => ({
    airport: airport ?? null, code,
    label: code + (airport?.city ? " · " + airport.city.split(/[(,]/)[0].trim() : ""),
    detail: alerts.map(alert => {
      const category = !fr ? alert.category
        : /ground delay/i.test(alert.category) ? "Régulation au départ"
        : /ground stop/i.test(alert.category) ? "Départs suspendus"
        : /closure/i.test(alert.category) ? "Fermeture"
        : alert.direction === "Arrival" ? "Retards à l’arrivée"
        : alert.direction === "Departure" ? "Retards au départ" : alert.category;
      const duration = alert.avg || (alert.min && alert.max && alert.min + " – " + alert.max);
      return [category, duration?.replace(/hours? and /gi, "h ").replace(/minutes?/gi, "min"), alert.reason].filter(Boolean).join(" · ");
    }).join(" / "),
  }));
}
