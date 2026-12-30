import { recordedFixes, TRACE_LAYERS } from "../traceLayers";
import { longitudeInRange } from "../../../shared/geoBounds";
import { airlineLogo } from "../../../shared/aircraftIdentity";
import { aircraftGlyph } from "../aircraftGlyph";
import { drawnHeading } from "../aircraftSilhouette";
import { AircraftHoverStore } from "../aircraftHover";
import { mapColors } from "../mapColors";
import { AircraftGlLayer } from "./AircraftGlLayer";
import { MapCanvas } from "./MapCanvas";
import { RadarLayer } from "./RadarLayer";
import { useRefreshOnChange } from "../useRefreshOnChange";
import { useReplayActive } from "../../flights/replay";
import { ScrubMarker } from "./ScrubMarker";
import { ReplayMarker } from "./ReplayMarker";
import { FrameListener } from "./FrameListener";
import { useDensityEnabled, useSurfaceEnabled, useTiltEnabled, useBasemap, useCloudsEnabled, useReliefEnabled } from "../overlays";
import { translate, useT, type TranslationKey } from "../../../shared/i18n";
import { useMapHandle, type MapHandle } from "../mapHandle";
import { focusLabels, labelLevelForZoom, steadyLabels, type FocusReason, type LabelBox, type LabelLevel, type LabelSide } from "../mapLabels";
import { headingProjection } from "../headingProjection";
import { destinationGuide } from "../futurePath";
import { positionAge, positionAgeLabel, sameLiveFlight, withNewerFix } from "../../flights/flightTelemetry";
import { useMediaQuery } from "../../../shared/hooks/useMediaQuery";
import { Suspense, lazy, memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type RefObject } from "react";
import type { LngLatBounds, LayerSpecification, Map as GlMap } from "maplibre-gl";
import { LocateFixed, MapPin, Maximize2, Minimize2, Navigation, Pause, Play } from "../../../shared/components/icons";
import { Minus, Plus, Route } from "../../../shared/components/customIcons";
import { nearestAirports } from "../airportMap";
import { escapeHtml } from "../escapeHtml";
import { useMarkerTooltip } from "../useMarkerTooltip";
import { AirportPins } from "./AirportPins";
import { useWeatherCount } from "../../weather/weatherState";
import type { Airport, Bounds, Flight, LiveAircraft, LiveFlightsResponse, MapTheme, MapView, TrackPoint, TrackResponse } from "../../../shared/types";
import { isAircraftInBounds } from "../../flights/liveCache";
import { useLiveTraffic } from "../useLiveTraffic";
import { altitudeColor, emergencyInfo, boundsEqual, formatAltitude, liveAircraftToFlight, requestedBounds } from "../../../shared/utils";
import { filterAircraft, type MapFilters } from "../mapFilters";
import { aircraftGlide } from "../aircraftGlide";
import { isPositionEstimated, subscribeToFrame, subscribeToTick, useNowSeconds } from "../aircraftMotion";
import { describeLiveStatus, type LiveCause } from "../liveStatus";
import { distanceText, flightLevelText, speedText, useUnits } from "../../../shared/units";
import { boundsAround, circlePolygon, fromGlZoom, placementCenter, toGlZoom, unwrapLongitude, unwrapLongitudes, visibleBoundsFromEdges, type Insets } from "../mapCamera";
import { aircraftZoomScale, DENSE_AIRCRAFT_THRESHOLD } from "../aircraftLayer";
import { LAYERS, useGeoJsonLayers, useOverlayToken } from "../mapLayers";
import { sharedTooltip } from "../mapTooltip";
import { useDomMarker } from "../useDomMarker";
import { prefersReducedMotion, useTraceReveal } from "../traceReveal";
import { AircraftHoverPreview } from "./AircraftHoverPreview";

const OverlayLayers = lazy(() => import("./OverlayLayers").then(module => ({ default: module.OverlayLayers })));
const SatelliteLabels = lazy(() => import("./SatelliteLabels").then(module => ({ default: module.SatelliteLabels })));
const DensityLayer = lazy(() => import("./DensityLayer").then(module => ({ default: module.DensityLayer })));
const SurfaceLayer = lazy(() => import("./SurfaceLayer").then(module => ({ default: module.SurfaceLayer })));
const TiltView = lazy(() => import("./TiltView").then(module => ({ default: module.TiltView })));
const WeatherOverlay = lazy(() => import("../../weather/components/WeatherOverlay").then((module) => ({ default: module.WeatherOverlay })));

/** Recent positions kept per aircraft for its trail. */
const TRAIL_POINTS = 8;
const NO_AIRCRAFT: LiveAircraft[] = [];

interface PlaneIconOptions {
  aircraft: Parameters<typeof aircraftGlyph>[0];
  heading?: number;
  active?: boolean;
  onGround?: boolean;
  icao24?: string;
  emergency?: boolean;
  label?: { primary: string; secondary: string; logo?: string | null; level?: LabelLevel; side?: LabelSide };
  airborne?: boolean;
}

/** What a DOM marker is made of: the classes of its element and its inner markup. */
interface MarkerLook { className: string; html: string }

/** A wordmark longer than this is a smear at label size. */
const WIDEST_LOGO = 4;

/** A label without its logo is complete; a broken or unreadable picture is not. */
function useLogoOrNothing(elementRef: RefObject<HTMLElement | null>, look: MarkerLook) {
  useEffect(() => {
    const logo = elementRef.current?.querySelector<HTMLImageElement>(".airline-logo");
    if (!logo) return;
    const remove = () => logo.remove();
    const measure = () => { if (logo.naturalWidth > logo.naturalHeight * WIDEST_LOGO) remove(); };
    logo.addEventListener("error", remove);
    logo.addEventListener("load", measure);
    if (logo.complete) (logo.naturalWidth ? measure : remove)();
    return () => {
      logo.removeEventListener("error", remove);
      logo.removeEventListener("load", measure);
    };
  }, [look, elementRef]);
}

const AIRCRAFT_MARKER_SIZE = 30;

function planeIcon({ aircraft, heading = 0, active = false, onGround = false, icao24, emergency = false, label, airborne = false }: PlaneIconOptions): MarkerLook {
  const { model, glyph, silhouette } = aircraftGlyph(aircraft);
  const turn = drawnHeading(silhouette, Number.isFinite(heading) ? heading : 0);
  const labelHtml = label
    ? `<span class="aircraft-label label-level-${label.level ?? 3} label-${label.side ?? "right"}">${label.logo ? `<img class="airline-logo" src="${escapeHtml(label.logo)}" alt="" height="18" referrerpolicy="no-referrer" />` : ""}<b>${escapeHtml(label.primary)}</b><i>${escapeHtml(label.secondary)}</i></span>`
    : "";
  return {
    className: `aircraft-marker-wrap${active ? " aircraft-marker-selected" : ""}`,
    html: `<span class="aircraft-marker${model ? " aircraft-model" : ""} ${active ? "active" : ""} ${onGround ? "ground" : ""} ${airborne ? "airborne" : ""} ${emergency ? "emergency" : ""}"${silhouette.upright ? " data-aircraft-upright" : ""}${model ? ` data-aircraft-model="${model.id}"` : ""}${icao24 ? ` data-icao24="${icao24}"` : ""} style="--aircraft-size:${silhouette.size}px;--heading:${turn}deg">${glyph}</span>${labelHtml}`,
  };
}

/**
 * One delegated listener on the map container catches a press on an aircraft
 * marker even while the map is settling after a viewport change, and keeps the
 * press from turning into an accidental map drag. The marker keeps its own
 * handlers for normal interactions; this is only an early, delegated fallback.
 */
function AircraftSelectionBridge({ aircraft, onSelect }: {
  aircraft: LiveAircraft[];
  onSelect: (flight: Flight) => void;
}) {
  const { map } = useMapHandle();
  const aircraftRef = useRef(new Map<string, LiveAircraft>());
  const lastSelectionRef = useRef<{ icao24: string; at: number } | null>(null);
  // Keep the ref current during render so a click that lands in the same
  // commit as a new marker already has a flight to resolve.
  const aircraftByHex = useMemo(() => {
    const next = new Map<string, LiveAircraft>();
    for (const item of aircraft) next.set(item.icao24, item);
    return next;
  }, [aircraft]);
  aircraftRef.current = aircraftByHex;

  useLayoutEffect(() => {
    const container = map.getContainer();
    const selectFromEvent = (event: Event) => {
      const target = event.target;
      if (!(target instanceof Element)) return;
      const marker = target.closest<HTMLElement>(".aircraft-marker[data-icao24]");
      const icao24 = marker?.dataset.icao24;
      if (!icao24) return;
      const current = aircraftRef.current.get(icao24);
      if (!current) return;
      const now = performance.now();
      const last = lastSelectionRef.current;
      if (last && last.icao24 === icao24 && now - last.at < 180) return;
      lastSelectionRef.current = { icao24, at: now };
      event.preventDefault();
      event.stopPropagation();
      onSelect(liveAircraftToFlight(current));
    };

    // mousedown is deliberately included: Playwright and Firefox can dispatch
    // it before the marker's own click handler has been installed.
    container.addEventListener("pointerdown", selectFromEvent, true);
    container.addEventListener("mousedown", selectFromEvent, true);
    container.addEventListener("click", selectFromEvent, true);
    return () => {
      container.removeEventListener("pointerdown", selectFromEvent, true);
      container.removeEventListener("mousedown", selectFromEvent, true);
      container.removeEventListener("click", selectFromEvent, true);
    };
  }, [map, onSelect]);
  return null;
}

const USER_LOCATION_LOOK: MarkerLook = {
  className: "user-location-icon-wrap",
  html: '<span class="user-location-marker" aria-hidden="true"><span class="user-location-dot"></span></span>',
};

