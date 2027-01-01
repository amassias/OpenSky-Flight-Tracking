import { LiveValue } from "../../../shared/components/LiveValue";
import { useNowSeconds } from "../../map/aircraftMotion";
import { useMediaQuery } from "../../../shared/hooks/useMediaQuery";
import { Suspense, lazy, useEffect, useMemo, useRef, useState, type PointerEvent, type ReactNode } from "react";
import { motion, useDragControls } from "motion/react";
import { LEAVE, PANEL_SPRING, SHEET_SPRING } from "../../../shared/springs";
import { Bookmark } from "../../../shared/components/customIcons";
import { ChevronDown, Copy, Maximize2, Minimize2, Plane, Share2, TrendDown, TrendUp, TriangleAlert, X } from "../../../shared/components/icons";
import type { AircraftPhoto } from "../../../shared/api";
import type { Airport, Flight, TrackResponse } from "../../../shared/types";
import { bearingDeg, compassPoint, contradictsRoute, distanceKm, emergencyInfo, flightNumberForCallsign, formatAltitude, formatDuration, formatSpeed, routeProgress, statusLabel, verticalTrend } from "../../../shared/utils";
import { distanceText, useUnits, verticalRateText } from "../../../shared/units";
import { PositionObservation } from "../../../shared/components/PositionObservation";
import { translate, useT } from "../../../shared/i18n";
import { hasAirframeRecord } from "../airframe";
import { useAirframeHistory } from "../hooks/useAirframeHistory";
import { operationsMatchFlight, publishedLanding } from "../flightEvents";
import { AircraftCabin } from "./AircraftCabin";
import { aircraftModel } from "../../../shared/aircraftIdentity";
import { hasExportableTrace, traceFileName, traceToCsv, traceToGpx, type TraceFormat } from "../traceExport";

interface FlightDetailsProps {
  flight: Flight;
  track?: TrackResponse;
  trackLoading: boolean;
  trackError?: string;
  routeLoading?: boolean;
  routeError?: string;
  photo?: AircraftPhoto | null;
  photoLoading?: boolean;
  photoError?: boolean;
  /** Known airports by ICAO code, used to show IATA codes and city names. */
  airports?: ReadonlyMap<string, Airport>;
  onRetryTrack: () => void;
  onClose: () => void;
  backLabel?: string;
  onBack?: () => void;
  expanded?: boolean;
  onToggleExpanded?: () => void;
  onShare: () => void;
  replayTime?: number;
  onShareReplay?: (flight: Flight, episodeTime: number, instant: number) => void;
  /** Whether this airframe is on the visitor's watchlist. */
  watched?: boolean;
  onToggleWatch?: () => void;
  /** Limits the map and the list to one operator. */
  onFilterOperator?: (operator: string) => void;
  /** The visitor's position, when shared, for "distance from you". */
  observer?: [number, number] | null;
}

// Loaded on demand to stay out of the initial bundle.
const AirframeHistory = lazy(() => import("./AirframeHistory").then(module => ({ default: module.AirframeHistory })));
const AltitudeChart = lazy(() => import("./AltitudeChart").then(module => ({ default: module.AltitudeChart })));
const FlightEvents = lazy(() => import("./FlightEvents").then(module => ({ default: module.FlightEvents })));
const ReplayControls = lazy(() => import("./ReplayControls").then(module => ({ default: module.ReplayControls })));
const LiveSun = lazy(() => import("../../trip/LiveSun"));
const ArrivalWeather = lazy(() => import("../../airports/components/ArrivalWeather"));

const TRACE_SOURCES: Record<string, { name: string; url: string }> = {
  "theairtraffic.com": { name: "TheAirTraffic", url: "https://theairtraffic.com/" },
  "adsb.lol": { name: "ADSB.lol", url: "https://adsb.lol/" },
  "opensky": { name: "OpenSky Network", url: "https://opensky-network.org/" },
};

const profileValue = (value?: string | number | null, fallback = "—") => value == null || value === "" ? fallback : String(value);
const formatFeet = (value?: number | null) => value == null || !Number.isFinite(value) ? "—" : `${Math.round(value).toLocaleString("en-US")} ft`;

