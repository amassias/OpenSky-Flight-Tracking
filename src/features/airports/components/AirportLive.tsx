import { memo, useCallback, useMemo, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ChevronDown, Moon, PlaneLanding, PlaneTakeoff, Radio, Sun, TriangleAlert } from "../../../shared/components/icons";
import { RunwayIcon, WindArrow } from "../../../shared/components/customIcons";
import { api, readableApiError } from "../../../shared/api";
import { boardRowToFlight, localTime, mergeSchedule, minutesUntil, resolveScheduledEntry, relativeAge, runwayLength, scheduleEntryToFlight, sunTimes, surfaceName, utcOffsetLabel, visibilityText, type ScheduleEntry, type ScheduleTone } from "../airportLive";
import { airportBoardQuery, airportConditionsQuery } from "../airportQueries";
import { WeatherGuide } from "./WeatherGuide";
import { observedRunways } from "../airportTraffic";
import { useLanguage, useT, type TranslationKey } from "../../../shared/i18n";
import { useNow } from "../../../shared/hooks/useNow";
import type { Airport, AirportConditionsResponse, BoardFlight, Flight, FlightMode, LiveAircraft } from "../../../shared/types";
import { formatAltitude, formatSpeed } from "../../../shared/utils";
import { distanceText, useUnits } from "../../../shared/units";

const CATEGORY_HINTS = new Set(["VFR", "MVFR", "IFR", "LIFR"]);

function temperature(value?: number | null) {
  return value == null ? "—" : `${Math.round(value)}°`;
}

function delayHeadline(delay: NonNullable<AirportConditionsResponse["delays"]>[number]) {
  const span = delay.avg ? `avg ${delay.avg}` : delay.min && delay.max ? `${delay.min} – ${delay.max}` : delay.max ? `up to ${delay.max}` : null;
  return [delay.direction ? `${delay.direction} delays` : delay.category, span].filter(Boolean).join(", ");
}