function routeEndpointIcon(kind: "start" | "end", theme: MapTheme): MarkerLook {
  const start = kind === "start";
  const color = start ? mapColors(theme).ground : mapColors(theme).accent;
  const path = start
    ? '<path d="M6 21V3m0 0h12l-3 4 3 4H6" />'
    : '<path d="M5 21V3m0 0h13l-3 4 3 4H5m0 0h13v6H5" />';
  return {
    className: "route-endpoint-icon-wrap",
    html: `<span class="route-endpoint-marker route-endpoint-${kind}" style="--endpoint-color:${color}" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${path}</svg></span>`,
  };
}

function updateMarkerObservation(element: HTMLElement | null, aircraft: LiveAircraft, now: number) {
  if (!element) return;
  const age = positionAge(aircraft, now);
  const state = age == null ? "unknown" : age > 60 ? "delayed" : "recent";
  if (element.dataset.freshness !== state) {
    element.dataset.freshness = state;
  }
  const estimated = String(isPositionEstimated(aircraft, now));
  if (element.dataset.estimated !== estimated) element.dataset.estimated = estimated;
  const title = `View ${aircraft.callsign || aircraft.registration || aircraft.icao24.toUpperCase()}, ${positionAgeLabel(age)}, ${estimated === "true" ? "Estimated map position" : "Reported map position"}`;
  if (element.title !== title) element.title = title;
}

interface AircraftMarkerProps {
  aircraft: LiveAircraft;
  active: boolean;
  selected?: boolean;
  labelLevel?: LabelLevel;
  labelSide?: LabelSide;
  onSelect: (flight: Flight) => void;
  onHover?: (aircraft: LiveAircraft, pointer: { x: number; y: number }) => void;
  onLeave?: (icao24: string) => void;
  theme?: MapTheme;
}

function areMarkersEqual(
  previous: AircraftMarkerProps,
  next: AircraftMarkerProps,
) {
  if (previous.labelLevel !== next.labelLevel || previous.labelSide !== next.labelSide || previous.selected !== next.selected || previous.active !== next.active || previous.onSelect !== next.onSelect || previous.theme !== next.theme) return false;
  const a = previous.aircraft;
  const b = next.aircraft;
  // Every poll returns fresh objects, so compare the fields the marker draws
  // rather than identity — otherwise every aircraft re-renders every 15s.
  return a.icao24 === b.icao24
    && a.latitude === b.latitude
    && a.longitude === b.longitude
    && a.time_position === b.time_position
    && a.last_contact === b.last_contact
    && a.true_track === b.true_track
    && a.on_ground === b.on_ground
    && a.airline_code === b.airline_code
    && a.callsign === b.callsign
    && a.registration === b.registration
    && a.baro_altitude === b.baro_altitude
    && a.velocity === b.velocity
    && a.category === b.category
    && a.aircraft_category === b.aircraft_category
    && a.military === b.military
    && a.aircraft_type === b.aircraft_type
    && a.aircraft_description === b.aircraft_description
    && a.squawk === b.squawk
    && a.emergency === b.emergency;
}

const AircraftMarker = memo(function AircraftMarker({ aircraft, active, selected, labelLevel = 0, labelSide, onSelect, onHover, onLeave }: AircraftMarkerProps) {
  const handle = useMapHandle();
  const units = useUnits();
  const emergency = emergencyInfo(aircraft) !== null;
  const logo = airlineLogo(aircraft);
  const labelPrimary = aircraft.callsign || aircraft.registration || aircraft.icao24.toUpperCase();
  const labelSecondary = [
    aircraft.baro_altitude != null && !aircraft.on_ground ? flightLevelText(aircraft.baro_altitude, units) : null,
    aircraft.velocity != null && !aircraft.on_ground ? speedText(aircraft.velocity, units).replace(" ", "") : null,
  ].filter(Boolean).join(", ");
  const look = useMemo(
    () => planeIcon({ aircraft, heading: aircraftGlide.sample(aircraft, Date.now() / 1000)?.heading, active, onGround: aircraft.on_ground === true, icao24: aircraft.icao24, emergency, airborne: aircraft.on_ground === false, label: selected || labelLevel ? { primary: labelPrimary, secondary: labelSecondary, level: selected ? 3 : labelLevel, side: labelSide, logo: selected || labelLevel >= 2 ? logo : null } : undefined }),
    // Position and heading move the element directly; only identity and state rebuild its markup.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [aircraft.icao24, aircraft.aircraft_type, aircraft.aircraft_description, aircraft.category, aircraft.aircraft_category, aircraft.military, aircraft.on_ground, active, selected, labelLevel, labelSide, emergency, labelPrimary, labelSecondary, logo],
  );
  // A fresh fix is already some seconds old when it arrives, so start from
  // where the aircraft is now rather than where it was reported.
  // Only the first position is given to the marker; every later move is made
  // imperatively below.
  const initialPosition = useRef<[number, number]>(aircraftGlide.sample(aircraft, Date.now() / 1000)?.position ?? [aircraft.latitude ?? 0, aircraft.longitude ?? 0]);
  // Read through a ref so the handler identity never changes.
  const aircraftRef = useRef(aircraft);
  aircraftRef.current = aircraft;
  const selectAircraft = useCallback(() => {
    onSelect(liveAircraftToFlight(aircraftRef.current));
  }, [onSelect]);
  // Select on press so a progressive tile refresh cannot replace the marker
  // between pointer-down and click-up. Keeping click covers keyboard/synthetic
  // activation while the selection itself is idempotent.
  const events = useMemo(() => ({
    mousedown: selectAircraft,
    click: selectAircraft,
    mouseover: (event: MouseEvent) => {
      if (window.matchMedia("(hover: hover) and (pointer: fine)").matches) {
        onHover?.(aircraftRef.current, { x: event.clientX, y: event.clientY });
      }
    },
    mouseout: () => onLeave?.(aircraftRef.current.icao24),
  }), [selectAircraft, onHover, onLeave]);
  const visible = aircraft.latitude != null && aircraft.longitude != null;
  const { markerRef, elementRef } = useDomMarker({
    handle, position: initialPosition.current, className: look.className, html: look.html, size: AIRCRAFT_MARKER_SIZE,
    title: `View ${labelPrimary}`, label: `View ${labelPrimary}`, zIndex: selected || active ? 900 : 100, events,
  });

  useLogoOrNothing(elementRef, look);

  useEffect(() => {
    updateMarkerObservation(elementRef.current, aircraft, Date.now() / 1000);
  }, [aircraft, look, elementRef]);

  // The markup is rewritten when identity or state changes, so the drawn heading starts over with it.
  const lastHeading = useRef<number | null>(null);
  useEffect(() => { lastHeading.current = null; }, [look]);
  useEffect(() => {
    let drawn: { x: number; y: number } | null = null;
    return subscribeToFrame((now) => {
      const marker = markerRef.current;
      const shown = marker && aircraftGlide.sample(aircraftRef.current, now);
      if (!shown) return;
      const [latitude, longitude] = shown.position;
      const scale = 256 * 2 ** fromGlZoom(handle.map.getZoom());
      const point = { x: (longitude / 360) * scale, y: (latitude / 360) * scale };
      // A tenth of a pixel is the smallest step worth drawing.
      if (!drawn || Math.abs(point.x - drawn.x) + Math.abs(point.y - drawn.y) > 0.1) {
        drawn = point;
        marker.setLngLat([longitude, latitude]);
      }
      if (lastHeading.current == null || Math.abs(lastHeading.current - shown.heading) > 0.2) {
        lastHeading.current = shown.heading;
        elementRef.current?.querySelector<HTMLElement>(".aircraft-marker:not([data-aircraft-upright])")?.style.setProperty("--heading", `${Math.round(shown.heading * 100) / 100}deg`);
      }
    });
  }, [handle, markerRef, elementRef]);

  useEffect(() => subscribeToTick((now) => {
    updateMarkerObservation(elementRef.current, aircraftRef.current, now);
  }), [elementRef]);

  useEffect(() => {
    if (elementRef.current) elementRef.current.hidden = !visible;
  }, [visible, elementRef]);
  return null;
}, areMarkersEqual);