function formatOperationalTime(value?: string | null) {
  if (!value) return "—";
  const timestamp = new Date(value);
  if (Number.isNaN(timestamp.getTime())) return value;
  return new Intl.DateTimeFormat(translate("format.locale"), { timeZone: "UTC", day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit", hour12: false }).format(timestamp) + "Z";
}

/** The first and last radio sightings are not departure or arrival times. */
function gateTime(actual?: string | null, estimated?: string | null, scheduled?: string | null) {
  const value = actual || estimated || scheduled;
  if (!value || !/(?:Z|[+-]\d{2}:?\d{2})$/i.test(value) || !Number.isFinite(Date.parse(value))) return;
  const time = new Date(value).toISOString().slice(11, 16);
  return translate(actual ? "route.clockActual" : estimated ? "route.clockEstimated" : "route.clockScheduled", { time });
}

function formatDelay(value?: number | null) {
  if (value == null || !Number.isFinite(value)) return "—";
  const minutes = Math.round(value / 60);
  if (minutes === 0) return translate("panel.onTime");
  return `${minutes > 0 ? "+" : "−"}${Math.abs(minutes)} min`;
}

/** Name an airport the way a board would: "Paris", not "Paris Charles de Gaulle Airport". */
function shortAirportName(name?: string | null, fallback = translate("status.unknown")) {
  if (!name) return fallback;
  return name.replace(/\s*\([A-Z]{3}\).*$/, "").replace(/\b(international|intl\.?|airport|aeroporto|aéroport|flughafen)\b/gi, "").replace(/\s{2,}/g, " ").replace(/\s+\)/g, ")").trim() || name;
}

function RouteEndpoint({ role, icao, iata, name, time, align }: { role: string; icao?: string | null; iata?: string | null; name?: string | null; time?: string; align: "start" | "end" }) {
  const code = iata || icao || "—";
  const place = name;
  return (
    <div className={`route-point route-point-${align}`}>
      <small>{role}</small>
      <strong className="mono">{code}</strong>
      <span title={name ?? undefined}>{shortAirportName(place)}</span>
      {time && <time className="mono">{time}</time>}
    </div>
  );
}

/**
 * Progress along the route. The bar stays empty until the route is settled
 * (origin, destination and their coordinates), appears in place with a fade
 * rather than sliding in from an interim value, and only then animates changes.
 */
function RouteProgressBar({ progress, pending }: { progress: number | null; pending: boolean }) {
  const [shown, setShown] = useState<number | null>(null);
  const [moving, setMoving] = useState(false);
  useEffect(() => {
    if (!pending && progress != null) setShown(Math.min(100, Math.max(0, progress)));
  }, [pending, progress]);
  const visible = shown != null;
  useEffect(() => {
    if (!visible) return;
    const frame = requestAnimationFrame(() => setMoving(true));
    return () => cancelAnimationFrame(frame);
  }, [visible]);
  return (
    <div className={`route-progress ${visible ? "is-ready" : ""} ${moving ? "is-moving" : ""}`} role="img" aria-label={shown != null ? translate("panel.progressAria", { percent: Math.round(shown) }) : translate("panel.progressUnknown")}>
      <span className="route-progress-track"><span className="route-progress-fill" style={{ transform: `scaleX(${(shown ?? 0) / 100})` }} /></span>
      {shown != null && <span className="route-progress-plane" style={{ left: `${shown}%` }}><Plane size={14} /></span>}
    </div>
  );
}

function downloadTrace(track: TrackResponse | undefined, name: string, format: TraceFormat) {
  const body = format === "gpx" ? traceToGpx(track, name) : traceToCsv(track);
  const url = URL.createObjectURL(new Blob([body], { type: format === "gpx" ? "application/gpx+xml" : "text/csv" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = traceFileName(name, format);
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Everything that leaves the page from this flight, behind one button. */
function ShareMenu({ onLink, onImage }: { onLink: () => void; onImage: () => void }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const outside = (event: Event) => { if (!root.current?.contains(event.target as Node)) setOpen(false); };
    // Escape closes the menu before the panel under it.
    const escape = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.stopPropagation();
      setOpen(false);
      root.current?.querySelector("button")?.focus();
    };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", escape, true);
    return () => { document.removeEventListener("pointerdown", outside); document.removeEventListener("keydown", escape, true); };
  }, [open]);
  const choose = (action: () => void) => () => {
    root.current?.querySelector("button")?.focus();
    setOpen(false);
    action();
  };
  return (
    <div className="share-menu" ref={root}>
      <button type="button" className="icon-button" aria-expanded={open} onClick={() => setOpen(!open)} aria-label={t("panel.share")} title={t("panel.share")}><Share2 size={16} /></button>
      {open && <div className="share-menu-list">
        <button type="button" onClick={choose(onLink)}>{t("panel.copyLink")}</button>
        <button type="button" onClick={choose(onImage)}>{t("share.image")}</button>
      </div>}
    </div>
  );
}

/** The time to the published landing, which runs down by itself; without one, the estimate from the present speed. */
function TimeLeft({ landsAt, estimate, follows }: { landsAt: number | null; estimate?: number | null; follows?: boolean }) {
  const seconds = (landsAt ?? 0) - useNowSeconds();
  const time = formatDuration(seconds > 0 ? seconds : estimate);
  return time ? <>{translate(follows ? "panel.about" : "panel.timeLeft", { time })}</> : null;
}

/** The airframe hex as a button that puts it on the clipboard. */
function CopyHex({ icao24 }: { icao24: string }) {
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const timer = window.setTimeout(() => setCopied(false), 1500);
    return () => window.clearTimeout(timer);
  }, [copied]);
  const hex = icao24.toUpperCase();
  return (
    <button type="button" className="copy-value mono" title={translate("panel.copyHexTitle")} aria-label={translate("panel.copyHex", { hex })}
      onClick={() => { void navigator.clipboard?.writeText(hex).then(() => setCopied(true), () => undefined); }}>
      <Copy size={11} aria-hidden="true" /> {copied ? translate("panel.copied") : hex}
    </button>
  );
}