/** Local clock, sun times and the latest weather, runways and delays for one airport. */
export function AirportConditions({ airport, liveAircraft = NO_AIRCRAFT }: { airport: Airport; liveAircraft?: readonly LiveAircraft[] }) {
  const units = useUnits();
  const language = useLanguage();
  const t = useT();
  const now = useNow(30_000);
  const conditions = useQuery(airportConditionsQuery(airport.icao));
  const data = conditions.data;
  const weather = data?.weather ?? null;
  const sun = airport.latitude != null && airport.longitude != null ? sunTimes(airport.latitude, airport.longitude, now) : null;
  const isDay = sun ? now >= sun.sunrise && now < sun.sunset : null;
  const favoured = new Set(data?.favoured_runways ?? []);
  const observed = useMemo(() => data ? observedRunways(data.runways, liveAircraft, airport, data.airport.elevation_ft ?? 0) : [], [data, liveAircraft, airport]);
  const category = weather?.flight_category ?? null;
  const delays = data?.delays ?? null;

  return (
    <section className="airport-conditions" aria-label={t("airportBoard.conditionsAt", { airport: airport.iata || airport.icao })}>
      <div className="airport-clock">
        <span className="mono">{t("airportBoard.clockValue", { time: localTime(now, airport.timezone), offset: utcOffsetLabel(now, airport.timezone) })}</span>
        {sun && (
          <span className="airport-sun" title={t("airportBoard.sun")}>
            {isDay ? <Sun size={12} aria-hidden="true" /> : <Moon size={12} aria-hidden="true" />}
            <span className="mono">↑ {localTime(sun.sunrise, airport.timezone)}</span>
            <span className="mono">↓ {localTime(sun.sunset, airport.timezone)}</span>
          </span>
        )}
      </div>

      {conditions.isPending ? (
        <div className="conditions-card is-loading" role="status" aria-label={t("airportBoard.weatherLoading")} />
      ) : conditions.isError ? (
        <div className="conditions-card conditions-empty" role="status">
          {t("airportBoard.weatherUnavailable")} · {readableApiError(conditions.error)}
          <button type="button" onClick={() => conditions.refetch()}>{t("airportBoard.weatherRetry")}</button>
        </div>
      ) : (
        <div className="conditions-card">
          {weather ? (
            <>
              <div className="weather-row">
                {category && <span className={`flight-category category-${category.toLowerCase()}`} title={CATEGORY_HINTS.has(category) ? t(`airportBoard.category.${category}` as TranslationKey) : undefined}>{category}</span>}
                <span className="weather-wind" title={weather.wind_variable ? t("airportBoard.variableWind") : weather.wind_dir != null ? t("airportBoard.windFrom", { degrees: weather.wind_dir }) : t("airportBoard.wind")}>
                  {weather.wind_dir != null && !weather.wind_variable && (weather.wind_kt ?? 0) > 0 && (
                    <WindArrow size={12} aria-hidden="true" style={{ transform: `rotate(${weather.wind_dir}deg)` }} />
                  )}
                  <span className="mono">
                    {(weather.wind_kt ?? 0) === 0 ? t("airportBoard.calm") : `${weather.wind_variable ? "VRB" : `${String(weather.wind_dir ?? 0).padStart(3, "0")}°`} ${weather.wind_kt} kt${weather.gust_kt ? ` G${weather.gust_kt}` : ""}`}
                  </span>
                </span>
                <span className="mono" title={t("airportBoard.visibility")}>{visibilityText(weather.visibility, units, language)}</span>
                <span className="mono" title={t("airportBoard.temperature")}>{temperature(weather.temperature_c)} / {temperature(weather.dewpoint_c)}</span>
              </div>
              <div className="weather-row weather-row-secondary">
                <span title={t("airportBoard.cloud")}>{weather.cover === "CAVOK" ? "CAVOK" : weather.ceiling_ft != null ? t("airportBoard.ceiling", { height: weather.ceiling_ft.toLocaleString(language) }) : weather.clouds.length ? `${weather.clouds[0].cover} ${weather.clouds[0].base_ft?.toLocaleString(language) ?? ""} ft` : t("airportBoard.noCeiling")}</span>
                {weather.qnh_hpa != null && <span className="mono">QNH {weather.qnh_hpa}</span>}
                {weather.weather && <span className="mono">{weather.weather}</span>}
                <span className="weather-age">{weather.station_distance_km != null ? `${t("airportBoard.nearbyStation", { station: weather.station, distance: distanceText(weather.station_distance_km, units) })}, ` : ""}{relativeAge(weather.observed_at, now, language) ?? ""}</span>
              </div>
            </>
          ) : (
            <div className="weather-row weather-row-secondary"><span>{t("airportBoard.noWeather")}</span></div>
          )}

          {favoured.size > 0 && (
            <div className="runway-favoured">
              <RunwayIcon size={13} aria-hidden="true" />
              <span>{t("airportBoard.windFavours")} <strong className="mono">{[...favoured].join(", ")}</strong></span>
            </div>
          )}

          {observed.length > 0 && (
            <div className="runway-favoured runway-observed">
              <RunwayIcon size={13} aria-hidden="true" />
              <span>{t("airport.runwayObserved")} <strong className="mono">{observed.map((item) => `${item.ident} (${item.aircraft})`).join(", ")}</strong></span>
            </div>
          )}

          <details className="conditions-more">
            <summary>
              <span>{t("airportBoard.runwayForecast")}</span>
              <ChevronDown size={12} className="panel-section-chevron" aria-hidden="true" />
            </summary>
            <div className="conditions-more-body">
              {data?.runways.length ? (
                <table className="runway-table">
                  <caption className="sr-only">{t("airportBoard.runways")}</caption>
                  <thead><tr><th scope="col">{t("airportBoard.runway")}</th><th scope="col">{t("airportBoard.length")}</th><th scope="col">{t("airportBoard.surface")}</th><th scope="col">{t("airportBoard.crosswind")}</th></tr></thead>
                  <tbody>
                    {data.runways.map((runway) => {
                      const best = [...runway.ends].sort((a, b) => (b.headwind_kt ?? -99) - (a.headwind_kt ?? -99))[0];
                      const active = runway.ends.some((end) => favoured.has(end.ident));
                      return (
                        <tr key={runway.ends.map((end) => end.ident).join("/")} className={active ? "is-favoured" : undefined}>
                          <th scope="row" className="mono">{runway.ends.map((end) => end.ident).join("/")}</th>
                          <td className="mono">{runwayLength(runway.length_ft, units, language)}</td>
                          <td>{surfaceName(runway.surface)}</td>
                          <td className="mono">{best?.headwind_kt != null ? `${best.ident} ${Math.round(best.headwind_kt)} / ${Math.round(best.crosswind_kt ?? 0)} kt` : "—"}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              ) : <p className="conditions-note">{t("airportBoard.noRunways")}</p>}
              {data?.runway_basis === "wind" && <p className="conditions-note">{t("airportBoard.windEstimate")}</p>}
              {data?.runway_basis === "calm" && <p className="conditions-note">{t("airportBoard.windCalm")}</p>}

              {data?.frequencies.length ? (
                <ul className="frequency-list" aria-label={t("airportBoard.frequencies")}>
                  {data.frequencies.slice(0, 10).map((frequency) => (
                    <li key={`${frequency.type}-${frequency.mhz}-${frequency.description}`}>
                      <Radio size={11} aria-hidden="true" />
                      <span>{frequency.type}</span>
                      <span className="frequency-name">{frequency.description}</span>
                      <strong className="mono">{frequency.mhz.toLocaleString(language, { minimumFractionDigits: 3, maximumFractionDigits: 3 })}</strong>
                    </li>
                  ))}
                </ul>
              ) : null}

              {weather?.raw && <p className="raw-report"><span>METAR</span><code>{weather.raw}</code></p>}
              {weather?.taf && <p className="raw-report"><span>TAF</span><code>{weather.taf}</code></p>}

              <p className="conditions-note">
                {[
                  airport.icao, airport.iata, data?.airport.elevation_ft != null ? t("airportBoard.elevation", { height: data.airport.elevation_ft.toLocaleString(language) }) : null,
                ].filter(Boolean).join(", ")}
                {data?.airport.wikipedia && <>, <a href={data.airport.wikipedia} target="_blank" rel="noreferrer">Wikipedia</a></>}
                {airport.website && <>, <a href={airport.website} target="_blank" rel="noreferrer">{t("airportBoard.site")}</a></>}
              </p>
            </div>
          </details>
        </div>
      )}

      <WeatherGuide />

      {delays && delays.length > 0 && delays.map((delay, index) => (
        <div key={`${delay.category}-${index}`} className="delay-alert" role="status">
          <TriangleAlert size={13} aria-hidden="true" />
          <span><strong>{delayHeadline(delay)}</strong>{delay.reason ? <small>{delay.reason.length > 90 ? `${delay.reason.slice(0, 90)}…` : delay.reason}</small> : null}</span>
        </div>
      ))}
      {delays && delays.length === 0 && <p className="delay-clear">{t("airportBoard.delayClear")}</p>}
    </section>
  );
}

interface RowViewProps {
  /** Struck-through original time above the expected one when a flight moved. */
  timeOld?: string | null;
  timeLabel?: string;
  time: string;
  timeTone?: "warn" | "ok";
  timeNote?: string | null;
  code: string;
  place: string;
  ident: string;
  airline?: string | null;
  /** Share of the route flown, 0 to 1. */
  progress?: number | null;
  status: string;
  tone: ScheduleTone;
  aside?: string | null;
  cancelled?: boolean;
  selected: boolean;
  resolving?: boolean;
  onActivate: () => void;
  onPreview: (active: boolean) => void;
}

/** The one row layout of the board: time, destination and flight, status and gate. */
function RowView({ timeOld, timeLabel, time, timeTone, timeNote, code, place, ident, airline, progress, status, tone, aside, cancelled, selected, resolving, onActivate, onPreview }: RowViewProps) {
  const t = useT();
  return (
    <tr className={`board-row ${selected ? "selected" : ""} ${resolving ? "is-resolving" : ""}`}
      onClick={onActivate} onMouseEnter={() => onPreview(true)} onMouseLeave={() => onPreview(false)}>
      <td><div className="board-time" title={timeLabel}>
        {timeOld && <small className="board-time-old mono">{timeOld}<span className="sr-only"> {t("airportBoard.schedule")}</span></small>}
        <strong className={`mono ${timeTone ? `tone-${timeTone}` : ""} ${cancelled ? "is-cancelled" : ""}`}>{time}</strong>
        {timeLabel && <small className="board-time-kind">{timeLabel}</small>}
        {timeNote && <small className="mono">{timeNote}</small>}
      </div></td>
      <td><button type="button" className="board-main" aria-pressed={selected} aria-busy={resolving}
        onFocus={() => onPreview(true)} onBlur={() => onPreview(false)}>
        <span className="board-dest">
          <span className="board-code mono">{code}</span>
          <span className={`board-place ${cancelled ? "is-cancelled" : ""}`}>{place}</span>
        </span>
        <span className="board-ident"><span className="mono">{ident}</span>{airline ? <span className="board-airline">{airline}</span> : null}</span>
        {progress != null && (
          <span className="board-progress" role="img" aria-label={t("airportBoard.progress", { percent: Math.round(progress * 100) })}>
            <span className="board-progress-track"><span style={{ transform: `scaleX(${Math.min(1, Math.max(0, progress))})` }} /></span>
            <span className="mono">{Math.round(progress * 100)}%</span>
          </span>
        )}
      </button></td>
      <td><div className="board-aside">
        <span className={`board-status tone-${tone}`}>{status}</span>
        {aside ? <small className="mono">{aside}</small> : null}
      </div></td>
    </tr>
  );
}

interface BoardRowProps {
  row: BoardFlight;
  mode: FlightMode;
  airport: Airport;
  now: number;
  selected: boolean;
  onSelect: (flight: Flight) => void;
  onPreview?: (flight: Flight | null) => void;
}

const PHASE_TONE: Record<BoardFlight["phase"], ScheduleTone> = {
  parked: "neutral", taxiing: "live", departed: "live", inbound: "neutral", approach: "live", final: "ok", landed: "ok",
};

/** An aircraft seen live around the airport that the schedule page does not list. */
const BoardRow = memo(function BoardRow({ row, mode, airport, now, selected, onSelect, onPreview }: BoardRowProps) {
  useUnits();
  const t = useT();
  const other = mode === "departure" ? row.destination : row.origin;
  const flight = useMemo(() => boardRowToFlight(row, airport, mode), [airport, mode, row]);
  const eta = row.eta && row.phase !== "landed" ? row.eta : null;
  const airline = row.airline_name || [row.registration, row.aircraft_type].filter(Boolean).join(", ");
  const minutes = eta ? minutesUntil(eta, now) : null;
  const motion = row.on_ground ? ((row.velocity ?? 0) >= 2 ? formatSpeed(row.velocity) : "") : formatAltitude(row.baro_altitude);
  return (
    <RowView
      time={eta ? localTime(eta * 1000, airport.timezone) : row.phase === "parked" ? "—" : t("airportBoard.now")}
      timeNote={minutes == null ? null : minutes === 0 ? t("airportBoard.now") : t("airportBoard.inMinutes", { count: minutes })}
      code={other?.iata || other?.icao || "—"}
      place={other ? other.city || other.name || "" : row.route_known ? t("airportBoard.elsewhere") : t("airportBoard.unknownRoute")}
      ident={row.callsign || row.icao24.toUpperCase()}
      airline={airline}
      status={t(`airportBoard.phase.${row.phase}`)}
      tone={PHASE_TONE[row.phase]}
      aside={motion}
      selected={selected}
      onActivate={() => onSelect(flight)}
      onPreview={active => onPreview?.(active ? flight : null)}
    />
  );
});

interface ScheduleRowProps {
  entry: ScheduleEntry;
  mode: FlightMode;
  airport: Airport;
  now: number;
  selected: boolean;
  resolving: boolean;
  onSelect: (flight: Flight) => void;
  onResolve: (entry: ScheduleEntry) => void;
  onPreview?: (flight: Flight | null) => void;
}

/** One FlightAware flight: gate times, gate and status, live progress when the aircraft is in view. */
const ScheduleRow = memo(function ScheduleRow({ entry, mode, airport, now, selected, resolving, onSelect, onResolve, onPreview }: ScheduleRowProps) {
  useUnits();
  const t = useT();
  const { flight, live } = entry;
  const other = mode === "departure" ? flight.destination : flight.origin;
  const selectable = useMemo(() => scheduleEntryToFlight(entry), [entry]);
  const changed = entry.expectedMs != null && entry.scheduledMs != null && Math.abs(entry.delayMinutes) >= 5;
  const gate = mode === "departure" ? flight.gate_orig : flight.gate_dest;
  const terminal = (mode === "departure" ? flight.terminal_orig : flight.terminal_dest)?.replace(/^(T|Terminal)\s*/i, "");
  const airborneArrival = mode === "arrival" && Boolean(live) && live!.on_ground === false;
  const eta = airborneArrival ? entry.liveEtaMs : null;
  const minutes = eta != null ? minutesUntil(eta / 1000, now) : null;
  const shown = entry.expectedMs ?? entry.scheduledMs;
  const actualTime = mode === "departure" ? flight.actual_out : flight.actual_in;
  const estimatedTime = mode === "departure" ? flight.estimated_out ?? flight.estimated_off : flight.estimated_in ?? flight.estimated_on;
  const status = entry.status.startsWith("Delayed ") ? t("airportBoard.delayed", { count: entry.delayMinutes })
    : t(`airportBoard.status.${entry.status}` as TranslationKey);
  return (
    <RowView
      timeLabel={actualTime ? t("airportBoard.actual") : estimatedTime ? t("airportBoard.estimate") : t("airportBoard.schedule")}
      timeOld={changed && entry.scheduledMs != null ? localTime(entry.scheduledMs, airport.timezone) : null}
      time={shown != null ? localTime(shown, airport.timezone) : "—"}
      timeTone={changed ? (entry.delayMinutes > 0 ? "warn" : "ok") : undefined}
      timeNote={minutes == null ? null : minutes === 0 ? t("airportBoard.now") : t("airportBoard.inMinutes", { count: minutes })}
      code={other?.code_iata || other?.code_icao || other?.code || "—"}
      place={other?.city || other?.name || t("airportBoard.unknown")}
      ident={flight.ident_iata || flight.ident || ""}
      airline={flight.airline_name}
      progress={airborneArrival ? entry.progress : null}
      status={status}
      tone={entry.tone}
      aside={[gate ? t("airportBoard.gateAt", { gate }) : null, terminal ? `T${terminal}` : null].filter(Boolean).join(", ") || null}
      cancelled={Boolean(flight.cancelled)}
      selected={selected}
      resolving={resolving}
      onActivate={() => {
        if (resolving) return;
        if (selectable) onSelect(selectable);
        else onResolve(entry);
      }}
      onPreview={active => { if (selectable) onPreview?.(active ? selectable : null); }}
    />
  );
});

interface LiveBoardProps {
  airport: Airport;
  mode: FlightMode;
  selectedIcao24: string | null;
  /** Aircraft on the map, matched to scheduled flights by callsign. */
  liveAircraft?: readonly LiveAircraft[];
  /** Rendered at the right end of the status line (the Live/History switch). */
  onSelect: (flight: Flight) => void;
  onPreview?: (flight: Flight | null) => void;
}

const NO_AIRCRAFT: readonly LiveAircraft[] = [];

/**
 * The airport board: FlightAware's scheduled flights (times, gates, delays)
 * joined to the aircraft seen live, then any live traffic the schedule page
 * does not list, observed by ADS-B around the airport.
 */
export function LiveBoard({ airport, mode, selectedIcao24, liveAircraft = NO_AIRCRAFT, onSelect, onPreview }: LiveBoardProps) {
  const language = useLanguage();
  const t = useT();
  const units = useUnits();
  const now = useNow(15_000);
  const board = useQuery(airportBoardQuery(airport.icao));
  // One AeroAPI page per airport and direction, shared through the CDN for ten minutes.
  const schedule = useQuery({
    queryKey: ["airport-schedule", airport.icao, mode],
    queryFn: ({ signal }) => api.airportSchedule(airport.icao, mode, signal),
    staleTime: 9 * 60_000,
    refetchInterval: 10 * 60_000,
    retry: false,
  });
  // A scheduled flight that is not on the map yet is looked up by callsign
  // (it may be flying anywhere), then by its registration, so every row opens.
  const [resolvingId, setResolvingId] = useState<string | null>(null);
  const [resolveNotice, setResolveNotice] = useState<string | null>(null);
  const resolveToken = useRef(0);
  const resolveScheduled = useCallback(async (entry: ScheduleEntry) => {
    const id = entry.flight.fa_flight_id ?? entry.flight.ident ?? "";
    const token = ++resolveToken.current;
    setResolvingId(id);
    setResolveNotice(null);
    try {
      const flight = await resolveScheduledEntry(entry, api);
      if (token !== resolveToken.current) return;
      if (flight) onSelect(flight);
      else setResolveNotice(t("airportBoard.noAircraftAssigned", { flight: entry.flight.ident_iata || entry.flight.ident || t("airportBoard.thisFlight") }));
    } catch {
      if (token === resolveToken.current) setResolveNotice(t("airportBoard.resolveError"));
    } finally {
      if (token === resolveToken.current) setResolvingId(null);
    }
  }, [onSelect, t]);
  const observed = mode === "departure" ? board.data?.departures ?? [] : board.data?.arrivals ?? [];
  const merged = useMemo(() => {
    const flights = schedule.data?.available ? schedule.data.flights : [];
    if (!flights.length) return null;
    // Board rows already carry the board's phase; map aircraft cover the rest of the sky.
    const candidates = [...(board.data?.departures ?? []), ...(board.data?.arrivals ?? []), ...liveAircraft];
    return mergeSchedule(flights, candidates, mode, airport, now);
  }, [airport, board.data, liveAircraft, mode, now, schedule.data]);
  const rows = merged ? observed.filter((row) => !merged.matchedIcao24.has(row.icao24)) : observed;
  const scheduledCount = merged?.entries.length ?? 0;
  const age = board.data ? relativeAge(board.data.time, now, language) : null;
  // A failed refresh keeps the last board on screen and says it is delayed.
  const delayed = Boolean(board.data && (board.isError || board.data.degraded));
  const summary = [
    scheduledCount ? t("airportBoard.scheduledCount", { count: scheduledCount }) : t(mode === "departure" ? "airportBoard.departureCount" : "airportBoard.arrivalCount", { count: rows.length }),
    scheduledCount && rows.length ? t("airportBoard.alsoLiveCount", { count: rows.length }) : null,
    // "Just now" is the normal case and not worth the room next to the toggle.
    age && age !== t("airportBoard.ageNow") ? age : null,
  ].filter(Boolean).join(", ");

  return (
    <section className="live-board" aria-label={t(mode === "departure" ? "airportBoard.liveDeparture" : "airportBoard.liveArrival")}>
      <div className="live-board-meta">
        <span className={`pulse-dot ${board.isError || delayed ? "warn" : "active"}`} aria-hidden="true" />
        <span className="live-board-meta-text">
          {board.isPending ? t("airportBoard.scanning") : !board.data ? t("airportBoard.unavailable") : summary}
        </span>
        {delayed && <span className="meta-flag" title={t("airportBoard.limitedHint")}>{t("airportBoard.limited")}</span>}
        {board.isFetching && !board.isPending && <span className="list-spinner" aria-hidden="true" />}
      </div>

      <p className="board-clock-note">{t("airportBoard.clock", { airport: airport.iata || airport.icao, offset: utcOffsetLabel(now, airport.timezone) })}</p>
      <div className="live-board-rows" aria-busy={board.isFetching}>
        {resolveNotice && <p className="board-resolve-notice" role="status">{resolveNotice}</p>}
        {/* Placeholders only while there is nothing real to show: scheduled
            flights that arrive first must not sit below five empty rows. */}
        {board.isPending && !merged?.entries.length && Array.from({ length: 5 }, (_, index) => <div key={index} className="board-row skeleton" aria-hidden="true" />)}
        {board.isError && !board.data && (
          <div className="message-state compact">
            <h3>{t("airportBoard.unavailable")}</h3>
            <p>{readableApiError(board.error)}</p>
            <button type="button" className="secondary-button" onClick={() => board.refetch()}>{t("airportBoard.retry")}</button>
          </div>
        )}
        {merged && merged.entries.length > 0 && (
          <table className="board-table">
            <caption><h3 className="board-section">{t(mode === "departure" ? "airportBoard.scheduledDeparture" : "airportBoard.scheduledArrival")}</h3></caption>
            <tbody>{merged.entries.map((entry) => (
              <ScheduleRow key={entry.flight.fa_flight_id ?? entry.flight.ident ?? ""} entry={entry} mode={mode} airport={airport} now={now} selected={entry.live?.icao24 === selectedIcao24} resolving={resolvingId === (entry.flight.fa_flight_id ?? entry.flight.ident ?? "")} onSelect={onSelect} onResolve={resolveScheduled} onPreview={onPreview} />
            ))}</tbody>
          </table>
        )}
        {board.data && rows.length === 0 && !scheduledCount && (
          <div className="message-state compact">
            {mode === "departure" ? <PlaneTakeoff size={22} aria-hidden="true" /> : <PlaneLanding size={22} aria-hidden="true" />}
            <h3>{t(mode === "departure" ? "airportBoard.emptyDeparture" : "airportBoard.emptyArrival")}</h3>
            <p>{mode === "departure"
              ? t("airportBoard.emptyDepartureHelp")
              : t("airportBoard.emptyArrivalHelp", { distance: distanceText(board.data.radius_nm * 1.852, units) })}</p>
          </div>
        )}
        {rows.length > 0 && <table className="board-table">
          <caption className={scheduledCount ? undefined : "sr-only"}>
            <h3 className="board-section">{t(scheduledCount ? "airportBoard.alsoLive" : mode === "departure" ? "airportBoard.liveDeparture" : "airportBoard.liveArrival")}</h3>
          </caption>
          <tbody>{rows.map((row) => (
            <BoardRow key={row.icao24} row={row} mode={mode} airport={airport} now={now} selected={row.icao24 === selectedIcao24} onSelect={onSelect} onPreview={onPreview} />
          ))}</tbody>
        </table>}
      </div>

    </section>
  );
}