function TrafficAircraft({ aircraft, selectedId, followedId, previewId, labelsEnabled, dense, theme, onSelect, hoverStore }: {
  aircraft: readonly LiveAircraft[]; selectedId: string | null; followedId: string | null; previewId?: string; labelsEnabled: boolean;
  dense: boolean; theme: MapTheme; onSelect: (flight: Flight) => void; hoverStore: AircraftHoverStore;
}) {
  const { map } = useMapHandle();
  const showHover = useCallback((item: LiveAircraft, pointer: { x: number; y: number }) => {
    const rect = map.getContainer().getBoundingClientRect();
    const point = { x: pointer.x - rect.left, y: pointer.y - rect.top };
    const insets = getSafeInsets(map);
    hoverStore.show({ aircraft: item, x: point.x, y: point.y, width: rect.width, height: rect.height,
      insetLeft: insets.left, insetRight: insets.right });
  }, [hoverStore, map]);
  const leaveHover = useCallback((icao24: string) => hoverStore.hideLater(icao24), [hoverStore]);
  useEffect(() => {
    const clear = (event: { follow?: boolean }) => { if (!event.follow) hoverStore.clear(); };
    const resume = () => hoverStore.resume();
    map.getContainer().addEventListener("pointermove", resume, { passive: true });
    map.on("movestart", clear);
    map.on("zoomstart", clear);
    return () => { map.getContainer().removeEventListener("pointermove", resume); map.off("movestart", clear); map.off("zoomstart", clear); hoverStore.clear(); };
  }, [hoverStore, map]);
  const [view, setView] = useState(() => ({ zoom: fromGlZoom(map.getZoom()), bounds: map.getBounds(), center: map.getCenter() }));
  useEffect(() => {
    const update = () => setView({ zoom: fromGlZoom(map.getZoom()), bounds: map.getBounds(), center: map.getCenter() });
    map.on("zoomend", update);
    map.on("moveend", update);
    map.on("resize", update);
    return () => { map.off("zoomend", update); map.off("moveend", update); map.off("resize", update); };
  }, [map]);
  // Focus labels: only the selected and followed aircraft, emergencies and the few aircraft
  // nearest the centre carry a label; every other aircraft stays a plain silhouette.
  const level = labelLevelForZoom(view.zoom);
  const [place] = useState(steadyLabels);
  const labelled = useMemo(() => {
    if (!labelsEnabled) return new Map<string, { level: LabelLevel; side: LabelSide }>();
    const focus = focusLabels({ aircraft, selectedId, followedId, center: view.center, zoom: view.zoom,
      inView: item => containsPoint(view.bounds, item.latitude!, item.longitude!) });
    const byId = new Map(aircraft.map(item => [item.icao24, item]));
    const priority: Record<FocusReason, number> = { selected: 4, followed: 3, emergency: 2, nearest: 1 };
    const kept = place(focus.flatMap(({ id, reason }) => {
      const item = byId.get(id)!;
      if (item.latitude == null || item.longitude == null) return [];
      const point = map.project(drawnAt(map, item));
      const detail = id === selectedId || level >= 3;
      return [{ id, priority: priority[reason], always: reason === "emergency", x: point.x, y: point.y,
        width: detail ? 172 : (item.callsign || item.registration || item.icao24).length * 7.5 + (level >= 2 ? 36 : 6), height: detail ? 44 : level >= 2 ? 26 : 16 }];
    }), selectedId, labelObstacles(map, aircraft), freeArea(map));
    return new Map([...kept].map(([id, side]) => [id, { side, level: id === selectedId ? 3 : Math.max(1, level) as LabelLevel }]));
  }, [aircraft, followedId, labelsEnabled, level, map, place, selectedId, view]);
  // Aircraft with a label or the selection keep a detailed marker; the rest are silhouettes.
  const detailedIds = useMemo(() => new Set([...labelled.keys(), ...(selectedId ? [selectedId] : [])]), [labelled, selectedId]);
  const detailed = dense ? aircraft.filter(item => detailedIds.has(item.icao24)) : aircraft;
  return <>{dense && <AircraftGlLayer aircraft={aircraft} theme={theme} previewId={previewId ?? null} excludeId={selectedId} excludeIds={detailedIds}
    onSelect={onSelect} onHover={showHover} onLeave={leaveHover} />}
    {detailed.map(item => <AircraftMarker key={item.icao24} aircraft={item} active={item.icao24 === selectedId || item.icao24 === previewId}
      selected={item.icao24 === selectedId} labelLevel={labelled.get(item.icao24)?.level ?? 0} labelSide={labelled.get(item.icao24)?.side} onSelect={onSelect} onHover={showHover} onLeave={leaveHover} />)}</>;
}

/** Whether a position is inside the camera's bounds, which may reach past +-180 with world copies. */
function containsPoint(bounds: LngLatBounds, latitude: number, longitude: number): boolean {
  if (latitude < bounds.getSouth() || latitude > bounds.getNorth()) return false;
  return longitudeInRange(longitude, bounds.getWest(), bounds.getEast());
}

interface BoundsReporterProps { onBounds: (visible: Bounds) => void }
function BoundsReporter({ onBounds }: BoundsReporterProps) {
  const { map } = useMapHandle();
  useEffect(() => {
    const report = () => {
      const bounds = map.getBounds();
      onBounds(visibleBoundsFromEdges({ south: bounds.getSouth(), west: bounds.getWest(), north: bounds.getNorth(), east: bounds.getEast() }));
    };
    map.on("moveend", report);
    const initialTimer = setTimeout(report, 120);
    return () => {
      clearTimeout(initialTimer);
      map.off("moveend", report);
    };
  }, [map, onBounds]);
  return null;
}

/** Map bounds the camera will show once it arrives at `center` and `viewZoom`. */
function boundsAt(map: GlMap, center: [number, number], viewZoom: number): Bounds {
  const container = map.getContainer();
  return boundsAround(center, viewZoom, { width: container.clientWidth, height: container.clientHeight });
}

interface UserLocation {
  latitude: number;
  longitude: number;
  accuracy: number;
}

interface TrackSegment {
  positions: [number, number][];
  color: string;
}

/**
 * Part of the map that no docked panel covers. It is derived from the layout
 * classes and CSS variables rather than from element rectangles, so it is
 * already correct while a panel is still sliding in; measuring the panel
 * mid-animation is what used to send the first camera move to the wrong place.
 */
function getSafeInsets(map: GlMap): Insets {
  const edge = 16;
  const insets: Insets = { left: edge, top: edge, right: edge, bottom: edge };
  const workspace = map.getContainer().closest<HTMLElement>(".workspace");
  if (!workspace || workspace.closest(".map-expanded")) return insets;
  const styles = window.getComputedStyle(workspace);
  const width = (name: string, fallback: number) => {
    const value = Number.parseFloat(styles.getPropertyValue(name));
    return Number.isFinite(value) ? value : fallback;
  };
  if (window.matchMedia("(max-width: 900px)").matches) {
    // Phones show the panels as bottom sheets.
    if (workspace.classList.contains("has-dock") || workspace.classList.contains("traffic-open")) {
      const sheet = workspace.querySelector<HTMLElement>(workspace.classList.contains("has-dock") ? ".details-drawer" : ".traffic-slot");
      insets.bottom += sheet ? workspace.clientHeight - sheet.offsetTop : Math.round(map.getContainer().clientHeight * 0.5);
    }
    return insets;
  }
  insets.top += 52;
  if (workspace.classList.contains("has-dock")) insets.left += width("--dock-width", 392) + edge;
  if (workspace.classList.contains("traffic-open")) insets.right += width("--traffic-width", 360) + edge;
  return insets;
}

/** The part of the map no panel covers. */
function freeArea(map: GlMap): LabelBox {
  const { left, top, right, bottom } = getSafeInsets(map);
  const { clientWidth, clientHeight } = map.getContainer();
  const under = Math.max(top, 60);
  return { x: left - 12, y: under, width: clientWidth - left - right + 24, height: clientHeight - under - bottom + 12 };
}

/** Where the map draws an aircraft now, ahead of its last fix, as [longitude, latitude] in the copy of the world on screen. */
function drawnAt(map: GlMap, item: LiveAircraft): [number, number] {
  const [latitude, longitude] = aircraftGlide.sample(item, Date.now() / 1000)?.position ?? [item.latitude!, item.longitude!];
  return [unwrapLongitude(map.getCenter().lng, longitude), latitude];
}

/** What a label must not cover: every aircraft on screen, the airport pins and the buttons over the map. */
function labelObstacles(map: GlMap, aircraft: readonly LiveAircraft[]): LabelBox[] {
  const container = map.getContainer();
  const boxes: LabelBox[] = [];
  for (const item of aircraft) {
    if (item.latitude == null || item.longitude == null) continue;
    const { x, y } = map.project(drawnAt(map, item));
    if (x > -20 && y > -20 && x < container.clientWidth + 20 && y < container.clientHeight + 20) boxes.push({ x: x - 10, y: y - 10, width: 20, height: 20 });
  }
  const origin = container.getBoundingClientRect();
  for (const pin of container.querySelectorAll(".airport-pin")) {
    const { x, y, width, height } = pin.getBoundingClientRect();
    boxes.push({ x: x - origin.x, y: y - origin.y, width: width + (pin.querySelector("b") ? 30 : 0), height });
  }
  for (const panel of container.closest(".workspace")?.querySelectorAll(".map-control-group, .nearby-airports-control > button, .map-status, .traffic-reopen, .dock-bar, .emergency-banner") ?? []) {
    const { x, y, width, height } = panel.getBoundingClientRect();
    boxes.push({ x: x - origin.x, y: y - origin.y, width, height });
  }
  return boxes;
}

/** Moves the camera to `center` at the shared `viewZoom`, flying there unless motion is reduced. */
function flyCamera(map: GlMap, center: [number, number], viewZoom: number, options: { animate: boolean; duration: number; follow?: boolean; linear?: boolean }) {
  const target = { center: [center[1], center[0]] as [number, number], zoom: toGlZoom(viewZoom) };
  if (!options.animate) { map.jumpTo(target); return; }
  if (options.linear) map.easeTo({ ...target, duration: options.duration * 1000, easing: (t) => t, essential: true }, { follow: options.follow });
  else map.flyTo({ ...target, duration: options.duration * 1000, essential: true }, { follow: options.follow });
}

/** Recentres on `position` once it slides under a panel or off the map. */
function keepInFreeArea(map: GlMap, position: [number, number]) {
  const insets = getSafeInsets(map);
  const point = map.project([position[1], position[0]]);
  const { width, height } = map.getCanvas().getBoundingClientRect();
  const margin = 40;
  if (point.x > insets.left + margin && point.x < width - insets.right - margin && point.y > insets.top + margin && point.y < height - insets.bottom - margin) return;
  const zoom = fromGlZoom(map.getZoom());
  flyCamera(map, placementCenter(position, zoom, insets), zoom, { animate: !prefersReducedMotion(), duration: 0.4 });
}

/** Frames `points` (latitude, longitude) inside the free part of the map, with a tenth of margin around them. */
function fitPoints(map: GlMap, points: [number, number][], options: { animate: boolean; duration: number; maxZoom: number; extraPadding?: number }) {
  if (!points.length) return;
  const south = Math.min(...points.map((point) => point[0]));
  const north = Math.max(...points.map((point) => point[0]));
  const west = Math.min(...points.map((point) => point[1]));
  const east = Math.max(...points.map((point) => point[1]));
  const margin = 0.1;
  const insets = getSafeInsets(map);
  const extra = options.extraPadding ?? 0;
  const camera = map.cameraForBounds([
    [west - (east - west) * margin, south - (north - south) * margin],
    [east + (east - west) * margin, north + (north - south) * margin],
  ], {
    padding: { left: insets.left + extra, top: insets.top + extra, right: insets.right + extra, bottom: insets.bottom + extra },
    maxZoom: toGlZoom(options.maxZoom),
  });
  if (!camera?.center) return;
  const [lng, lat] = Array.isArray(camera.center) ? camera.center : "lng" in camera.center ? [camera.center.lng, camera.center.lat] : [camera.center.lon, camera.center.lat];
  map.stop();
  flyCamera(map, [lat, lng], fromGlZoom(camera.zoom ?? map.getZoom()), options);
}