/** This flight's own tracking page; the site's home page only when the callsign is unusable. */
function flightawareUrl(callsign?: string | null): string {
  const ident = callsign?.trim().toUpperCase() ?? "";
  return /^[A-Z0-9]{3,8}$/.test(ident) ? `https://www.flightaware.com/live/flight/${ident}` : "https://www.flightaware.com/";
}

/** The same aircraft on other trackers, for cross-checking a route or a gap in coverage. */
function externalTrackers(flight: Flight) {
  const hex = flight.icao24.toLowerCase();
  const callsign = flight.callsign?.trim();
  const registration = flight.registration_source === "schedule" ? null : flight.registration?.trim();
  return [
    { label: "ADS-B Exchange", href: `https://globe.adsbexchange.com/?icao=${encodeURIComponent(hex)}` },
    { label: "adsb.lol", href: `https://adsb.lol/?icao=${encodeURIComponent(hex)}` },
    callsign && /^[A-Z0-9]{2,8}$/i.test(callsign) && callsign.toUpperCase() !== hex.toUpperCase()
      ? { label: "FlightAware", href: `https://www.flightaware.com/live/flight/${encodeURIComponent(callsign.toUpperCase())}` } : null,
    registration ? { label: "Flightradar24", href: `https://www.flightradar24.com/data/aircraft/${encodeURIComponent(registration.toLowerCase())}` } : null,
  ].filter((link): link is { label: string; href: string } => link !== null);
}

function Section({ title, aside, open = false, children }: { title: string; aside?: ReactNode; open?: boolean; children: ReactNode }) {
  return (
    <details className="panel-section" open={open}>
      <summary>
        <span>{title}</span>
        {aside && <small className="mono">{aside}</small>}
        <ChevronDown size={14} className="panel-section-chevron" aria-hidden="true" />
      </summary>
      <div className="panel-section-body">{children}</div>
    </details>
  );
}

