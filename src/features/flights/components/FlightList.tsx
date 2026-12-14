import type { AircraftGroup } from "../../map/mapFilters";
import { memo, useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { listEmptyMessage } from "../../map/liveStatus";
import { ArrowDownUp, Filter, Plane, Search, TrendDown, TrendUp, TriangleAlert } from "../../../shared/components/icons";
import { usePersistentState } from "../../../shared/hooks/usePersistentState";
import type { Flight } from "../../../shared/types";
import { bearingDeg, compassPoint, callsignsForFlightNumber, distanceKm, flightNumberForCallsign, emergencyInfo, flightId, formatAltitude, formatSpeed, formatTime, routeLabel, statusLabel, verticalTrend } from "../../../shared/utils";
import { useNowSeconds } from "../../map/aircraftMotion";
import { positionAge, positionAgeLabel } from "../flightTelemetry";
import { distanceText, useUnits } from "../../../shared/units";
import { useT } from "../../../shared/i18n";
import { viewStats } from "../viewStats";
import { aircraftModel } from "../../../shared/aircraftIdentity";

/** Cards rendered per step: a zoomed-out map can hold thousands of aircraft. */
const PAGE_SIZE = 100;

type StatusFilter = "all" | "airborne" | "on_ground" | "completed";
type SortOrder = "time_desc" | "time_asc" | "airline_asc" | "distance_asc" | "altitude_desc" | "speed_desc";

interface FlightListProps {
  flights: Flight[];
  onFilterGroup?: (group: AircraftGroup) => void;
  /** "live" lists aircraft in the map view; "airport" lists recorded movements. */
  variant?: "live" | "airport";
  selectedFlight: Flight | null;
  loading: boolean;
  errorMessage?: string;
  notice?: string;
  hasSearched: boolean;
  onSelect: (flight: Flight) => void;
  onPreview?: (flight: Flight | null) => void;
  onRetry: () => void;
  /** Map centre for the "Nearest" sort; live positions are measured from it. */
  referencePoint?: [number, number] | null;
  /** The reference point is the visitor's own position: nearest first. */
  fromYou?: boolean;
  /** Live variant: what to say when no aircraft are listed, when the cause is known. */
  emptyMessage?: string;
}

interface FlightCardProps {
  flight: Flight;
  selected: boolean;
  onSelect: (flight: Flight) => void;
  onPreview?: (flight: Flight | null) => void;
  now?: number;
  /** Where distance and direction are measured from; set only when the board is sorted by distance. */
  from?: [number, number] | null;
  fromYou?: boolean;
}

function ViewSummary({ flights, onFilterGroup }: Pick<FlightListProps, "flights" | "onFilterGroup">) {
  useUnits();
  const t = useT();
  const stats = useMemo(() => viewStats(flights), [flights]);
  const ranking = (items: typeof stats.airlines, kind: AircraftGroup["kind"]) => items.map((item, index) => (
    <span key={item.key}>{index > 0 && ", "}{onFilterGroup
      ? <button type="button" className="text-button" onClick={() => onFilterGroup({ kind, key: item.key, name: item.name })}>{item.name} {item.count}</button>
      : `${item.name} ${item.count}`}</span>
  ));
  return (
    <details className="view-summary">
      <summary>{t("list.summary", { count: stats.total })}</summary>
      <dl>
        <div><dt>{t("list.airborne")}</dt><dd className="mono">{stats.airborne}</dd></div>
        <div><dt>{t("list.onGround")}</dt><dd className="mono">{stats.onGround}</dd></div>
        <div><dt>{t("list.meanAltitude")}</dt><dd className="mono">{stats.meanAltitude != null ? formatAltitude(stats.meanAltitude) : "—"}</dd></div>
        {stats.airlines.length > 0 && <div><dt>{t("list.topOperators")}</dt><dd>{ranking(stats.airlines, "airline")}</dd></div>}
        {stats.types.length > 0 && <div><dt>{t("list.topTypes")}</dt><dd>{ranking(stats.types, "type")}</dd></div>}
      </dl>
    </details>
  );
}

const FlightCard = memo(function FlightCard({ flight, selected, onSelect, onPreview, now, from, fromYou }: FlightCardProps) {
  useUnits();
  const t = useT();
  const where = from && flight.latitude != null && flight.longitude != null
    ? `${distanceText(distanceKm(from, [flight.latitude, flight.longitude]))} ${compassPoint(bearingDeg(from, [flight.latitude, flight.longitude]))}`
    : null;
  const age = now == null ? null : positionAge(flight, now);
  const freshness = age == null ? "unknown" : age > 60 ? "delayed" : "recent";
  const status = statusLabel(flight.status, flight.on_ground);
  const time = flight.primary_time ?? flight.first_seen ?? flight.last_seen;
  const emergency = emergencyInfo(flight);
  const trend = flight.on_ground ? null : verticalTrend(flight.vertical_rate);
  const airframe = [flight.registration_source === "schedule" ? null : flight.registration, flight.data_source === "live-nearby" ? null : flight.aircraft_type].filter(Boolean).join(", ");
  const operator = flight.airline_name || airframe || "Unidentified operator";
  const flightNumber = flightNumberForCallsign(flight.callsign);
  const model = flight.data_source === "live-nearby" ? aircraftModel(flight.aircraft_type) : null;
  const statusKey = flight.status || (flight.on_ground === true ? "on_ground" : flight.on_ground === false ? "airborne" : "unknown");
  return (
    <button
      type="button"
      className={`flight-card ${selected ? "selected" : ""} ${emergency ? "is-emergency" : ""}`}
      onClick={() => onSelect(flight)}
      onMouseEnter={() => onPreview?.(flight)}
      onMouseLeave={() => onPreview?.(null)}
      onFocus={() => onPreview?.(flight)}
      onBlur={() => onPreview?.(null)}
      aria-pressed={selected}
    >
      <span className="flight-card-main">
        <span className="flight-identity">
          <span className="callsign-row">
            <span className={`status-dot status-${statusKey} ${now != null ? `freshness-${freshness}` : ""}`} aria-hidden="true" />
            <span className="callsign mono">{flight.callsign || flight.icao24.toUpperCase()}</span>
            {flightNumber && <span className="flight-number mono" title="Flight number on tickets">{flightNumber}</span>}
          </span>
          <span className="airline">{operator}{flight.airline_name && airframe ? <span className="row-airframe">, {airframe}</span> : null}</span>
        </span>
        <span className="route mono">
          {flight.data_source === "live-nearby" ? flight.aircraft_type || "" : routeLabel(flight)}
          {/* The hover preview names the model; the list gives it to keyboard and screen-reader users. */}
          {model && <span className="sr-only"> {model}</span>}
        </span>
        <span className="flight-meta">
          {emergency
            ? <span className="flight-emergency"><TriangleAlert size={11} aria-hidden="true" /> {emergency.code}: {emergency.label}</span>
            : <span className={`flight-status-label status-text-${statusKey}`}>{status}</span>}
          {now != null && (age == null || age > 60) && <span className={`flight-position-age freshness-${freshness}`} title="Age of the last received coordinates; Airborne describes the last reported state">{positionAgeLabel(age)}</span>}
          {where && <span className="flight-bearing mono" title={t(fromYou ? "list.fromYou" : "list.fromCentre")}>{where}</span>}
          {time != null && <span className="flight-time">{formatTime(time)} UTC</span>}
          <span className="flight-measures">
            <span className="flight-altitude">{formatAltitude(flight.baro_altitude ?? flight.geo_altitude)}</span>
            <span className="flight-trend">
              {trend === "climbing" && <TrendUp size={11} className="trend trend-up" aria-label="Climbing" />}
              {trend === "descending" && <TrendDown size={11} className="trend trend-down" aria-label="Descending" />}
            </span>
            <span className="flight-speed">{formatSpeed(flight.velocity)}</span>
          </span>
        </span>
      </span>
      <Plane className="flight-plane" size={17} aria-hidden="true" />
    </button>
  );
});

export function FlightList({
  flights,
  onFilterGroup,
  variant = "airport",
  selectedFlight,
  loading,
  errorMessage,
  notice,
  hasSearched,
  onSelect,
  onPreview,
  onRetry,
  referencePoint: liveReferencePoint = null,
  fromYou = false,
  emptyMessage,
}: FlightListProps) {
  // Following an aircraft moves the camera continuously. While a pointer or the keyboard is on
  // the list, keep the distance order it was pressed with: a row that slides away between
  // press and release would otherwise hand the click to another aircraft (issue #31).
  const [frozenReference, setFrozenReference] = useState<[number, number] | null>(null);
  // A visitor explicitly selecting Above me is choosing a new reference point.
  const referencePoint = fromYou ? liveReferencePoint : frozenReference ?? liveReferencePoint;
  const freezeOrder = () => {
    if (!fromYou && liveReferencePoint) setFrozenReference(current => current ?? liveReferencePoint);
  };
  const releaseOrder = () => setFrozenReference(null);
  const t = useT();
  const [query, setQuery] = useState("");
  const live = variant === "live";
  const now = useNowSeconds(live);
  const [status, setStatus] = usePersistentState<StatusFilter>("skytrace-list-status", "all");
  // Recorded movements read best by time; aircraft in view by distance.
  const [chosenSort, setSort] = usePersistentState<SortOrder>(live ? "skytrace-list-sort-live" : "skytrace-list-sort", live ? "distance_asc" : "time_desc");
  const sort: SortOrder = fromYou ? "distance_asc" : chosenSort;

  const visibleFlights = useMemo(() => {
    const terms = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
    const flightNumbers = terms.map(callsignsForFlightNumber);
    const filtered = flights.filter((flight) => {
      const actualStatus = flight.status || (flight.on_ground === true ? "on_ground" : flight.on_ground === false ? "airborne" : "unknown");
      if (status !== "all" && actualStatus !== status) return false;
      if (terms.length === 0) return true;
      const searchable = [
        flight.callsign,
        flight.icao24,
        flight.airline_name,
        flight.departure_airport,
        flight.arrival_airport,
        flight.departure_airport_name,
        flight.arrival_airport_name,
        flight.registration,
        flight.aircraft_type,
        flight.aircraft_description,
      ].filter(Boolean).join(" ").toLowerCase();
      const callsign = (flight.callsign || "").toLowerCase();
      return terms.every((term, index) => searchable.includes(term) || flightNumbers[index].some((form) => callsign.startsWith(form)));
    });

    const distance = (flight: Flight) => referencePoint && flight.latitude != null && flight.longitude != null
      ? distanceKm(referencePoint, [flight.latitude, flight.longitude])
      : Number.POSITIVE_INFINITY;
    const ranked = filtered.map(flight => ({
      flight,
      emergency: Number(Boolean(emergencyInfo(flight))),
      distance: sort === "distance_asc" ? distance(flight) : 0,
    }));
    return ranked.sort((first, second) => {
      // An aircraft declaring an emergency always leads the board.
      const urgency = second.emergency - first.emergency;
      if (urgency) return urgency;
      if (sort === "distance_asc") return first.distance - second.distance;
      const a = first.flight;
      const b = second.flight;
      if (sort === "altitude_desc" || sort === "speed_desc") {
        const metric = (flight: Flight) => sort === "altitude_desc"
          ? flight.baro_altitude ?? flight.geo_altitude
          : flight.velocity;
        const aValue = metric(a);
        const bValue = metric(b);
        const aKnown = aValue != null && Number.isFinite(aValue);
        const bKnown = bValue != null && Number.isFinite(bValue);
        if (!aKnown || !bKnown) return Number(bKnown) - Number(aKnown);
        return bValue - aValue;
      }
      if (sort === "airline_asc") return (a.airline_name || "").localeCompare(b.airline_name || "");
      const aTime = a.primary_time ?? a.first_seen ?? a.last_seen ?? 0;
      const bTime = b.primary_time ?? b.first_seen ?? b.last_seen ?? 0;
      return sort === "time_asc" ? aTime - bTime : bTime - aTime;
    }).map(entry => entry.flight);
  }, [flights, query, referencePoint, sort, status]);

  const filtersActive = query.trim() !== "" || status !== "all";

  // Render the board in pages and grow it as the visitor scrolls near the end.
  const [limit, setLimit] = useState(PAGE_SIZE);
  useEffect(() => { setLimit(PAGE_SIZE); }, [query, sort, status, variant]);
  const moreRef = useRef<HTMLButtonElement>(null);
  const hasMore = visibleFlights.length > limit;
  useEffect(() => {
    const sentinel = moreRef.current;
    if (!hasMore || !sentinel || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting)) setLimit((current) => current + PAGE_SIZE);
    // The viewport root also respects the clipping of whichever ancestor scrolls.
    }, { threshold: 0 });
    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [hasMore, limit]);

  // ↑/↓ (and Home/End) move between flight cards, like a native list.
  function moveFocus(event: KeyboardEvent<HTMLDivElement>) {
    if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)) return;
    const cards = [...event.currentTarget.querySelectorAll<HTMLButtonElement>(".flight-card")];
    const index = cards.indexOf(document.activeElement as HTMLButtonElement);
    if (index < 0 || !cards.length) return;
    event.preventDefault();
    const next = event.key === "Home" ? 0
      : event.key === "End" ? cards.length - 1
      : Math.min(cards.length - 1, Math.max(0, index + (event.key === "ArrowDown" ? 1 : -1)));
    cards[next].focus();
  }
  function clearFilters() {
    setQuery("");
    setStatus("all");
  }

  return (
    <section className="flight-list-section" aria-label={t("list.aria")}>
      <div className="list-toolbar">
        <label className="compact-search">
          <Search size={15} aria-hidden="true" />
          <span className="sr-only">{t("list.filterLabel")}</span>
          <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder={t("list.filterPlaceholder")} title="Search callsign, airline, registration, aircraft type or route; combine terms to narrow results" />
        </label>
        <label className="select-control" title="Filter by status">
          <Filter size={14} aria-hidden="true" />
          <span className="sr-only">{t("list.statusLabel")}</span>
          <select value={status} onChange={(event) => setStatus(event.target.value as StatusFilter)}>
            <option value="all">{t("list.allStatus")}</option>
            <option value="airborne">{t("status.airborne")}</option>
            <option value="on_ground">{t("status.onGround")}</option>
            <option value="completed">{t("status.completed")}</option>
          </select>
        </label>
        <label className="select-control" title={t("list.sortTitle")}>
          <ArrowDownUp size={14} aria-hidden="true" />
          <span className="sr-only">{t("list.sortLabel")}</span>
          <select value={sort} disabled={fromYou} onChange={(event) => setSort(event.target.value as SortOrder)}>
            {!live && <option value="time_desc">{t("list.sortLatest")}</option>}
            {!live && <option value="time_asc">{t("list.sortEarliest")}</option>}
            <option value="airline_asc">{t("list.sortAirline")}</option>
            <option value="distance_asc" disabled={!referencePoint}>{t("list.sortNearest")}</option>
            <option value="altitude_desc">{t("list.sortHighest")}</option>
            <option value="speed_desc">{t("list.sortFastest")}</option>
          </select>
        </label>
      </div>

      {notice && <div className="data-notice-inline" role="status">{notice}</div>}
      {filtersActive && flights.length > 0 && (
        <div className="list-filter-count" role="status">
          <span className="mono">{t("list.shown", { shown: visibleFlights.length, total: flights.length })}</span>
          <button type="button" onClick={clearFilters}>{t("list.clear")}</button>
        </div>
      )}

      {live && flights.length > 0 && <ViewSummary flights={flights} onFilterGroup={onFilterGroup} />}
      <div className="flight-list" aria-busy={loading} onKeyDown={moveFocus}
        onPointerEnter={(event) => { if (event.pointerType === "mouse") freezeOrder(); }}
        onPointerLeave={(event) => { if (event.pointerType === "mouse") releaseOrder(); }}
        onPointerDown={freezeOrder}
        onPointerUp={(event) => { if (event.pointerType !== "mouse") window.setTimeout(releaseOrder, 400); }}
        onPointerCancel={releaseOrder}
        onFocus={freezeOrder}
        onBlur={(event) => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) releaseOrder(); }}>
        {loading && flights.length === 0 && <div className="movement-loading" role="status">
          <span className="movement-loading-radar" aria-hidden="true"><span /></span>
          <div><strong>{t("list.loadingMovements")}</strong><span>{t("list.loadingMovementsBody")}</span></div>
        </div>}
        {loading && flights.length > 0 && <div className="list-refreshing" role="status"><span /> {t("list.refreshing")}</div>}
        {!loading && errorMessage && (
          <div className="message-state error-state">
            <span className="message-icon">!</span>
            <h3>{flights.length ? t("list.refreshFailed") : t("list.unavailable")}</h3>
            <p>{errorMessage}</p>
            <button type="button" className="secondary-button" onClick={onRetry}>{t("airportBoard.retry")}</button>
          </div>
        )}
        {!loading && !errorMessage && hasSearched && flights.length === 0 && (
          <div className="message-state">
            <Plane size={26} aria-hidden="true" />
            <h3>{t(live ? (emptyMessage ? "list.noLive" : "list.noAircraft") : notice ? "list.historyUnavailable" : "list.noMovements")}</h3>
            {/* The notice itself is already shown above the list; say what to do instead of repeating it. */}
            <p>{live ? emptyMessage ?? listEmptyMessage(null) : notice ? t("list.retryLive") : t("list.emptyHistory")}</p>
            {notice && <button type="button" className="secondary-button" onClick={onRetry}>{t("airportBoard.retry")}</button>}
          </div>
        )}
        {!loading && !errorMessage && flights.length > 0 && visibleFlights.length === 0 && (
          <div className="message-state compact">
            <h3>{t("list.noMatches")}</h3>
            <p>{t("list.noMatchesHint")}</p>
            <button type="button" className="secondary-button" onClick={clearFilters}>{t("list.clearFilters")}</button>
          </div>
        )}
        {!loading && !errorMessage && !hasSearched && (
          <div className="message-state">
            <h3>{t("list.noAirport")}</h3>
            <p>{t("list.noAirportBody")}</p>
          </div>
        )}
        {visibleFlights.slice(0, limit).map((flight) => (
          <FlightCard
            key={flightId(flight)}
            flight={flight}
            now={live ? now : undefined}
            selected={selectedFlight ? flightId(selectedFlight) === flightId(flight) : false}
            onSelect={onSelect}
            onPreview={onPreview}
            from={live && sort === "distance_asc" ? referencePoint : null}
            fromYou={fromYou}
          />
        ))}
        {hasMore && (
          <button type="button" ref={moreRef} className="list-more" onClick={() => setLimit((current) => current + PAGE_SIZE)}>
            {t("list.showMore", { count: visibleFlights.length - limit })}
          </button>
        )}
      </div>
    </section>
  );
}