function fitRoute(map: GlMap, track: TrackResponse | undefined, animate: boolean) {
  const points: [number, number][] = [];
  for (const point of track?.track.path ?? []) if (Number.isFinite(point[1]) && Number.isFinite(point[2])) points.push([point[1], point[2]]);
  fitPoints(map, points, { animate, duration: 1.1, maxZoom: 9 });
}

function buildAltitudeSegments(path: TrackResponse["track"]["path"] = []): TrackSegment[] {
  const segments: TrackSegment[] = [];
  for (let index = 1; index < path.length; index += 1) {
    const previous = path[index - 1];
    const current = path[index];
    if (!Number.isFinite(previous?.[1]) || !Number.isFinite(previous?.[2]) || !Number.isFinite(current?.[1]) || !Number.isFinite(current?.[2])) continue;

    const previousAltitude = previous[3];
    const currentAltitude = current[3];
    const averageAltitude = previousAltitude != null && currentAltitude != null
      ? (previousAltitude + currentAltitude) / 2
      : previousAltitude ?? currentAltitude;
    const color = altitudeColor(averageAltitude);
    const start: [number, number] = [previous[1], previous[2]];
    const end: [number, number] = [current[1], current[2]];
    const last = segments[segments.length - 1];

    if (last && last.color === color && last.positions[last.positions.length - 1][0] === start[0] && last.positions[last.positions.length - 1][1] === start[1]) {
      last.positions.push(end);
    } else {
      segments.push({ positions: [start, end], color });
    }
  }
  return segments;
}

/**
 * Brings a freshly selected aircraft into view with a single camera move.
 * Already comfortably on screen: the map does not move at all (the way FR24
 * behaves). Close to a panel or an edge: one short pan. Out of reach: one
 * eased flight. The route is drawn without touching the camera afterwards,
 * so a click never produces two competing motions.
 */
function revealPoint(map: GlMap, point: [number, number], animate: boolean) {
  const insets = getSafeInsets(map);
  const pixel = map.project([point[1], point[0]]);
  const safe = { left: insets.left + 56, top: insets.top + 56, right: map.getContainer().clientWidth - insets.right - 56, bottom: map.getContainer().clientHeight - insets.bottom - 56 };
  const inside = pixel.x >= safe.left && pixel.x <= safe.right && pixel.y >= safe.top && pixel.y <= safe.bottom;
  // Preserve the visitor's zoom level on selection. A forced zoom made an
  // ordinary click feel like a second, unrelated camera action.
  if (inside) return;
  const zoom = fromGlZoom(map.getZoom());
  map.stop();
  flyCamera(map, placementCenter(point, zoom, insets), zoom, { animate, duration: 0.8 });
}

type LocationError = "mapui.locationUnsupported" | "mapui.locationDenied" | "mapui.locationUnavailable";

interface MapControllerProps {
  airportFocusRequest: number;
  airport: Airport | null;
  flight: Flight | null;
  track?: TrackResponse;
  fitRequest: number;
  locateRequest: number;
  /** Closest zoom the camera takes on the visitor: wide enough to hold aircraft when listing them. */
  locateZoom: number;
  onLocationFound: (location: UserLocation) => void;
  onLocationError: (message: LocationError) => void;
  /** The camera announces where it is headed before it gets there, so the traffic for the destination loads while it is flying. */
  onPrefetch: (visible: Bounds) => void;
}

function MapController({ airport, airportFocusRequest, flight, track, fitRequest, locateRequest, locateZoom, onLocationFound, onLocationError, onPrefetch }: MapControllerProps) {
  const { map } = useMapHandle();
  const selection = useRef<{ id: string; fitted: boolean; revealed: boolean } | null>(null);
  const centeredAirport = useRef<string | null>(null);
  const centeredAirportRequest = useRef(-1);
  const lastFitRequest = useRef(fitRequest);

  // The aircraft is revealed once per selection.
  const selectedId = flight ? `${flight.icao24}:${flight.callsign}:${flight.primary_time ?? flight.first_seen ?? 0}:${flight.data_source ?? ""}` : null;
  const selectedLatitude = flight?.latitude;
  const selectedLongitude = flight?.longitude;
  useEffect(() => {
    if (!selectedId) {
      selection.current = null;
      return;
    }
    if (selection.current?.id !== selectedId) selection.current = { id: selectedId, fitted: false, revealed: false };
    if (selection.current.revealed || selectedLatitude == null || selectedLongitude == null) return;
    selection.current.revealed = true;
    revealPoint(map, [selectedLatitude, selectedLongitude], !prefersReducedMotion());
    // Live position updates must not keep pulling the camera away from the user.
  }, [map, selectedId, selectedLatitude, selectedLongitude]);

  // A recorded flight has no position on the map: frame its trace instead.
  useEffect(() => {
    const current = selection.current;
    if (!flight || !current || current.fitted || !track?.track.path?.length) return;
    if (track.track.icao24 && track.track.icao24.toLowerCase() !== flight.icao24.toLowerCase()) return;
    current.fitted = true;
    if (flight.latitude != null && flight.longitude != null) return;
    fitRoute(map, track, !prefersReducedMotion());
  }, [flight, map, track]);

  useEffect(() => {
    if (fitRequest === lastFitRequest.current) return;
    lastFitRequest.current = fitRequest;
    fitRoute(map, track, !prefersReducedMotion());
  }, [fitRequest, map, track]);

  const airportIcao = airport?.icao ?? null;
  const airportLatitude = airport?.latitude;
  const airportLongitude = airport?.longitude;
  useEffect(() => {
    if (!airportIcao || airportLatitude == null || airportLongitude == null || (centeredAirport.current === airportIcao && centeredAirportRequest.current === airportFocusRequest)) return;
    const first = centeredAirport.current === null && airportFocusRequest === 0;
    // A deep link can resolve its airport after its aircraft. Keep the flight
    // camera in charge until the visitor explicitly changes airport.
    if (flight) return;
    centeredAirport.current = airportIcao;
    centeredAirportRequest.current = airportFocusRequest;
    const insets = getSafeInsets(map);
    map.stop();
    if (first) {
      // The first position appears immediately; later changes travel there.
      map.jumpTo({ center: placementCenterLngLat([airportLatitude, airportLongitude], 8, insets), zoom: toGlZoom(8) });
    } else {
      const target = placementCenter([airportLatitude, airportLongitude], 9, insets);
      onPrefetch(boundsAt(map, target, 9));
      flyCamera(map, target, 9, { animate: !prefersReducedMotion(), duration: 0.9 });
    }
  }, [airportIcao, airportLatitude, airportLongitude, airportFocusRequest, flight, map, onPrefetch]);

  useEffect(() => {
    if (!locateRequest) return;
    if (!navigator.geolocation) { onLocationError("mapui.locationUnsupported"); return; }
    navigator.geolocation.getCurrentPosition((position) => {
      const { latitude, longitude, accuracy } = position.coords;
      onLocationFound({ latitude, longitude, accuracy: Number.isFinite(accuracy) ? accuracy : 0 });
      // Frame the accuracy circle, but never closer than street level of a city (zoom 11).
      const ring = circlePolygon([latitude, longitude], Math.max(accuracy, 20));
      const camera = map.cameraForBounds([[Math.min(...ring.map((p) => p[0])), Math.min(...ring.map((p) => p[1]))], [Math.max(...ring.map((p) => p[0])), Math.max(...ring.map((p) => p[1]))]], { maxZoom: toGlZoom(11) });
      const zoom = camera?.zoom != null ? fromGlZoom(camera.zoom) : 11;
      map.stop();
      flyCamera(map, [latitude, longitude], Math.min(zoom, locateZoom), { animate: !prefersReducedMotion(), duration: 0.9 });
    }, (error) => {
      onLocationError(error.code === 1 ? "mapui.locationDenied" : "mapui.locationUnavailable");
    }, { enableHighAccuracy: true, timeout: 10_000, maximumAge: 0 });
  }, [locateRequest, locateZoom, map, onLocationError, onLocationFound]);
  return null;
}

/** [longitude, latitude] of the camera that places `point` in the uncovered area. */
function placementCenterLngLat(point: [number, number], viewZoom: number, insets: Insets): [number, number] {
  const [latitude, longitude] = placementCenter(point, viewZoom, insets);
  return [longitude, latitude];
}

/** Marks on the map container what the camera is doing and whether labels are on. */
function MapViewClasses({ labelsEnabled }: { labelsEnabled: boolean }) {
  const { map } = useMapHandle();
  useEffect(() => {
    const container = map.getContainer();
    container.classList.toggle("show-labels", labelsEnabled);
    // Aircraft shrink with the view, as in the dense layer.
    const scaleAircraft = () => container.style.setProperty("--aircraft-zoom", aircraftZoomScale(map.getZoom()).toFixed(2));
    scaleAircraft();
    map.on("zoom", scaleAircraft);
    // The follow camera nudges the map every second; that is not the map "moving".
    const cameraStart = (event: { follow?: boolean }) => { if (!event.follow) container.classList.add("map-camera-moving"); };
    const cameraEnd = () => container.classList.remove("map-camera-moving");
    map.on("movestart", cameraStart);
    map.on("zoomstart", cameraStart);
    map.on("moveend", cameraEnd);
    return () => {
      map.off("zoom", scaleAircraft);
      map.off("movestart", cameraStart);
      map.off("zoomstart", cameraStart);
      map.off("moveend", cameraEnd);
      container.classList.remove("show-labels", "show-label-detail", "map-camera-moving");
    };
  }, [labelsEnabled, map]);
  return null;
}