export function FlightDetails({ flight: liveFlight, track, trackLoading, trackError, routeLoading = false, photo, photoLoading = false, photoError = false, airports, onRetryTrack, onClose, onBack, expanded = false, onToggleExpanded, backLabel = "Back to traffic", onShare, replayTime, onShareReplay, watched = false, onToggleWatch, onFilterOperator, observer = null }: FlightDetailsProps) {
  useUnits();
  const flightNumber = flightNumberForCallsign(liveFlight.callsign);
  const aircraftPosition: [number, number] | null = liveFlight.latitude != null && liveFlight.longitude != null ? [liveFlight.latitude, liveFlight.longitude] : null;
  const fromYou = observer && aircraftPosition
    ? `${distanceText(distanceKm(observer, aircraftPosition))} ${compassPoint(bearingDeg(observer, aircraftPosition))}`
    : null;
  // The registry fills what the live feed did not say, such as the tail and
  // type of an airframe opened from a registration search.
  const airframe = useAirframeHistory(liveFlight.icao24).data;
  const flight = useMemo(() => {
    if (!airframe) return { ...liveFlight, aircraft_description: liveFlight.aircraft_description || aircraftModel(liveFlight.aircraft_type) };
    const facts = airframe.airframe;
    const registry = airframe.registry;
    const tail = liveFlight.registration_source === "schedule" ? null : liveFlight.registration;
    return {
      ...liveFlight,
      registration: tail ?? airframe.registration ?? liveFlight.registration,
      registration_source: tail ? liveFlight.registration_source : airframe.registration ? "adsb" as const : liveFlight.registration_source,
      aircraft_type: liveFlight.aircraft_type ?? facts.type_code ?? registry?.type_code ?? null,
      aircraft_description: liveFlight.aircraft_description ?? ([facts.manufacturer, facts.model].filter(Boolean).join(" ") || registry?.type) ?? null,
      aircraft_owner: liveFlight.aircraft_owner ?? registry?.owner ?? null,
      aircraft_year: liveFlight.aircraft_year ?? facts.built ?? null,
      // A bare hex code reads better as the tail once the registry knows it.
      callsign: liveFlight.callsign && liveFlight.callsign.toUpperCase() !== liveFlight.icao24.toUpperCase() ? liveFlight.callsign : airframe.registration ?? liveFlight.callsign,
    };
  }, [airframe, liveFlight]);
  const path = useMemo(() => track?.track.path ?? [], [track]);
  const hasTrackAltitude = path.some(point => point[3] != null && Number.isFinite(point[3]));
  const shareImage = async () => {
    try {
      const { shareCardBlob, shareCardContent } = await import("../shareCard");
      const blob = await shareCardBlob(shareCardContent(flight, path));
      const name = `${(flight.callsign?.trim() || flight.icao24).toLowerCase()}-skytrace.png`;
      const file = new File([blob], name, { type: "image/png" });
      if (navigator.canShare?.({ files: [file] })) { await navigator.share({ files: [file], title: flight.callsign?.trim() || flight.icao24 }); return; }
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url; link.download = name; link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (error) {
      if ((error as Error).name !== "AbortError") console.warn("Share image failed", error);
    }
  };
  const traceSource = TRACE_SOURCES[track?.track.source ?? ""];
  const partialTraceLabel = track?.track.source === "skytrace-history" ? "trace.partialHistory"
    : track?.track.source === "this-browser" ? "trace.partialBrowser"
    : track?.track.trace_kind === "recent" ? "trace.partial" : null;
  const airframeHistory = useAirframeHistory(flight.icao24);
  // An aircraft in the air cannot be on a leg that has already arrived: that
  // record is the previous flight under the same callsign, so leave it out.
  const operations = flight.data_source === "scheduled" || operationsMatchFlight(flight) ? flight.flightaware : null;
  const emergency = emergencyInfo(flight);
  const statusKey = flight.status || (flight.on_ground === true ? "on_ground" : flight.on_ground === false ? "airborne" : "unknown");
  const trend = flight.on_ground ? null : verticalTrend(flight.vertical_rate);
  const origin = flight.departure_airport ? airports?.get(flight.departure_airport) : undefined;
  const destination = flight.arrival_airport ? airports?.get(flight.arrival_airport) : undefined;
  const hasRoute = Boolean(flight.departure_airport || flight.arrival_airport);

  // Progress comes from the aircraft's position along origin -> destination.
  // Sighting times (first_seen / last_seen) are not used: for a route guessed
  // from the callsign they only bracket when the aircraft was heard, which is
  // how a flight picked up mid-air used to read "100% flown".
  const times = operations && !operations.cancelled && !operations.diverted && flight.route_source !== "callsign" ? operations : null;
  const coordinates = (airport?: Airport, fallback?: { latitude?: number | null; longitude?: number | null } | null) =>
    airport?.latitude != null && airport.longitude != null ? airport : fallback;
  const usualRoute = flight.route_source === "callsign";
  const start = coordinates(origin, flight.departure_latitude != null ? { latitude: flight.departure_latitude, longitude: flight.departure_longitude } : operations?.origin);
  const end = coordinates(destination, flight.arrival_latitude != null ? { latitude: flight.arrival_latitude, longitude: flight.arrival_longitude } : operations?.destination);
  // A callsign can be used for another journey than its usual one: no progress is worked out along a route the aircraft is not on.
  const elsewhere = usualRoute && flight.on_ground !== true && flight.latitude != null && flight.longitude != null
    && start?.latitude != null && start.longitude != null && end?.latitude != null && end.longitude != null
    && contradictsRoute([flight.latitude, flight.longitude], flight.true_track, [start.latitude, start.longitude], [end.latitude, end.longitude]);
  const geometry = elsewhere || (flight.on_ground === true && !flight.departure_airport) ? null : routeProgress(start, end, flight);
  const flightawareProgress = operations?.progress_percent != null && operations.progress_percent >= 0 ? operations.progress_percent : null;
  const progress = flightawareProgress ?? geometry?.percent ?? null;
  // The published landing estimate knows the climb and the winds; the distance over the present speed does not.
  const landsAt = publishedLanding(flight);

  // An airframe opened from a registration search has no live position or
  // route unless it happens to be flying: say so instead of "Resolving…".
  const offline = !routeLoading && flight.latitude == null && flight.longitude == null && !hasRoute && !flight.on_ground;

  const t = useT();
  const heading = flight.true_track ?? flight.nav_heading ?? null;

  const mobile = useMediaQuery("(max-width: 900px)");
  const sheetDrag = useDragControls();
  const sheetDragged = useRef(false);
  const sheetGesture = useRef<{ pointerId: number; clientY: number; timeStamp: number } | null>(null);
  const startSheetDrag = (event: PointerEvent<HTMLDivElement>) => {
    if (!mobile || !event.isPrimary || event.button !== 0) return;
    sheetDragged.current = false;
    const { pointerId, clientY, timeStamp } = event;
    if (event.target instanceof Element) event.target.setPointerCapture(pointerId);
    sheetGesture.current = { pointerId, clientY, timeStamp };
    sheetDrag.start(event);
  };
  const finishSheetDrag = (event: PointerEvent<HTMLDivElement>) => {
    const start = sheetGesture.current;
    if (!start || start.pointerId !== event.pointerId) return;
    sheetGesture.current = null;
    const offset = event.clientY - start.clientY;
    sheetDragged.current = Math.abs(offset) > 6;
    const speed = (offset / Math.max(event.timeStamp - start.timeStamp, 16)) * 1000;
    const pull = offset + speed * 0.15;
    if (event.type === "pointercancel" || Math.abs(offset) < 24 || Math.abs(pull) < 60) return;
    if (pull < 0) {
      if (!expanded) onToggleExpanded?.();
    } else if (expanded) {
      onToggleExpanded?.();
    } else {
      onClose();
    }
  };

  const photoFigure = <AircraftPhotoFigure flight={flight} photo={photo} loading={photoLoading} error={photoError} />;

  return (
    <motion.aside
      layout={mobile ? false : "position"}
      className="details-drawer dock-panel"
      aria-label={t("panel.aria")}
      initial={{ opacity: 0, x: mobile ? 0 : -24, y: mobile ? 48 : 0 }}
      animate={{ opacity: 1, x: 0, y: 0 }}
      exit={{ opacity: 0, x: mobile ? 0 : -20, y: mobile ? 10 : 0, transition: LEAVE }}
      transition={mobile ? SHEET_SPRING : PANEL_SPRING}
      // On a phone the sheet follows the finger, then goes to its next stop or springs back.
      drag={mobile ? "y" : false}
      dragListener={false}
      dragMomentum={false}
      dragControls={sheetDrag}
      dragConstraints={{ top: 0, bottom: 0 }}
      dragElastic={{ top: 0.12, bottom: 0.7 }}
    >
      <div className="dock-content" id="selected-flight-content" key={flight.icao24}>
      {/* One row for the whole head; on a phone it is also the handle of the sheet. */}
      <header className="details-heading mobile-sheet-toolbar"
        onPointerDown={startSheetDrag}
        onPointerUp={finishSheetDrag}
        onPointerCancel={finishSheetDrag}
        // Text selected by an earlier swipe would otherwise start a native drag, which takes the pointer away.
        onDragStart={event => event.preventDefault()}
        // A drag that ends on a button is not a press of that button.
        onClickCapture={event => { if (sheetDragged.current) { event.preventDefault(); event.stopPropagation(); } sheetDragged.current = false; }}>
        {mobile && <button type="button" className="icon-button mobile-back" onClick={onBack ?? onClose} aria-label={backLabel} title={backLabel}><ChevronDown size={16} /></button>}
        <div className="details-title">
          <h2 className="mono">{flight.callsign || flight.icao24.toUpperCase()}</h2>
          {flightNumber && <span className="details-flight-number mono" title={t("panel.flightNumber")}>{flightNumber}</span>}
        </div>
        <div className="details-actions">
          {onToggleWatch && <button type="button" className={`icon-button ${watched ? "is-on" : ""}`} onClick={onToggleWatch} aria-pressed={watched} aria-label={watched ? t("panel.unwatch") : t("panel.watch")} title={watched ? t("panel.unwatchShort") : t("panel.watch")}><Bookmark size={16} /></button>}
          <ShareMenu onLink={onShare} onImage={() => void shareImage()} />
          {mobile && onToggleExpanded && <button type="button" className="icon-button" aria-expanded={expanded} aria-controls="selected-flight-content" aria-label={expanded ? t("panel.showMap") : t("panel.expand")}
            onClick={event => { event.currentTarget.focus({ preventScroll: true }); onToggleExpanded(); }}>{expanded ? <Minimize2 size={16} /> : <Maximize2 size={16} />}</button>}
          <button type="button" className="icon-button" onClick={onClose} aria-label={t("panel.close")} title={t("panel.closeKey")}><X size={18} /></button>
        </div>
      </header>
      <p className="details-operator">
        {flight.airline_name || flight.aircraft_owner}
        {flight.aircraft_type && <>
          {(flight.airline_name || flight.aircraft_owner) && ", "}
          <span title={flight.aircraft_type}>{aircraftModel(flight.aircraft_type) ?? flight.aircraft_type}</span>
        </>}
        {flight.registration && flight.registration_source !== "schedule" && <>
          {(flight.airline_name || flight.aircraft_owner || flight.aircraft_type) && ", "}
          <span className="mono">{flight.registration}</span>
        </>}
      </p>

      <div className="details-state">
        <span className={`details-status status-text-${statusKey}`}>{offline ? t("panel.noPosition") : statusLabel(flight.status, flight.on_ground)}</span>
        {emergency && <span className="details-emergency"><TriangleAlert size={12} aria-hidden="true" /> {/^[0-9]+$/.test(emergency.code) ? `Squawk ${emergency.code}` : t("panel.emergency")}: {emergency.label}</span>}
      </div>

      {flight.data_source === "scheduled" && <p className="conditions-note" role="status">{t("panel.noPositionYet")}</p>}

      {/* On a phone the open part of the sheet is short: the route comes first there. */}
      {!mobile && photoFigure}
      {offline ? (
        <section className="airframe-offline" aria-label={t("panel.liveStatus")}>
          <Plane size={18} aria-hidden="true" />
          <div>
            <strong>{t("panel.notLive")}</strong>
          </div>
        </section>
      ) : (
        <>
      {(hasRoute || routeLoading) && <section className="route-hero" aria-label={t("panel.route")}>
        <div className="route-hero-ends">
          <RouteEndpoint
            role={t("panel.origin")}
            icao={routeLoading && !flight.departure_airport ? "—" : flight.departure_airport}
            iata={origin?.iata || operations?.origin?.code_iata}
            name={routeLoading && !flight.departure_airport ? t("panel.resolvingOrigin") : flight.departure_airport_name || (hasRoute ? t("panel.unknownOrigin") : t("status.unknown"))}
            time={times ? gateTime(times.actual_out, times.estimated_out, times.scheduled_out) : undefined}
            align="start"
          />
          <RouteEndpoint
            role={t("panel.destination")}
            icao={routeLoading && !flight.arrival_airport ? "—" : flight.arrival_airport}
            iata={destination?.iata || operations?.destination?.code_iata}
            name={routeLoading && !flight.arrival_airport ? t("panel.resolvingDestination") : flight.arrival_airport_name || (hasRoute ? t("panel.unknownDestination") : t("status.unknown"))}
            time={times ? gateTime(times.actual_in, times.estimated_in, times.scheduled_in) : undefined}
            align="end"
          />
        </div>
        {progress != null && <>
          <RouteProgressBar key={`${flight.icao24}:${flight.callsign}`} progress={progress} pending={false} />
          <div className="route-hero-foot mono">
            <span>{flightawareProgress != null ? t("panel.reported", { percent: Math.round(progress) }) : t("panel.estimated", { percent: Math.round(progress) })}</span>
            {geometry ? <span>{t("panel.remaining", { distance: distanceText(geometry.remainingKm) })}{!usualRoute && statusKey === "airborne" && <TimeLeft follows landsAt={landsAt} estimate={geometry.etaSeconds} />}</span>
              : landsAt != null && statusKey === "airborne" && <span><TimeLeft landsAt={landsAt} /></span>}
          </div>
        </>}
        {routeLoading && !hasRoute && <p className="conditions-note" role="status">{t("panel.lookingUp")}</p>}
      </section>}

      {usualRoute && <p className="conditions-note route-source-note">{t(elsewhere ? "panel.usualRouteElsewhere" : "panel.usualRoute")}</p>}
      {flight.route_source === "flightaware" && <p className="conditions-note route-source-note"><a href={flightawareUrl(flight.callsign)} target="_blank" rel="noreferrer">FlightAware ↗</a></p>}
      <div className="live-readouts" aria-label={t("panel.readouts")}>
        {(flight.on_ground || flight.baro_altitude != null || flight.geo_altitude != null) && <div>
          <span>{t("panel.altitude")}</span>
          {/* Barometric altitude on the ground reads a few hundred feet off with QNH; say "Ground" instead. */}
          <strong className="mono"><LiveValue text={flight.on_ground ? t("panel.ground") : formatAltitude(flight.baro_altitude ?? flight.geo_altitude)} value={flight.baro_altitude ?? flight.geo_altitude} /></strong>
          <small className="mono">
            {trend === "climbing" && <TrendUp size={11} className="trend trend-up" aria-hidden="true" />}
            {trend === "descending" && <TrendDown size={11} className="trend trend-down" aria-hidden="true" />}
            {flight.vertical_rate != null && !flight.on_ground ? verticalRateText(flight.vertical_rate) : null}
          </small>
          {/* The autopilot's selected altitude: only useful while the aircraft is on its way there. */}
          {(trend === "climbing" || trend === "descending") && flight.nav_altitude_mcp != null && <small className="mono">{t("panel.towards", { altitude: formatFeet(flight.nav_altitude_mcp) })}</small>}
        </div>}
        {flight.velocity != null && <div>
          <span>{t("panel.speed")}</span>
          <strong className="mono"><LiveValue text={formatSpeed(flight.velocity)} value={flight.velocity} /></strong>
        </div>}
        {heading != null && <div>
          <span>{t("panel.track")}</span>
          <strong className="mono"><LiveValue text={`${Math.round(heading)}°`} value={heading} /></strong>
          <small className="mono">{heading != null ? compassPoint(heading) : "—"}</small>
        </div>}
        {flight.squawk && <div>
          <span>{t("panel.squawk")}</span>
          <strong className={`mono ${emergency ? "signal-alert-text" : ""}`}>{profileValue(flight.squawk)}</strong>
        </div>}
      </div>
      {fromYou && <p className="from-you mono">{t("panel.fromYou", { where: fromYou })}</p>}

        </>
      )}

      <PositionObservation flight={flight} />
      {path.length > 1 && <Suspense fallback={null}><ReplayControls key={`${flight.icao24}-${flight.primary_time}`} path={path} icao24={flight.icao24} initialTime={replayTime}
        onShare={onShareReplay ? (start, instant) => onShareReplay(flight, flight.primary_time || start, instant) : undefined} /></Suspense>}
      {replayTime != null && !trackLoading && path.length < 2 && <p role="status">{t("replay.unavailable")}</p>}
      {(hasTrackAltitude || path.length === 0 || Boolean(trackError)) && flight.data_source !== "scheduled" && <Section title={t("details.altitudeProfile")} aside={trackLoading ? t("details.updating") : undefined} open>
        {hasTrackAltitude ? <>
          <Suspense fallback={null}><AltitudeChart points={path} /></Suspense>

          {hasExportableTrace(track) && <div className="trace-export" role="group" aria-label={t("trace.exportAria")}>
            <span>{t("trace.export")}</span>
            {(["gpx", "csv"] as const).map((format) => (
              <button key={format} type="button" className="text-button" onClick={() => downloadTrace(track, flight.callsign?.trim() || flight.icao24, format)}>{format.toUpperCase()}</button>
            ))}
          </div>}
          {traceSource && <p className="conditions-note trace-provenance"><a href={traceSource.url} target="_blank" rel="noreferrer">{traceSource.name}</a></p>}
          {trackError && <div className="track-refresh-notice"><p>{t("panel.updatesDelayed")}</p><button type="button" className="text-button" onClick={onRetryTrack}>{t("panel.retryTrack")}</button></div>}
        </> : !trackLoading && <div className="track-refresh-notice" role="status"><p className="track-error" title={trackError}>{t("panel.noTrack")}</p><button className="text-button" type="button" onClick={onRetryTrack}>{t("panel.retryTrack")}</button></div>}
      </Section>}

      {mobile && photoFigure}
      {operations && (
        <Section title={t("details.operations")}>
          <div className="operations-status-row">
            <strong>{operations.status || t("panel.statusUnavailable")}</strong>
            <span className={operations.cancelled ? "operations-flag is-alert" : operations.diverted ? "operations-flag is-warning" : "operations-flag"}>
              {operations.cancelled ? t("panel.cancelled") : operations.diverted ? t("panel.diverted") : flightawareProgress != null ? t("panel.complete", { percent: Math.round(flightawareProgress) }) : t("panel.operational")}
            </span>
          </div>
          <div className="operations-grid">
            {operations.scheduled_out != null && <div><span>{t("panel.schedDep")}</span><strong className="mono">{formatOperationalTime(operations.scheduled_out)}</strong></div>}
            {operations.estimated_out != null && <div><span>{t("panel.estDep")}</span><strong className="mono">{formatOperationalTime(operations.estimated_out)}</strong></div>}
            {operations.actual_out != null && <div><span>{t("panel.offBlock")}</span><strong className="mono">{formatOperationalTime(operations.actual_out)}</strong></div>}
            {operations.departure_delay != null && <div><span>{t("panel.depDelay")}</span><strong className="mono">{formatDelay(operations.departure_delay)}</strong></div>}
            {operations.scheduled_in != null && <div><span>{t("panel.schedArr")}</span><strong className="mono">{formatOperationalTime(operations.scheduled_in)}</strong></div>}
            {operations.estimated_in != null && <div><span>{t("panel.estArr")}</span><strong className="mono">{formatOperationalTime(operations.estimated_in)}</strong></div>}
            {operations.actual_in != null && <div><span>{t("panel.inGate")}</span><strong className="mono">{formatOperationalTime(operations.actual_in)}</strong></div>}
            {operations.arrival_delay != null && <div><span>{t("panel.arrDelay")}</span><strong className="mono">{formatDelay(operations.arrival_delay)}</strong></div>}
            {(operations.gate_orig || operations.terminal_orig) && <div><span>{t("panel.origGate")}</span><strong className="mono">{[operations.gate_orig, operations.terminal_orig].filter(Boolean).join(" / ")}</strong></div>}
            {(operations.gate_dest || operations.terminal_dest) && <div><span>{t("panel.destGate")}</span><strong className="mono">{[operations.gate_dest, operations.terminal_dest].filter(Boolean).join(" / ")}</strong></div>}
          </div>
          {operations.route && <p className="operations-route"><span>{t("panel.filed")}</span><strong className="mono">{operations.route}</strong></p>}
        </Section>
      )}

      <Section title={t("details.aircraft")}>
        <div className="aircraft-profile-grid">
          {flight.registration && <div><span>{t("panel.registration")}</span><strong className="mono">{flight.registration}{flight.registration_source === "schedule" ? t("panel.scheduled") : ""}</strong></div>}
          {flight.military && <div><span>{t("details.militaryLabel")}</span><strong>{t("details.military")}</strong></div>}
          {flight.aircraft_description && <div className="aircraft-profile-wide"><span>{t("details.aircraft")}</span><strong>{flight.aircraft_description}</strong></div>}
          {(flight.airline_name || flight.aircraft_owner) && <div className="aircraft-profile-wide"><span>{flight.airline_name ? t("panel.operator") : t("panel.owner")}</span><strong>{flight.airline_name || flight.aircraft_owner}</strong>{flight.airline_name && onFilterOperator && <button type="button" className="text-button" onClick={() => onFilterOperator(flight.airline_name!)}>{t("details.filterOperator")}</button>}</div>}
          {flight.aircraft_year && <div><span>{t("panel.buildYear")}</span><strong className="mono">{flight.aircraft_year}</strong>{Number(flight.aircraft_year) >= 1900 && Number(flight.aircraft_year) <= new Date().getUTCFullYear() && <small>{t("panel.age", { years: new Date().getUTCFullYear() - Number(flight.aircraft_year) })}</small>}</div>}
          <div><span>ICAO24</span><strong className="mono"><CopyHex icao24={flight.icao24} /></strong></div>
        </div>
        <AircraftCabin flight={flight} />
      </Section>

      {(airframeHistory.data && hasAirframeRecord(airframeHistory.data, flight)) && <Section title={t("details.airframeHistory")} aside={t("details.airframeAside")}>
        <Suspense fallback={null}><AirframeHistory flight={flight} /></Suspense>
      </Section>}

      <Suspense fallback={null}><FlightEvents flight={flight} track={track} airports={airports} /></Suspense>

      <Suspense fallback={null}><LiveSun flight={flight} /></Suspense>
      <Suspense fallback={null}><ArrivalWeather flight={flight} /></Suspense>

      {partialTraceLabel && <p className="conditions-note trace-provenance">{t(partialTraceLabel)}</p>}
      <PositionObservation flight={flight} footer />
      <nav className="external-trackers" aria-label={t("panel.trackersAria")}>
        <span>{t("panel.alsoOn")}</span>
        {externalTrackers(flight).map((link) => (
          <a key={link.label} href={link.href} target="_blank" rel="noopener noreferrer">{link.label}</a>
        ))}
      </nav>
      </div>
    </motion.aside>
  );
}

interface AircraftPhotoFigureProps {
  flight: Flight;
  photo?: AircraftPhoto | null;
  loading: boolean;
  error: boolean;
}

function AircraftPhotoFigure({ flight, photo, loading }: AircraftPhotoFigureProps) {
  const airframe = flight.registration_source === "schedule" ? null : flight.registration;
  const identity = [airframe, flight.aircraft_type].filter(Boolean).join(", ");
  if (loading && !photo) return <div className="aircraft-photo aircraft-photo-loading" role="status" aria-label={translate("panel.loadingPhoto")} />;
  if (!photo) return null;
  return (
    <figure className="aircraft-photo">
      {/* Planespotters terms: a plain, followable link to the photo page. */}
      <a href={photo.link} target="_blank" rel="noopener" className="aircraft-photo-link">
        <img
          key={photo.src}
          src={photo.src}
          width={photo.width}
          height={photo.height}
          alt={translate("panel.photoAlt", { aircraft: identity || flight.callsign || flight.icao24.toUpperCase(), name: photo.photographer })}
          loading="lazy"
          decoding="async"
          onLoad={(event) => event.currentTarget.classList.add("is-loaded")}
        />
      </a>
      <figcaption>
        <a href={photo.link} target="_blank" rel="noopener"><span>{photo.attribution ?? `© ${photo.photographer}`}</span>, {photo.source ?? "Planespotters.net"}</a>
        {photo.licenseName && (photo.licenseUrl
          ? <a href={photo.licenseUrl} target="_blank" rel="noopener">{photo.licenseName}</a>
          : <span>{photo.licenseName}</span>)}
        {photo.source === "Wikimedia Commons" && <span>{translate("panel.photoMatch")}</span>}
      </figcaption>
    </figure>
  );
}