/**
 * Progress of the route reveal for one selection, 0 to 1. It reads 0 until the
 * animation starts (so a freshly loaded trace never flashes in full), waits a
 * beat for the camera to settle, then eases in and out.
 */
/** Eases 0 to 1 over `duration` ms once `active`; stays at 0 until then. */
function useRamp(active: boolean, duration: number): number {
  const [value, setValue] = useState(0);
  useEffect(() => {
    if (!active) { setValue(0); return; }
    if (prefersReducedMotion()) { setValue(1); return; }
    const start = performance.now();
    let frame = 0;
    const step = (now: number) => {
      const progress = Math.min(1, (now - start) / duration);
      setValue(1 - (1 - progress) ** 2);
      if (progress < 1) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [active, duration]);
  return value;
}

/** The first `fraction` of a trace, ending on a point interpolated inside its last segment. */
function revealPath(points: TrackPoint[], fraction: number): TrackPoint[] {
  if (fraction >= 1 || points.length < 3) return points;
  const position = fraction * (points.length - 1);
  const whole = Math.floor(position);
  const part = position - whole;
  const drawn = points.slice(0, whole + 1);
  const from = points[whole];
  const to = points[whole + 1];
  if (to && part > 0) {
    drawn.push(from.map((value, index) => {
      // Index 2 is the longitude: go the short way round the 180th meridian.
      const next = index === 2 && typeof value === "number" && typeof to[2] === "number" ? unwrapLongitude(value, to[2]) : to[index];
      return typeof value === "number" && typeof next === "number" ? value + (next - value) * part : value;
    }) as unknown as TrackPoint);
  }
  return drawn;
}

const lineString = (positions: [number, number][], properties: GeoJSON.GeoJsonProperties): GeoJSON.Feature<GeoJSON.LineString> => ({
  type: "Feature", properties, geometry: { type: "LineString", coordinates: unwrapLongitudes(positions).map(([latitude, longitude]) => [longitude, latitude]) },
});

const PROJECTION_LAYERS: LayerSpecification[] = [
  // A wide invisible line makes the thin projection easy to hover.
  { id: LAYERS.projectionHit, type: "line", source: "projection", paint: { "line-color": "#000", "line-width": 18, "line-opacity": 0 } },
  { id: LAYERS.projectionFuture, type: "line", source: "projection", filter: ["==", ["get", "kind"], "future"],
    paint: { "line-color": ["get", "color"], "line-width": 2, "line-opacity": 0.8, "line-dasharray": [5, 6] } },
  { id: LAYERS.projectionHeading, type: "line", source: "projection", filter: ["==", ["get", "kind"], "heading"],
    paint: { "line-color": ["get", "color"], "line-width": 2, "line-opacity": 0.8, "line-dasharray": [2.5, 3.5] } },
];
const PROJECTION_TIPS: Record<string, TranslationKey> = { future: "map.future", heading: "map.heading" };

interface SelectedTrackProps {
  flight: Flight;
  track?: TrackResponse;
  live: LiveAircraft | null;
  theme: MapTheme;
  following: boolean;
  onRelease: () => void;
  replaying: boolean;
}

/**
 * Everything drawn for the selected aircraft: the altitude-coloured trace
 * (revealed from its start to the aircraft on selection), the trace origin,
 * and the follow camera. It ticks on its own clock so the aircraft's other
 * traffic never re-renders with it.
 */
function SelectedTrack({ flight, track, live, theme, replaying, following, onRelease }: SelectedTrackProps) {
  const handle = useMapHandle();
  const { map } = handle;
  const now = useNowSeconds(true);
  const selectedId = flight.icao24.toLowerCase();
  const head = useMemo<[number, number] | null>(() => {
    if (live) return aircraftGlide.sample(live, now)?.position ?? null;
    return flight.latitude != null && flight.longitude != null ? [flight.latitude, flight.longitude] : null;
  }, [flight.latitude, flight.longitude, live, now]);

  const basePoints = useMemo<TrackPoint[]>(() => {
    if (track?.track.icao24 && track.track.icao24.toLowerCase() !== selectedId) return [];
    return (track?.track.path ?? []).filter((point) => Number.isFinite(point[1]) && Number.isFinite(point[2]));
  }, [selectedId, track]);

  // Long traces take a little longer to draw, within a calm range.
  const revealDuration = Math.min(2200, 1200 + basePoints.length * 2);
  const flightKey = `${selectedId}:${flight.primary_time ?? flight.first_seen ?? 0}`;
  const fraction = useTraceReveal(flightKey, basePoints.length > 1, revealDuration, track?.track.source === "skytrace-history");
  const drawnBase = useMemo(() => revealPath(basePoints, fraction), [basePoints, fraction]);
  // The line also fades in over the first part of the reveal.
  const fade = Math.min(1, fraction * 4);
  // The stretch up to the aircraft joins in once the trace is complete, fading
  // in rather than popping.
  const headFade = useRamp(fraction >= 1, 450);
  const baseSegments = useMemo(() => buildAltitudeSegments(drawnBase), [drawnBase]);
  const lastBase = basePoints[basePoints.length - 1];
  // The last stretch joins the end of the trace to the aircraft's position now.
  const headSegment = useMemo<TrackSegment | null>(() => {
    if (replaying || !head || !lastBase || fraction < 1) return null;
    const altitude = live?.baro_altitude ?? lastBase[3];
    return { positions: [[lastBase[1], lastBase[2]], head], color: altitudeColor(altitude) };
  }, [fraction, head, lastBase, live?.baro_altitude, replaying]);
  const firstPoint = basePoints[0];
  const startLook = useMemo(() => routeEndpointIcon("start", theme), [theme]);
  // A partial trace (recent history, or what this browser saw) begins wherever
  // recording started, often mid-climb. Only mark an origin the trace reaches:
  // a full trace, or one that starts on the ground.
  const partialTrace = track?.track.trace_kind === "recent" || track?.track.source === "skytrace-history" || track?.track.source === "this-browser";
  const startsOnGround = firstPoint?.[5] === true;
  const showStart = Boolean(firstPoint && basePoints.length > 1 && fade > 0.5 && (!partialTrace || startsOnGround));

  const halo = mapColors(theme).halo;
  const traceData = useMemo<GeoJSON.FeatureCollection>(() => {
    const features: GeoJSON.Feature[] = [];
    if (drawnBase.length > 1) features.push(lineString(drawnBase.map((point) => [point[1], point[2]] as [number, number]), { kind: "halo", color: halo, opacity: 0.7 * fade }));
    const fixes = recordedFixes(basePoints, fraction);
    if (fixes) features.push(fixes);
    for (const segment of baseSegments) features.push(lineString(segment.positions, { kind: "line", color: segment.color, opacity: 0.96 * fade }));
    if (headSegment) features.push(lineString(headSegment.positions, { kind: "head", color: headSegment.color, opacity: 0.96 * headFade }));
    return { type: "FeatureCollection", features };
  }, [baseSegments, drawnBase, fade, halo, headFade, headSegment, basePoints, fraction]);
  useGeoJsonLayers(handle, "trace", TRACE_LAYERS, traceData);
  useOverlayToken(handle, "trace", traceData.features.length > 0);

  const units = useUnits();
  const fallbackLook = useMemo(
    () => planeIcon({ aircraft: flight, heading: flight.true_track ?? 0, active: true, onGround: flight.on_ground === true, icao24: flight.icao24, airborne: flight.on_ground === false, label: { primary: flight.callsign || flight.registration || flight.icao24.toUpperCase(), secondary: [flight.baro_altitude != null ? flightLevelText(flight.baro_altitude, units) : null, flight.velocity != null ? speedText(flight.velocity, units) : null].filter(Boolean).join(", "), logo: airlineLogo(flight) } }),
    [flight, units],
  );

  const projection = replaying ? null : headingProjection(live ?? flight, now, head);
  const futurePath = replaying ? null : destinationGuide({ ...flight, ...live }, now, head);
  const projectionData = useMemo<GeoJSON.FeatureCollection>(() => {
    if (futurePath) return { type: "FeatureCollection", features: [lineString(futurePath, { kind: "future", color: theme === "dark" ? "#a1a1a6" : "#515154" })] };
    if (projection) return { type: "FeatureCollection", features: [lineString(projection, { kind: "heading", color: mapColors(theme).accent })] };
    return { type: "FeatureCollection", features: [] };
  }, [futurePath, projection, theme]);
  useGeoJsonLayers(handle, "projection", PROJECTION_LAYERS, projectionData);
  useOverlayToken(handle, "future-path", Boolean(futurePath));
  useOverlayToken(handle, "heading-projection", !futurePath && Boolean(projection));
  // A sticky tooltip explains what the dashed line is, wherever it is hovered.
  useEffect(() => {
    const tooltip = sharedTooltip(map.getContainer());
    const move = (event: { point: { x: number; y: number }; features?: Array<{ properties?: Record<string, unknown> }> }) => {
      const kind = String(event.features?.[0]?.properties?.kind ?? "");
      if (PROJECTION_TIPS[kind]) { tooltip.show(translate(PROJECTION_TIPS[kind]), event.point.x, event.point.y); map.getCanvas().style.cursor = "help"; }
    };
    const leave = () => { tooltip.hide(); map.getCanvas().style.cursor = ""; };
    map.on("mousemove", LAYERS.projectionHit, move);
    map.on("mouseleave", LAYERS.projectionHit, leave);
    return () => { map.off("mousemove", LAYERS.projectionHit, move); map.off("mouseleave", LAYERS.projectionHit, leave); tooltip.hide(); map.getCanvas().style.cursor = ""; };
  }, [map]);

  const heading = (live?.true_track ?? flight.true_track ?? 0) - 90;
  const arrowLook = useMemo<MarkerLook>(() => ({ className: "heading-arrow-wrap",
    html: `<span class="heading-arrow" style="transform:rotate(${heading}deg);color:${mapColors(theme).accent}"><svg viewBox="0 0 20 20"><path d="m5 4 9 6-9 6" fill="none" stroke="currentColor" stroke-width="2"/></svg></span>` }), [heading, theme]);

  const followStarted = useRef(false);
  useEffect(() => {
    if (!following) {
      followStarted.current = false;
      return;
    }
    const container = map.getContainer();
    const stopForManualMapUse = (event: PointerEvent) => {
      if (event.target instanceof Element && event.target.closest(".aircraft-marker-wrap, .airport-pin-wrap")) return;
      // Give the pointer back to the visitor as soon as they interact with the map.
      map.stop();
      onRelease();
    };
    container.addEventListener("pointerdown", stopForManualMapUse, true);
    map.on("dragstart", onRelease);
    return () => {
      container.removeEventListener("pointerdown", stopForManualMapUse, true);
      map.off("dragstart", onRelease);
    };
  }, [following, map, onRelease]);
  useEffect(() => {
    if (!following || !head) return;
    const animate = !prefersReducedMotion();
    const insets = getSafeInsets(map);
    if (!followStarted.current) {
      // First frame: close in on the aircraft, then only pan along with it.
      followStarted.current = true;
      const zoom = Math.max(fromGlZoom(map.getZoom()), 9);
      map.stop();
      flyCamera(map, placementCenter(head, zoom, insets), zoom, { animate, duration: 0.9 });
      return;
    }
    // One second of linear pan per one-second tick keeps the aircraft still on screen.
    flyCamera(map, placementCenter(head, fromGlZoom(map.getZoom()), insets), fromGlZoom(map.getZoom()), { animate, duration: 1, linear: true, follow: true });
  }, [following, head, map]);

  return (
    <>
      {!futurePath && projection && <HeadingArrow position={projection[1]} look={arrowLook} />}
      {showStart && firstPoint && <TraceStart position={[firstPoint[1], firstPoint[2]]} look={startLook} altitude={firstPoint[3]} />}
      {!replaying && !live && head && <FallbackAircraft position={head} look={fallbackLook} />}
    </>
  );
}

function HeadingArrow({ position, look }: { position: [number, number]; look: MarkerLook }) {
  const handle = useMapHandle();
  useDomMarker({ handle, position, className: look.className, html: look.html, size: 20, interactive: false });
  return null;
}

function TraceStart({ position, look, altitude }: { position: [number, number]; look: MarkerLook; altitude: TrackPoint[3] }) {
  const handle = useMapHandle();
  const { elementRef } = useDomMarker({ handle, position, className: look.className, html: look.html, size: 26, interactive: false });
  useMarkerTooltip(`<strong>${translate("map.traceStart")}</strong><span class="mono">${escapeHtml(formatAltitude(altitude))}</span>`, elementRef, handle);
  return null;
}

/** The selected aircraft when no live feed carries it: drawn where the flight record says it is. */
function FallbackAircraft({ position, look }: { position: [number, number]; look: MarkerLook }) {
  const handle = useMapHandle();
  const { elementRef } = useDomMarker({ handle, position, className: look.className, html: look.html, size: AIRCRAFT_MARKER_SIZE, interactive: false, zIndex: 900 });
  useLogoOrNothing(elementRef, look);
  return null;
}

/** Faint lines through the positions this page has seen for each aircraft. */
const TRAIL_LAYERS: LayerSpecification[] = [
  { id: LAYERS.trails, type: "line", source: "trails", layout: { "line-cap": "round" }, paint: { "line-color": ["get", "color"], "line-width": 1.5, "line-opacity": 0.5 } },
];

function Trails({ trails }: { trails: Array<{ icao24: string; positions: [number, number][]; color: string }> }) {
  const handle = useMapHandle();
  const data = useMemo<GeoJSON.FeatureCollection>(() => ({
    type: "FeatureCollection",
    features: trails.map((trail) => lineString(trail.positions, { color: trail.color })),
  }), [trails]);
  useGeoJsonLayers(handle, "trails", TRAIL_LAYERS, data);
  useOverlayToken(handle, "trails", trails.length > 0);
  return null;
}

const ACCURACY_LAYERS: LayerSpecification[] = [
  { id: LAYERS.accuracyFill, type: "fill", source: "accuracy", paint: { "fill-color": ["get", "color"], "fill-opacity": 0.08 } },
  { id: LAYERS.accuracyLine, type: "line", source: "accuracy", paint: { "line-color": ["get", "color"], "line-width": 1, "line-opacity": 0.5 } },
];

/** The visitor's position: an accuracy circle and a pulsing dot. */
function UserLocationMarker({ location, theme }: { location: UserLocation; theme: MapTheme }) {
  const handle = useMapHandle();
  const data = useMemo<GeoJSON.FeatureCollection>(() => ({
    type: "FeatureCollection",
    features: [{ type: "Feature", properties: { color: mapColors(theme).accent },
      geometry: { type: "Polygon", coordinates: [circlePolygon([location.latitude, location.longitude], Math.max(location.accuracy, 20))] } }],
  }), [location, theme]);
  useGeoJsonLayers(handle, "accuracy", ACCURACY_LAYERS, data);
  useOverlayToken(handle, "user-location", true);
  const { elementRef } = useDomMarker({ handle, position: [location.latitude, location.longitude], className: USER_LOCATION_LOOK.className, html: USER_LOCATION_LOOK.html, size: 30, zIndex: 300, interactive: false });
  useMarkerTooltip(`<strong>${translate("map.you")}</strong><span class="mono">${translate("map.accuracy", { m: Math.round(location.accuracy) })}</span>`, elementRef, handle);
  return null;
}

interface FlightMapProps {
  /** The open traffic tab: changing it asks for fresh positions. */
  viewKey?: string;
  airportFocusRequest?: number;
  readingDetails?: boolean;
  airport: Airport | null;
  airports?: Airport[];
  nearbyAirports?: Airport[];
  airportCatalogLoading?: boolean;
  airportCatalogError?: boolean;
  onRetryAirportCatalog?: () => void;
  selectedFlight: Flight | null;
  previewFlight?: Flight | null;
  track?: TrackResponse;
  theme: MapTheme;
  filters: MapFilters;
  labelsEnabled: boolean;
  /** Faint lines through the positions this page has seen for each aircraft. */
  trailsEnabled?: boolean;
  liveEnabled: boolean;
  liveAvailable: boolean;
  liveProbePending?: boolean;
  expanded: boolean;
  onToggleLive: () => void;
  onToggleExpanded: () => void;
  onSelectFlight: (flight: Flight) => void;
  onSelectAirport?: (airport: Airport) => void;
  onLiveSnapshot?: (data: LiveFlightsResponse, airportIcao: string | null) => void;
  /** Why the live feed is degraded, so the list can name the real cause. */
  nearbyOpen?: boolean;
  onNearbyOpenChange?: (open: boolean) => void;
  onMapUnavailable?: () => void;
  onSearchFlights?: () => void;
  onBrowseAirports?: () => void;
  onLiveCause?: (cause: LiveCause | null) => void;
  onViewportCenter?: (center: [number, number]) => void;
  /** A shared map position to open on instead of the home airport. */
  initialView?: MapView | null;
  /** Reports the settled centre and zoom after every pan or zoom. */
  onViewChange?: (view: MapView) => void;
  /** The visitor's position once they share it with "Locate me". */
  onUserLocation?: (position: [number, number]) => void;
  /** Changes when the list asks for the visitor's position. */
  locateSignal?: number;
}

export function FlightMap({
  viewKey = "",
  airport,
  airportFocusRequest = 0,
  readingDetails = false,
  airports = [],
  nearbyAirports = [],
  airportCatalogLoading = false,
  airportCatalogError = false,
  onRetryAirportCatalog,
  selectedFlight,
  previewFlight = null,
  track,
  theme,
  filters,
  labelsEnabled,
  trailsEnabled = false,
  liveEnabled,
  liveAvailable,
  liveProbePending = false,
  expanded,
  onToggleLive,
  onToggleExpanded,
  onSelectFlight,
  onSelectAirport,
  onLiveSnapshot,
  onLiveCause,
  nearbyOpen = false,
  onNearbyOpenChange,
  onMapUnavailable,
  onSearchFlights,
  onBrowseAirports,
  onViewportCenter,
  initialView = null,
  onViewChange,
  onUserLocation,
  locateSignal = 0,
}: FlightMapProps) {
  const isMobile = useMediaQuery("(max-width: 900px)");
  const hoverStore = useMemo(() => new AircraftHoverStore(), []);
  const selectFlightAndCloseHover = useCallback((flight: Flight) => {
    // Camera movement can enter another icon under a stationary pointer.
    // A real pointer move re-enables previews after selection.
    hoverStore.suspend();
    onSelectFlight(flight);
  }, [hoverStore, onSelectFlight]);
  const [handle, setHandle] = useState<MapHandle | null>(null);
  const map = handle?.map ?? null;
  const appliedInitialView = useRef(false);
  useEffect(() => {
    if (!map || !initialView || appliedInitialView.current) return;
    appliedInitialView.current = true;
    map.jumpTo({ center: [initialView.longitude, initialView.latitude], zoom: toGlZoom(initialView.zoom) });
  }, [initialView, map]);
  useEffect(() => {
    if (!map || !onViewChange) return;
    const report = () => {
      const center = map.getCenter();
      // Zoom is continuous with the wheel; the shared link keeps two decimals.
      onViewChange({ latitude: center.lat, longitude: center.lng, zoom: Math.round(fromGlZoom(map.getZoom()) * 100) / 100 });
    };
    map.on("moveend", report);
    return () => { map.off("moveend", report); };
  }, [map, onViewChange]);
  const [bounds, setBounds] = useState<Bounds | null>(null);
  // What the visitor actually sees, as opposed to the padded box requested.
  const visibleBoundsRef = useRef<Bounds | null>(null);
  const [visibleBounds, setVisibleBounds] = useState<Bounds | null>(null);
  const handleBounds = useCallback((next: Bounds, visible: Bounds) => {
    visibleBoundsRef.current = visible;
    setVisibleBounds(current => boundsEqual(current, visible) ? current : visible);
    setBounds((current) => (boundsEqual(current, next) ? current : next));
  }, []);
  useEffect(() => {
    if (bounds) onViewportCenter?.([(bounds.lamin + bounds.lamax) / 2, ((bounds.lomin + bounds.lomax) / 2 + 180) % 360 - 180]);
  }, [bounds, onViewportCenter]);
  // Bounds the camera reports are widened and snapped before they become a request.
  const handleVisible = useCallback((visible: Bounds) => handleBounds(requestedBounds(visible), visible), [handleBounds]);
  const t = useT();
  const [mapUnavailable, setMapUnavailable] = useState(false);
  const handleMapUnavailable = useCallback(() => {
    setMapUnavailable(true);
    onMapUnavailable?.();
  }, [onMapUnavailable]);
  // A context lost mid-session usually comes back; if it does not, the user can rebuild the map.
  const satellite = useBasemap() === "satellite";
  const relief = useReliefEnabled();
  const clouds = useCloudsEnabled();
  const densityEnabled = useDensityEnabled();
  const surfaceEnabled = useSurfaceEnabled();
  const tiltEnabled = useTiltEnabled();
  const [contextLost, setContextLost] = useState(false);
  const [mapEpoch, setMapEpoch] = useState(0);
  const [restartView, setRestartView] = useState<{ center: [number, number]; zoom: number } | null>(null);
  const restartMap = useCallback(() => {
    const current = handle?.map;
    if (current) {
      const center = current.getCenter();
      setRestartView({ center: [center.lat, center.lng], zoom: fromGlZoom(current.getZoom()) });
    }
    setContextLost(false);
    setMapEpoch((value) => value + 1);
  }, [handle]);
  const [locateRequest, setLocateRequest] = useState(0);
  const [locateZoom, setLocateZoom] = useState(11);
  const [fitRequest, setFitRequest] = useState(0);
  // Follow keeps the selected aircraft centred as it moves, like FR24's
  // follow mode. It ends when the user drags the map or picks another aircraft.
  const [followingIcao24, setFollowingIcao24] = useState<string | null>(null);
  const releaseFollow = useCallback(() => setFollowingIcao24(null), []);
  const followedIcao24 = selectedFlight?.icao24;
  const following = Boolean(followedIcao24 && followingIcao24 === followedIcao24);
  const toggleFollowing = useCallback(() => {
    setFollowingIcao24((current) => current === followedIcao24 ? null : followedIcao24 ?? null);
  }, [followedIcao24]);
  const [userLocation, setUserLocation] = useState<UserLocation | null>(null);
  const nearbyControl = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!nearbyOpen) return;
    const dismiss = (event: PointerEvent) => {
      if (!nearbyControl.current?.contains(event.target as Node)) onNearbyOpenChange?.(false);
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.stopPropagation();
      onNearbyOpenChange?.(false);
      nearbyControl.current?.querySelector("button")?.focus();
    };
    document.addEventListener("pointerdown", dismiss);
    document.addEventListener("keydown", escape, true);
    return () => {
      document.removeEventListener("pointerdown", dismiss);
      document.removeEventListener("keydown", escape, true);
    };
  }, [nearbyOpen, onNearbyOpenChange]);
  const [locationError, setLocationError] = useState<LocationError | null>(null);
  const airportIcaoRef = useRef<string | null>(airport?.icao ?? null);
  useEffect(() => {
    airportIcaoRef.current = airport?.icao ?? null;
  }, [airport?.icao]);
  const { liveState, requestLiveRefresh } = useLiveTraffic({
    bounds, visibleBoundsRef, liveAvailable, liveEnabled, liveProbePending,
  });
  useRefreshOnChange(`${viewKey}|${JSON.stringify(filters)}`, requestLiveRefresh);

  const displayedLiveData = liveState.data;
  const hasLiveSnapshot = Boolean(displayedLiveData?.states.length);
  const displayedLiveStates = useMemo(() => {
    const states = displayedLiveData?.states ?? NO_AIRCRAFT;
    return visibleBounds ? states.filter(aircraft => isAircraftInBounds(aircraft, visibleBounds)) : states;
  }, [displayedLiveData, visibleBounds]);
  useEffect(() => {
    if (displayedLiveData) onLiveSnapshot?.({ ...displayedLiveData, states: displayedLiveStates, count: displayedLiveStates.length }, airportIcaoRef.current);
  }, [displayedLiveData, displayedLiveStates, onLiveSnapshot]);
  const selectedCandidate = useMemo(
    () => selectedFlight ? displayedLiveStates.find(aircraft => aircraft.icao24.toLowerCase() === selectedFlight.icao24.toLowerCase()) ?? null : null,
    [displayedLiveStates, selectedFlight],
  );
  const selectedLive = useMemo(() => selectedFlight && selectedCandidate && sameLiveFlight(selectedFlight, selectedCandidate)
    ? withNewerFix(selectedCandidate, selectedFlight) : null, [selectedCandidate, selectedFlight]);
  const liveSelection = selectedFlight && selectedFlight.data_source !== "scheduled" && selectedFlight.data_source !== "opensky"
    && (selectedFlight.data_source === "live-nearby" || selectedFlight.primary_time === 0);
  const selectedIcao24 = liveSelection && (!selectedCandidate || selectedLive) ? selectedFlight.icao24.toLowerCase() : null;
  const filteredStates = useMemo(() => filterAircraft(displayedLiveStates, filters), [displayedLiveStates, filters]);
  // The filters narrow the map and keep the aircraft the user is looking at.
  const visibleStates = useMemo(() => !selectedLive ? filteredStates
    : filteredStates.includes(selectedCandidate!) ? filteredStates.map(aircraft => aircraft === selectedCandidate ? selectedLive : aircraft)
    : [...filteredStates, selectedLive], [filteredStates, selectedCandidate, selectedLive]);
  // A broad viewport can contain thousands of aircraft. Keep the detailed
  // plane icons for normal views, then switch to the map's WebGL layer so
  // zooming out does not turn every aircraft into a DOM subtree.
  // While a replay runs, the selected aircraft is drawn at its past position only.
  const replaying = useReplayActive();
  const trafficStates = useMemo(() => replaying && selectedFlight
    ? visibleStates.filter(aircraft => aircraft.icao24.toLowerCase() !== selectedFlight.icao24.toLowerCase())
    : visibleStates, [replaying, selectedFlight, visibleStates]);
  const denseTraffic = visibleStates.length > DENSE_AIRCRAFT_THRESHOLD;
  // Trails come from successive live snapshots, so they cost no request and
  // start when the page opens. Only airborne aircraft keep one.
  const trailPointsRef = useRef(new Map<string, [number, number][]>());
  const [trails, setTrails] = useState<Array<{ icao24: string; positions: [number, number][]; color: string }>>([]);
  useEffect(() => {
    if (!trailsEnabled) {
      // Runs on every live refresh while off: keep the same array so the map
      // does not re-render for nothing.
      trailPointsRef.current.clear();
      setTrails((current) => (current.length ? [] : current));
      return;
    }
    const next = new Map<string, [number, number][]>();
    for (const aircraft of displayedLiveStates) {
      if (aircraft.latitude == null || aircraft.longitude == null || aircraft.on_ground) continue;
      const points = trailPointsRef.current.get(aircraft.icao24) ?? [];
      const last = points[points.length - 1];
      const point: [number, number] = [aircraft.latitude, aircraft.longitude];
      const moved = !last || Math.abs(last[0] - point[0]) + Math.abs(last[1] - point[1]) > 0.002;
      next.set(aircraft.icao24, moved ? [...points, point].slice(-TRAIL_POINTS) : points);
    }
    trailPointsRef.current = next;
    setTrails(displayedLiveStates.flatMap((aircraft) => {
      const positions = next.get(aircraft.icao24);
      return positions && positions.length > 1
        ? [{ icao24: aircraft.icao24, positions, color: altitudeColor(aircraft.baro_altitude ?? aircraft.geo_altitude) }]
        : [];
    }));
  }, [displayedLiveStates, trailsEnabled]);
  const filteredCount = filteredStates.length;
  const hiddenByFilters = displayedLiveStates.length - filteredCount;
  const liveStatus = liveState.cause && !(liveState.fetching && liveState.loadedTiles === 0 && !hasLiveSnapshot)
    ? describeLiveStatus({ count: filteredCount, cause: liveState.cause, reducedCoverage: liveState.reducedCoverage ?? null })
    : liveState.error || liveState.failedTiles > 0
    ? hasLiveSnapshot ? translate("mapui.delayed", { count: filteredCount }) : translate("mapui.tempDown")
    : liveState.fetching && !hasLiveSnapshot
      ? translate("mapui.scanning")
      : translate("live.statusCount", { count: filteredCount });

  const reportedCause = liveState.cause ?? null;
  useEffect(() => {
    onLiveCause?.(reportedCause);
  }, [onLiveCause, reportedCause]);

  const handleLocationFound = useCallback((location: UserLocation) => {
    setUserLocation(location);
    setLocationError(null);
    onUserLocation?.([location.latitude, location.longitude]);
  }, [onUserLocation]);
  const handleLocationError = useCallback((message: LocationError) => {
    setLocationError(message);
  }, []);
  const requestLocation = useCallback(() => {
    setLocationError(null);
    setLocateZoom(11);
    setLocateRequest((value) => value + 1);
  }, []);
  useEffect(() => {
    if (!locateSignal) return;
    setLocationError(null);
    setLocateZoom(9);
    setLocateRequest((value) => value + 1);
  }, [locateSignal]);
  const closestAirports = useMemo(() => userLocation
    ? nearestAirports(nearbyAirports, [userLocation.latitude, userLocation.longitude]) : [], [nearbyAirports, userLocation]);
  const hasTrace = Boolean(track?.track.path && track.track.path.length > 1);

  useEffect(() => {
    function handleShortcuts(event: KeyboardEvent) {
      if (event.metaKey || event.ctrlKey || event.altKey || !selectedFlight) return;
      if (event.target instanceof Element && event.target.closest("input, textarea, select, [contenteditable='true']")) return;
      if (event.key.toLowerCase() === "f") toggleFollowing();
      else if (event.key.toLowerCase() === "r" && hasTrace) setFitRequest((value) => value + 1);
    }
    window.addEventListener("keydown", handleShortcuts);
    return () => window.removeEventListener("keydown", handleShortcuts);
  }, [hasTrace, selectedFlight, toggleFollowing]);

  const weatherOn = useWeatherCount() > 0;

  return (
    <section className="map-surface" aria-label={t("map.aria")} inert={readingDetails && isMobile}>
      <MapCanvas key={mapEpoch} theme={theme}
        initialView={restartView ?? (initialView ? { center: [initialView.latitude, initialView.longitude], zoom: initialView.zoom } : undefined)}
        onUnavailable={handleMapUnavailable} onReady={setHandle}
        onContextLost={() => setContextLost(true)} onContextRestored={() => setContextLost(false)}>
        {(satellite || relief || clouds) && <Suspense fallback={null}><OverlayLayers /></Suspense>}
        {satellite && <Suspense fallback={null}><SatelliteLabels /></Suspense>}
        {densityEnabled && <Suspense fallback={null}><DensityLayer aircraft={visibleStates} /></Suspense>}
        {tiltEnabled && <Suspense fallback={null}><TiltView /></Suspense>}
        {surfaceEnabled && <Suspense fallback={null}><SurfaceLayer airport={airport ?? null} /></Suspense>}
        <RadarLayer />
        {weatherOn && <Suspense fallback={null}><WeatherOverlay /></Suspense>}
        <FrameListener />
        {selectedFlight && <ReplayMarker path={track?.track.path} size={AIRCRAFT_MARKER_SIZE} keepInSight={keepInFreeArea} look={(heading, onGround) => planeIcon({ aircraft: selectedFlight, heading, onGround, active: true, airborne: !onGround, icao24: selectedFlight.icao24 })} />}
        {selectedFlight && <ScrubMarker path={track?.track.path} />}
        <BoundsReporter onBounds={handleVisible} />
        <MapViewClasses labelsEnabled={labelsEnabled} />
        <MapController
          airport={airport}
          airportFocusRequest={airportFocusRequest}
          flight={selectedFlight}
          track={track}
          fitRequest={fitRequest}
          locateRequest={locateRequest}
          locateZoom={locateZoom}
          onLocationFound={handleLocationFound}
          onLocationError={handleLocationError}
          onPrefetch={handleVisible}
        />
        <AircraftSelectionBridge aircraft={displayedLiveStates} onSelect={selectFlightAndCloseHover} />
        {onSelectAirport && <AirportPins airports={airports} activeIcao={airport?.icao ?? null} onSelect={onSelectAirport} />}
        {selectedFlight && selectedFlight.data_source !== "scheduled" && <SelectedTrack flight={selectedFlight} track={track} live={selectedLive} theme={theme} replaying={replaying} following={following && !replaying} onRelease={releaseFollow} />}
        {trailsEnabled && !denseTraffic && <Trails trails={trails.filter((trail) => trail.icao24 !== selectedIcao24)} />}
        <TrafficAircraft aircraft={trafficStates} selectedId={selectedIcao24} followedId={following ? followingIcao24 : null} previewId={previewFlight?.icao24}
          labelsEnabled={labelsEnabled} dense={denseTraffic} theme={theme} onSelect={selectFlightAndCloseHover} hoverStore={hoverStore} />
        {userLocation && <UserLocationMarker location={userLocation} theme={theme} />}
      </MapCanvas>
      {contextLost && !mapUnavailable && <div className="map-unavailable" role="alert">
        <strong>{t("map.contextLostTitle")}</strong>
        <span>{t("map.contextLostBody")}</span>
        <div><button type="button" className="text-button" onClick={restartMap}>{t("map.rebuild")}</button></div>
      </div>}
      {mapUnavailable && <div className="map-unavailable" role="alert">
        <strong>{t("map.unavailableTitle")}</strong>
        <span>{t("map.unavailableBody")}</span>
        <div>
          <button type="button" className="text-button" onClick={onSearchFlights}>{t("map.searchFlights")}</button>
          <button type="button" className="text-button" onClick={onBrowseAirports}>{t("map.browseAirports")}</button>
        </div>
      </div>}

      <AircraftHoverPreview store={hoverStore} />

      <div className="nearby-airports-control" ref={nearbyControl}>
        <button type="button" className="toolbar-button" aria-label={t("toolbar.nearby")} aria-expanded={nearbyOpen} aria-controls="nearby-airports-panel" onClick={() => {
          onNearbyOpenChange?.(!nearbyOpen);
          if (!nearbyOpen && !userLocation) requestLocation();
        }}><MapPin size={14} aria-hidden="true" /><span>{t("toolbar.nearby")}</span></button>
        {nearbyOpen && <section id="nearby-airports-panel" className="nearby-airports-panel" aria-label={t("toolbar.nearby")}>
          <header className="map-menu-header"><strong>{t("near.title")}</strong><button type="button" className="icon-button" aria-label={t("toolbar.close", { name: t("toolbar.nearby") })} onClick={() => { onNearbyOpenChange?.(false); nearbyControl.current?.querySelector("button")?.focus(); }}>×</button></header>
          {!userLocation ? <p role="status">{locationError ? t(locationError) : t("above.locating")}</p>
            : airportCatalogLoading ? <p role="status">{t("near.loading")}</p>
            : airportCatalogError ? <p role="status">{t("near.failed")} <button type="button" onClick={onRetryAirportCatalog}>{translate("mapui.retry")}</button></p>
            : closestAirports.length === 0 ? <p>{t("near.none")}</p>
            : <><p>{t("near.from")}{userLocation.accuracy >= 1 ? `, ±${Math.round(userLocation.accuracy)} m` : ""}</p><ol>{closestAirports.map(({ airport: nearby, distance }) => (
              <li key={nearby.icao}><button type="button" onClick={() => { onSelectAirport?.(nearby); onNearbyOpenChange?.(false); }}>
                <span><b>{nearby.iata || nearby.icao}</b><span>{nearby.name}</span></span><small>{distanceText(distance)}</small>
              </button></li>
            ))}</ol></>}
          <button type="button" className="popover-reset" onClick={requestLocation}>{t(userLocation ? "mapui.updateLocation" : "near.retry")}</button>
        </section>}
      </div>

      {!mapUnavailable && <div className={`map-status ${!liveAvailable ? "offline" : !liveEnabled || liveState.cause ? "paused" : "active"}`} aria-live="polite">
        <strong>{!liveAvailable ? translate("mapui.offline") : !liveEnabled ? translate("mapui.paused") : liveState.cause ? translate(liveState.reducedCoverage ? "mapui.partial" : "mapui.stale") : translate("mapui.live")}</strong>
        <span className="map-status-copy">{!liveAvailable ? translate("mapui.down") : !liveEnabled ? translate("mapui.trafficPaused") : liveStatus}</span>
        {hiddenByFilters > 0 && <span className="map-status-filter">{translate("mapui.hidden", { n: hiddenByFilters })}</span>}
        {liveEnabled && liveState.fetching && liveState.totalTiles > 1 && <span className="live-coverage-progress" aria-hidden="true"><span style={{ transform: `scaleX(${Math.max(0.04, liveState.loadedTiles / liveState.totalTiles)})` }} /></span>}
        {liveEnabled && (liveState.error || liveState.failedTiles > 0) && <button type="button" className="live-retry" onClick={requestLiveRefresh}>{translate("airportBoard.retry")}</button>}
      </div>}

      <div className="map-controls" role="group" aria-label={translate("mapui.controls")}>
        <div className="map-control-group map-zoom-group">
          <button type="button" onClick={() => map?.zoomIn()} aria-label={translate("mapui.zoomIn")} title={translate("mapui.zoomIn")}><Plus size={17} /></button>
          <button type="button" onClick={() => map?.zoomOut()} aria-label={translate("mapui.zoomOut")} title={translate("mapui.zoomOut")}><Minus size={17} /></button>
        </div>
        <div className="map-control-group">
          <button type="button" className={userLocation ? "location-active" : ""} onClick={requestLocation} aria-label={translate("mapui.locate")} title={userLocation ? translate("mapui.updateLocation") : translate("mapui.locate")}><LocateFixed size={17} /></button>
          <button type="button" disabled={!liveAvailable} onClick={onToggleLive} aria-label={liveEnabled ? translate("mapui.pause") : translate("mapui.resume")} title={liveAvailable ? (liveEnabled ? translate("mapui.pause") : translate("mapui.resume")) : translate("mapui.down")}>
            {liveEnabled ? <Pause size={17} /> : <Play size={17} />}
          </button>
          <button type="button" onClick={onToggleExpanded} aria-label={expanded ? translate("mapui.showPanels") : translate("mapui.hidePanels")} title={expanded ? translate("mapui.showPanels") : translate("mapui.fullMap")}>
            {expanded ? <Minimize2 size={17} /> : <Maximize2 size={17} />}
          </button>
        </div>
        {selectedFlight && (
          <div className="map-control-group">
            <button
              type="button"
              className={following ? "follow-active" : ""}
              onClick={toggleFollowing}
              aria-pressed={following}
              aria-label={following ? translate("mapui.unfollow") : translate("mapui.follow")}
              title={following ? translate("mapui.unfollowKey") : translate("mapui.followKey")}
            >
              <Navigation size={16} />
            </button>
            <button type="button" disabled={!hasTrace} onClick={() => setFitRequest((value) => value + 1)} aria-label={translate("mapui.fullRoute")} title={translate("mapui.fullRouteKey")}><Route size={17} /></button>
          </div>
        )}
      </div>
      {locationError && <div className="location-status" role="status">{t(locationError)}</div>}
    </section>
  );
}
