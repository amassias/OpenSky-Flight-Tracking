import { useLanguage, useT } from "../shared/i18n";
import { useMediaQuery } from "../shared/hooks/useMediaQuery";
import { Suspense, lazy, useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import { listEmptyMessage, type LiveCause } from "../features/map/liveStatus";
import { flushSync } from "react-dom";
import { useQuery } from "@tanstack/react-query";
import { AnimatePresence, motion } from "motion/react";
import { Filter, Play, TriangleAlert } from "../shared/components/icons";
import { CloudRain, List, Sliders, WidgetsIcon } from "../shared/components/customIcons";
import { sameLiveFlight, withNewerFix } from "../features/flights/flightTelemetry";
import { mergeFlightDetails } from "../features/flights/flightDetails";
import { aircraftPhoto, api, readableApiError } from "../shared/api";
import type { AirportView } from "../features/airports/components/AirportTab";
import { FlightList } from "../features/flights/components/FlightList";
import { useWatchAlerts } from "../features/alerts/useWatchAlerts";
import { translate } from "../shared/i18n";
import { WATCHLIST_LIMIT, isWatched, restoreWatch, toggleWatch, watchEntryFor, type WatchEntry } from "../features/alerts/watchlist";
import { FlightMap } from "../features/map/components/FlightMap";
import { JetIcon } from "../features/jet/JetIcon";
import { MapDock, type DockItem, type MapMenu } from "../features/map/components/MapDock";
import { shownWidgets, type WidgetPreferences } from "../features/widgets/widgetCatalogue";
import { replayBounds, replayPoints, startReplay, stopReplay, useReplayActive } from "../features/flights/replay";
import { useWeatherCount } from "../features/weather/weatherState";
import { PANEL_SPRING, LEAVE, SHEET_SPRING } from "../shared/springs";
import { OmniSearch } from "./components/OmniSearch";
import { PanelBoundary } from "../shared/components/PanelBoundary";
import { useFlightTrack } from "../features/flights/hooks/useFlightTrack";
import { newerFix, useSelectedFix } from "../features/flights/hooks/useSelectedFix";
import { preloadable } from "../shared/preloadable";
import { Topbar } from "./components/Topbar";
import { TrafficPanel, type TrafficTab } from "./components/TrafficPanel";
import { usePersistentState } from "../shared/hooks/usePersistentState";
import { getUnits, setUnits } from "../shared/units";
import { NO_FILTERS, activeFilterCount, filterAircraft } from "../features/map/mapFilters";
import type { Airport, Flight, FlightMode, LiveAircraft, LiveFlightsResponse, MapTheme } from "../shared/types";
import { emergencyInfo, liveAircraftToFlight, todayUtc } from "../shared/utils";

// Panels that only appear after an interaction load on demand, keeping them out of the entry chunk.
const AirportTab = lazy(() => import("../features/airports/components/AirportTab").then(module => ({ default: module.AirportTab })));
// Warm flight details only at idle; the less common airport panel loads on demand.
const [FlightDetails, preloadFlightDetails] = preloadable(() => import("../features/flights/components/FlightDetails").then(module => module.FlightDetails));
if (typeof window !== "undefined") {
  const prefetch = () => preloadFlightDetails().catch(() => undefined);
  if (window.requestIdleCallback) window.requestIdleCallback(prefetch);
  else setTimeout(prefetch, 2000);
}
import { embedMode } from "./embed";
import { buildUrlQuery, readSharedReplay } from "./urlState";
import { useMapFilterState } from "./useMapFilterState";
import { deriveAirportBoard, liveSnapshotSummary } from "./liveBoard";
import { useMapViewState } from "./useMapViewState";
import { opensOnHome, rememberHome, type HomeState } from "./homeVisit";
import type { HomeExit } from "./components/Home";
import { LiveValue } from "../shared/components/LiveValue";
const [Home, preloadHome] = preloadable(() => import("./components/Home").then(module => module.Home));
if (typeof window !== "undefined" && opensOnHome(window.location)) preloadHome().catch(() => undefined);
const Onboarding = lazy(() => import("./components/Onboarding").then(module => ({ default: module.Onboarding })));
const WatchList = lazy(() => import("../features/alerts/components/WatchList").then(module => ({ default: module.WatchList })));
const GlobalAlerts = lazy(() => import("../features/alerts/components/GlobalAlerts").then(module => ({ default: module.GlobalAlerts })));
const FiltersPanel = lazy(() => import("../features/map/components/FiltersPanel").then(module => ({ default: module.FiltersPanel })));
const JetPanel = lazy(() => import("../features/jet/JetPanel"));
const SettingsPanel = lazy(() => import("../features/map/components/SettingsPanel").then(module => ({ default: module.SettingsPanel })));
const Widgets = lazy(() => import("../features/widgets/Widgets").then(module => ({ default: module.Widgets })));
const WidgetsPanel = lazy(() => import("../features/widgets/WidgetsPanel").then(module => ({ default: module.WidgetsPanel })));
const WeatherPanel = lazy(() => import("../features/weather/components/WeatherPanel").then(module => ({ default: module.WeatherPanel })));
const HourlyTraffic = lazy(() => import("../features/airports/components/HourlyTraffic").then(module => ({ default: module.HourlyTraffic })));
const ShortcutsDialog = lazy(() => import("./components/ShortcutsDialog").then(module => ({ default: module.ShortcutsDialog })));

interface FlightRequest {
  airport: Airport;
  date: string;
  mode: FlightMode;
}

interface LiveFallbackSnapshot {
  airportIcao: string | null;
  data: LiveFlightsResponse;
}

const FAVORITE_LIMIT = 8;
/** The interface has arrived by then: see .home-leaving in motion.css. */
const HOME_LEAVE_MS = 900;
/** Above this many aircraft in view the map cannot be explored by keyboard: offer the list directly. */
const DENSE_MAP_AIRCRAFT = 50;
const THEME_COLORS: Record<MapTheme, string> = { dark: "#0b0b0c", light: "#f5f5f7" };

/** First visit follows the operating system; a choice made in the app wins afterwards. */
function systemTheme(): MapTheme {
  return typeof window !== "undefined" && window.matchMedia?.("(prefers-color-scheme: light)").matches ? "light" : "dark";
}

function isTyping(target: EventTarget | null) {
  return target instanceof Element && Boolean(target.closest("input, textarea, select, [contenteditable='true']"));
}

export function App() {
  const t = useT();
  const language = useLanguage();
  const mobile = useMediaQuery("(max-width: 900px)");
  /** Wide enough for the widgets beside an open traffic panel. */
  const roomy = useMediaQuery("(min-width: 1181px)");
  const [initialTheme] = useState(systemTheme);
  const [initialParams] = useState(() => new URLSearchParams(window.location.search));
  const [theme, setTheme] = usePersistentState<MapTheme>("skytrace-theme", initialTheme);
  const [favorites, setFavorites] = usePersistentState<Airport[]>("skytrace-favorites", []);
  const [recent, setRecent] = usePersistentState<Airport[]>("skytrace-recent", []);
  const [watchlist, setWatchlist] = usePersistentState<WatchEntry[]>("skytrace-watchlist", []);
  const [liveEnabled, setLiveEnabled] = usePersistentState("skytrace-live", true);
  const [labelsEnabled, setLabelsEnabled] = usePersistentState("skytrace-labels", true);
  const [trailsEnabled, setTrailsEnabled] = usePersistentState("skytrace-trails", false);
  const [favoriteAirportsOnly, setFavoriteAirportsOnly] = usePersistentState("skytrace-favorite-airports-only", false);
  const [airportPinsEnabled, setAirportPinsEnabled] = usePersistentState("skytrace-airport-pins", true);
  const [trafficOpen, setTrafficOpen] = usePersistentState("skytrace-traffic-open", window.innerWidth > 900);
  const [widgetPreferences, setWidgetPreferences] = usePersistentState<WidgetPreferences>("skytrace-widgets", {});
  const weatherCount = useWeatherCount();
  const [mapMenu, setMapMenu] = useState<MapMenu>(null);
  const [tourOpen, setTourOpen] = useState(false);
  const closeTour = useCallback(() => setTourOpen(false), []);
  const [home, setHome] = useState<HomeState>(() => opensOnHome(window.location) ? "open" : "closed");
  const [homeExit, setHomeExit] = useState<HomeExit>("map");
  /** One page per visit: the logo can be pressed while the previous one is still on its way out. */
  const [homeVisit, setHomeVisit] = useState(0);
  const { filters, sharedFilters, setFilters } = useMapFilterState(initialParams);
  const deferredFilters = useDeferredValue(filters);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const closeShortcuts = useCallback(() => setShortcutsOpen(false), []);
  const [tab, setTab] = useState<TrafficTab>(initialParams.get("airport") ? "airport" : "live");
  const [homeAirport, setHomeAirport] = useState<Airport | null>(null);
  const [date, setDate] = useState(initialParams.get("date") || todayUtc());
  const [mode, setMode] = useState<FlightMode>(initialParams.get("mode") === "arrival" ? "arrival" : "departure");
  // The live board needs no history access, so it is the default airport view.
  const [airportView, setAirportView] = useState<AirportView>(initialParams.get("view") === "history" ? "history" : "live");
  const [request, setRequest] = useState<FlightRequest | null>(null);
  const [airportFocusRequest, setAirportFocusRequest] = useState(0);
  const [sharedReplay] = useState(() => readSharedReplay(initialParams));
  const [replayFlight] = useState<Flight | null>(() => sharedReplay ? {
    icao24: sharedReplay.icao24, callsign: sharedReplay.callsign,
    primary_time: sharedReplay.flightTime, data_source: "opensky", status: "unknown",
  } : null);
  const [selectedFlight, setSelectedFlight] = useState<Flight | null>(replayFlight);
  const replayTime = selectedFlight === replayFlight ? sharedReplay?.replayTime : undefined;
  const [sheetExpanded, setSheetExpanded] = useState(false);
  const [mapExpanded, setMapExpanded] = useState(false);
  // Each notice gets its own id so repeating a message replays it and restarts
  // the dismiss timer instead of being swallowed as an identical state update.
  const [toast, setToastState] = useState<{ id: number; message: string } | null>(null);
  const setToast = useCallback((message: string | null) => {
    setToastState(message ? { id: Date.now(), message } : null);
  }, []);
  const [searchFocusRequest, setSearchFocusRequest] = useState(0);
  const [previewFlight, setPreviewFlight] = useState<Flight | null>(null);
  const [liveFallbackSnapshot, setLiveFallbackSnapshot] = useState<LiveFallbackSnapshot | null>(null);
  const [mapCenter, setMapCenter] = useState<[number, number] | null>(null);
  const [userPosition, setUserPosition] = useState<[number, number] | null>(null);
  // "Above me": the live list measures from the visitor instead of the map centre.
  const [aboveMe, setAboveMe] = useState(false);
  const [locateSignal, setLocateSignal] = useState(0);
  const toggleAboveMe = () => {
    if (!aboveMe) setLocateSignal(value => value + 1);
    setAboveMe(!aboveMe);
  };
  const { sharedView, mapView, urlTracksMapRef, latestViewRef, handleViewChange } = useMapViewState(initialParams);
  const restoredAirport = useRef(false);
  const restoredFlight = useRef(Boolean(replayFlight));

  const [mapUnavailable, setMapUnavailable] = useState(false);
  const markMapUnavailable = useCallback(() => setMapUnavailable(true), []);
  const focusSearch = () => setSearchFocusRequest(value => value + 1);
  const browseAirports = () => {
    setMapExpanded(false);
    setTrafficOpen(true);
    setTab("airport");
    requestAnimationFrame(() => document.getElementById("traffic-tab-airport")?.focus());
  };

  /** The logo, once it has opened the home page: hidden meanwhile, it loses the focus and takes it back on the way out. */
  const homeOpener = useRef<HTMLElement | null>(null);
  function leaveHome(exit: HomeExit) {
    rememberHome();
    setHomeExit(exit);
    setHome("leaving");
    if (exit === "search") focusSearch();
    else if (exit === "airport") browseAirports();
    else if (exit === "above") { setTab("live"); setTrafficOpen(true); if (!aboveMe) toggleAboveMe(); }
  }
  useEffect(() => {
    // The interface is hidden behind the home page: without the page, show the interface.
    if (home === "open") preloadHome().catch(() => setHome("closed"));
    if (home !== "leaving") return;
    if (homeExit === "map") homeOpener.current?.focus({ preventScroll: true });
    homeOpener.current = null;
    const timer = window.setTimeout(() => {
      setHome("closed");
      // The tour measures the interface, so it waits until every part is in place.
      if (homeExit === "tour") setTourOpen(true);
    }, HOME_LEAVE_MS);
    return () => window.clearTimeout(timer);
  }, [home, homeExit]);

  const [liveCause, setLiveCause] = useState<LiveCause | null>(null);
  const handleLiveSnapshot = useCallback((data: LiveFlightsResponse, airportIcao: string | null) => {
    setLiveFallbackSnapshot({ data, airportIcao });
  }, []);

  const health = useQuery({ queryKey: ["health"], queryFn: ({ signal }) => api.health(signal), retry: false, refetchInterval: query => query.state.status === "error" ? 30_000 : false });
  const initialCode = initialParams.get("airport");
  const initialAirport = useQuery({
    queryKey: ["initial-airport", initialCode],
    queryFn: ({ signal }) => api.searchAirports(initialCode!, signal),
    enabled: Boolean(initialCode),
    staleTime: Infinity,
  });
  // An URL deep-link already has a precise airport request in flight. Defer
  // the optional popular-airports payload until that first screen is resolved
  // so a cold Vercel function is not asked to load the same CSV twice at once.
  const popular = useQuery({
    queryKey: ["popular-airports"],
    queryFn: ({ signal }) => api.popularAirports(signal),
    enabled: !initialCode || !initialAirport.isPending,
  });
  // Start the map feed while the health probe is still in flight. Production
  // can serve a live fallback even when the probe itself is cold; if the
  // probe later confirms that live data is disabled, the map effect aborts.
  // A probe that fails says nothing about the feed: only an explicit "no" stops it.
  const liveAvailable = health.data?.live_available ?? health.data?.credentials_configured ?? true;

  useEffect(() => {
    if (restoredAirport.current) return;

    if (request) { restoredAirport.current = true; return; }
    if (initialCode) {
      // A failed lookup keeps the link: the notice on the map offers to try again.
      if (initialAirport.isLoading || initialAirport.isError) return;
      const fromUrl = initialAirport.data?.find((airport) => airport.icao === initialCode.toUpperCase());
      if (fromUrl) {
        restoredAirport.current = true;
        setHomeAirport(fromUrl);
        setRequest({ airport: fromUrl, date, mode });
        setTrafficOpen(true);
        return;
      }
    }

    // Nothing to restore: open the map on the last airport used, or a busy hub.
    if (popular.data?.length) {
      restoredAirport.current = true;
      setHomeAirport(recent[0] || popular.data.find((airport) => airport.icao === "LFPG") || popular.data[0]);
    }
  }, [date, initialAirport.data, initialAirport.isError, initialAirport.isLoading, initialCode, mode, popular.data, recent, request, setTrafficOpen]);

  const flights = useQuery({
    queryKey: ["flights", request?.airport.icao, request?.date, request?.mode],
    queryFn: ({ signal }) => api.flights(request!.airport.icao, request!.date, request!.mode, signal),
    enabled: Boolean(request) && airportView === "history",
    staleTime: 5 * 60_000,
    gcTime: 30 * 60_000,
    retry: false,
  });

  useEffect(() => {
    const requestedIcao24 = initialParams.get("icao24");
    if (restoredFlight.current || !requestedIcao24 || selectedFlight || !flights.data?.flights.length) return;
    // An airframe can leave the same airport twice in a day: the time in the link says which flight.
    const sameAirframe = flights.data.flights.filter((flight) => flight.icao24 === requestedIcao24.toLowerCase());
    const match = sameAirframe.find((flight) => flight.primary_time === Number(initialParams.get("time"))) ?? sameAirframe[0];
    if (match) { restoredFlight.current = true; setSelectedFlight(match); }
  }, [flights.data, initialParams, selectedFlight]);

  // A shared link to a live aircraft (no airport, or the live airport board)
  // looks the aircraft up directly instead of waiting for it to scroll into
  // the map view; only recorded-history links resolve through the flight list.
  const sharedIcao24 = !initialCode || initialParams.get("view") !== "history" ? initialParams.get("icao24") : null;
  const sharedFlight = useQuery({
    queryKey: ["shared-flight", sharedIcao24],
    queryFn: ({ signal }) => api.flightInfo(sharedIcao24!.toLowerCase(), undefined, signal),
    enabled: Boolean(sharedIcao24) && !restoredFlight.current && initialParams.get("scheduled") !== "1",
    staleTime: Infinity,
    retry: false,
  });
  useEffect(() => {
    if (restoredFlight.current || !sharedIcao24 || initialParams.get("scheduled") !== "1") return;
    restoredFlight.current = true;
    setSelectedFlight({ icao24: sharedIcao24.toLowerCase(), callsign: initialParams.get("callsign") || sharedIcao24.toUpperCase(), registration: initialParams.get("registration"), primary_time: 0, data_source: "scheduled", status: "unknown" });
  }, [initialParams, sharedIcao24]);
  useEffect(() => {
    if (restoredFlight.current || !sharedFlight.data) return;
    restoredFlight.current = true;
    const { success: _success, ...info } = sharedFlight.data;
    void _success;
    setSelectedFlight({ ...info, callsign: info.callsign || sharedIcao24!.toUpperCase(), primary_time: 0, data_source: "live-nearby" } as Flight);
  }, [initialParams, sharedFlight.data, sharedIcao24]);

  const route = useQuery({
    queryKey: ["flight-route", selectedFlight?.callsign],
    queryFn: ({ signal }) => api.flightRoute(selectedFlight!.callsign, signal),
    enabled: Boolean(selectedFlight?.callsign && /^[A-Z]{3}[A-Z0-9]{1,5}$/i.test(selectedFlight.callsign)) && selectedFlight?.data_source !== "scheduled" && selectedFlight?.data_source !== "opensky" && !selectedFlight?.primary_time,
    // "No route" may only mean that the route service did not answer: ask again at the next opening.
    staleTime: query => query.state.data?.departure_airport || query.state.data?.arrival_airport ? 15 * 60_000 : 30_000, gcTime: 30 * 60_000, retry: false,
  });

  const flightInfo = useQuery({
    queryKey: ["flight-info", selectedFlight?.icao24, selectedFlight?.callsign],
    queryFn: ({ signal }) => api.flightInfo(selectedFlight!.icao24, selectedFlight!.callsign, signal),
    // A selected historical card can still have a current operational record
    // (and a useful aircraft profile), so use the same on-demand enrichment
    // path for every selected aircraft. The server keeps the provider calls
    // outside the map polling loop and caches them per identifier.
    enabled: Boolean(selectedFlight) && selectedFlight?.data_source !== "scheduled",
    staleTime: 5 * 60_000,
    gcTime: 10 * 60_000,
    retry: false,
  });

  const selectedFix = useSelectedFix(selectedFlight, liveEnabled && liveAvailable, flightInfo.data);

  // The selected aircraft keeps reporting after the click. Only a flight picked
  // from the live map or board is the current one; a recorded flight from an
  // earlier date must not borrow today's position for the same airframe.
  const liveSelected = useMemo(() => {
    if (!selectedFlight || selectedFlight.data_source === "scheduled" || !(selectedFlight.primary_time === 0 || selectedFlight.data_source === "live-nearby")) return null;
    return newerFix(liveFallbackSnapshot?.data.states.find((aircraft) => sameLiveFlight(selectedFlight, aircraft)) ?? null, selectedFix);
  }, [liveFallbackSnapshot, selectedFix, selectedFlight]);

  const detailsFlight = useMemo(
    () => mergeFlightDetails({ selectedFlight, liveSelected, route: route.data, flightInfo: flightInfo.data }),
    [flightInfo.data, liveSelected, selectedFlight, route.data],
  );

  const { track, currentTrack, trackLoading, retryTrack } = useFlightTrack(detailsFlight, liveSelected);
  const replayable = useMemo(() => replayBounds(replayPoints(currentTrack?.track.path)), [currentTrack]);
  const replaying = useReplayActive();

  // Only the selected aircraft is looked up, never every marker, to keep the
  // photo provider's traffic reasonable. The registration usually arrives a
  // moment later from flight-info; keep showing the hex result meanwhile.
  // A scheduled tail may belong to another airframe; only the transponder's
  // registration can fall back to a registration photo lookup.
  const airframeRegistration = detailsFlight?.registration_source === "schedule" ? null : detailsFlight?.registration ?? null;
  const photo = useQuery({
    queryKey: ["aircraft-photo", detailsFlight?.icao24, airframeRegistration],
    queryFn: ({ signal }) => aircraftPhoto(detailsFlight!.icao24, airframeRegistration, signal),
    enabled: Boolean(detailsFlight),
    staleTime: 24 * 60 * 60_000,
    gcTime: 60 * 60_000,
    retry: false,
    placeholderData: (previous, previousQuery) => previousQuery?.queryKey[1] === detailsFlight?.icao24 ? previous : undefined,
  });

  useEffect(() => {
    const openingSharedFlight = Boolean(sharedIcao24 && !restoredFlight.current);
    urlTracksMapRef.current = !request && !selectedFlight && !openingSharedFlight;
    const query = buildUrlQuery({ request, airportView, selectedFlight, openingSharedFlight, sharedIcao24, view: latestViewRef.current ?? mapView, filters: sharedFilters ?? undefined, replayTime });
    // The airport of the link could not be read yet: keep it for the next try or a reload.
    if (initialCode && !restoredAirport.current && !request && !selectedFlight) return;
    const next = query ? `${window.location.pathname}?${query}` : window.location.pathname;
    // Follow mode settles the map every second; Safari throttles (and throws
    // on) frequent replaceState calls, so skip the ones that change nothing.
    if (next !== `${window.location.pathname}${window.location.search}`) window.history.replaceState(null, "", next);
  }, [airportView, initialAirport.isError, initialCode, latestViewRef, mapView, replayTime, request, selectedFlight, sharedFilters, sharedIcao24, urlTracksMapRef]);

  const titleAirport = request ? request.airport.iata || request.airport.icao : null;
  useEffect(() => {
    document.title = detailsFlight ? `${detailsFlight.callsign || detailsFlight.icao24.toUpperCase()} | SkyTrace`
      : titleAirport ? `${titleAirport} | SkyTrace` : "SkyTrace | Live flight tracker";
  }, [detailsFlight?.callsign, detailsFlight?.icao24, titleAirport]); // eslint-disable-line react-hooks/exhaustive-deps

  // Keeps the mobile browser chrome in step with the map theme.
  useEffect(() => {
    document.querySelector('meta[name="theme-color"]')?.setAttribute("content", THEME_COLORS[theme] ?? THEME_COLORS.dark);
  }, [theme]);

  useEffect(() => {
    const update = () => document.documentElement.classList.toggle("page-hidden", document.hidden);
    update();
    document.addEventListener("visibilitychange", update);
    return () => { document.removeEventListener("visibilitychange", update); document.documentElement.classList.remove("page-hidden"); };
  }, []);

  // A lost connection would otherwise look like an empty sky.
  useEffect(() => {
    const offline = () => setToast(translate("app.offline"));
    const online = () => setToast(translate("app.online"));
    window.addEventListener("offline", offline);
    window.addEventListener("online", online);
    return () => {
      window.removeEventListener("offline", offline);
      window.removeEventListener("online", online);
    };
  }, [setToast]);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 2800);
    return () => window.clearTimeout(timer);
  }, [setToast, toast]);

  useEffect(() => {
    function handleEscape(event: KeyboardEvent) {
      if (event.key !== "Escape") return;
      if (mapExpanded) setMapExpanded(false);
      else if (selectedFlight) setSelectedFlight(null);
    }
    window.addEventListener("keydown", handleEscape);
    return () => window.removeEventListener("keydown", handleEscape);
  }, [mapExpanded, selectedFlight]);

  useEffect(() => {
    function focusSearch(event: KeyboardEvent) {
      const typing = isTyping(event.target);
      const shortcut = event.key.toLowerCase() === "k" && (event.metaKey || event.ctrlKey);
      if (!shortcut && (event.key !== "/" || typing)) return;
      event.preventDefault();
      setSearchFocusRequest((current) => current + 1);
    }
    window.addEventListener("keydown", focusSearch);
    return () => window.removeEventListener("keydown", focusSearch);
  }, []);

  const toggleThemeRef = useRef<() => void>(() => undefined);
  useEffect(() => {
    function handleGlobalKeys(event: KeyboardEvent) {
      if (event.metaKey || event.ctrlKey || event.altKey || isTyping(event.target) || tourOpen || home === "open") return;
      if (event.key === "?") { event.preventDefault(); setShortcutsOpen(true); }
      else if (event.key.toLowerCase() === "t" && !event.shiftKey) toggleThemeRef.current();
      else if (event.key.toLowerCase() === "l" && !event.shiftKey) setLabelsEnabled((current) => !current);
      else if (event.key.toLowerCase() === "p" && !event.shiftKey) setTrailsEnabled((current) => !current);
      else if (event.key.toLowerCase() === "u" && !event.shiftKey) setUnits(getUnits() === "metric" ? "aviation" : "metric");
    }
    window.addEventListener("keydown", handleGlobalKeys);
    return () => window.removeEventListener("keydown", handleGlobalKeys);
  }, [home, setLabelsEnabled, setTrailsEnabled, tourOpen]);

  const liveStates = useMemo(() => liveFallbackSnapshot?.data.states ?? [], [liveFallbackSnapshot]);
  const [watchNotify, setWatchNotify] = usePersistentState<boolean>("skytrace-watch-notify", false);
  const notificationsBlocked = typeof Notification !== "undefined" && Notification.permission === "denied";
  const toggleWatchNotify = useCallback(async () => {
    if (watchNotify) { setWatchNotify(false); return; }
    if (typeof Notification === "undefined") return;
    const permission = Notification.permission === "default" ? await Notification.requestPermission() : Notification.permission;
    setWatchNotify(permission === "granted");
  }, [setWatchNotify, watchNotify]);
  useWatchAlerts(watchlist, liveFallbackSnapshot ? liveStates : null, useCallback((event) => {
    const message = translate(`watch.${event.kind}`, { label: event.label, code: event.detail ?? "" });
    setToast(message);
    if (watchNotify && document.hidden && typeof Notification !== "undefined" && Notification.permission === "granted") {
      new Notification("SkyTrace", { body: message, tag: `skytrace-${event.icao24}-${event.kind}` });
    }
  }, [setToast, watchNotify]));
  const matchingLive = useMemo(
    () => filterAircraft(liveStates, deferredFilters).map((flight) => ({ ...flight, data_source: "live-nearby" as const })),
    [deferredFilters, liveStates],
  );
  // Only the selected aircraft changes with its own position updates; the other cards keep their identity.
  const filteredLive = useMemo(() => matchingLive.map((flight) => {
    const latest = withNewerFix(flight, detailsFlight);
    return latest === flight ? flight : { ...latest, data_source: "live-nearby" as const };
  }), [detailsFlight, matchingLive]);
  const filtersActive = activeFilterCount(deferredFilters) > 0;

  // Airport board: recorded movements, falling back to the live map around
  // the airport when OpenSky history cannot be reached.
  const board = useMemo(() => deriveAirportBoard({
    request, language, history: flights.data, historyFetching: flights.isFetching,
    snapshotAirportIcao: liveFallbackSnapshot?.airportIcao ?? null, liveStates,
  }), [flights.data, flights.isFetching, language, liveFallbackSnapshot?.airportIcao, liveStates, request]);
  const { flights: airportFlights, showingLiveFallback, summary: airportSummary, summaryUnknown, notice: airportNotice, code: airportCode, heading: boardHeading } = board;
  const liveSummary = useMemo(() => liveSnapshotSummary(filteredLive), [filteredLive]);

  // Emergencies in the visible airspace are flagged on the map whatever panel
  // is open, the way FR24 surfaces 7500/7600/7700 squawks.
  const emergencies = useMemo(
    () => liveStates.flatMap((aircraft) => {
      const info = emergencyInfo(aircraft);
      return info ? [{ aircraft, info }] : [];
    }),
    [liveStates],
  );
  const favoriteCodes = useMemo(() => new Set(favorites.map((airport) => airport.icao)), [favorites]);
  // The route ends of the selected flight need coordinates for the progress
  // bar; resolve any that are not already known (the lookup is cached).
  const routeEnds = [detailsFlight?.departure_airport, detailsFlight?.arrival_airport];
  const endAirports = useQuery({
    queryKey: ["route-airports", ...routeEnds],
    queryFn: async ({ signal }) => (await Promise.all(routeEnds.map(async (icao) => {
      if (!icao) return null;
      return (await api.searchAirports(icao, signal)).find((airport) => airport.icao === icao) ?? null;
    }))).filter((airport): airport is Airport => airport !== null),
    enabled: routeEnds.some(Boolean),
    staleTime: Infinity,
    retry: false,
  });
  const knownAirports = useMemo(() => {
    const byIcao = new Map<string, Airport>();
    for (const airport of [...(popular.data ?? []), ...recent, ...favorites, ...(homeAirport ? [homeAirport] : []), ...(request ? [request.airport] : []), ...(endAirports.data ?? [])]) byIcao.set(airport.icao, airport);
    return byIcao;
  }, [endAirports.data, favorites, homeAirport, popular.data, recent, request]);
  const airportCatalog = useQuery({
    queryKey: ["map-airports"],
    queryFn: ({ signal }) => api.mapAirports(signal),
    enabled: !initialCode || !initialAirport.isPending,
    staleTime: Infinity,
  });
  const mapAirports = useMemo(() => {
    const byIcao = new Map((airportCatalog.data ?? []).map((airport) => [airport.icao, airport]));
    for (const [icao, airport] of knownAirports) byIcao.set(icao, airport);
    return [...byIcao.values()];
  }, [airportCatalog.data, knownAirports]);

  const detailAirports = useMemo(() => new Map(mapAirports.map(airport => [airport.icao, airport])), [mapAirports]);
  const mapSelectedFlight = useMemo(() => {
    if (!detailsFlight || detailsFlight.arrival_latitude != null && detailsFlight.arrival_longitude != null) return detailsFlight;
    const destination = detailAirports.get(detailsFlight.arrival_airport ?? "");
    return destination?.latitude != null && destination.longitude != null
      ? { ...detailsFlight, arrival_latitude: destination.latitude, arrival_longitude: destination.longitude }
      : detailsFlight;
  }, [detailAirports, detailsFlight]);

  const selectFlight = useCallback((flight: Flight) => {
    setMapMenu(null);
    restoredFlight.current = true;
    setSheetExpanded(false);
    setPreviewFlight(null);
    setSelectedFlight(flight);
  }, []);

  function showOperatorTraffic(operator: string) {
    setFilters({ ...filters, query: operator });
    setTrafficOpen(true);
    setTab("live");
    if (window.matchMedia?.("(max-width: 900px)").matches) {
      setSheetExpanded(false);
      setSelectedFlight(null);
      requestAnimationFrame(() => document.getElementById("traffic-tab-live")?.focus());
    }
  }

  const toggleWatched = useCallback((flight: Flight) => {
    const result = toggleWatch(watchlist, watchEntryFor(flight));
    if (result.refused) { setToast(translate("app.watchFull", { n: WATCHLIST_LIMIT })); return; }
    setWatchlist(result.list);
    setToast(result.list.length > watchlist.length ? translate("app.watchAdded") : translate("app.watchRemoved"));
  }, [setToast, setWatchlist, watchlist]);

  // An aircraft that is not in view opens as an airframe, like a registration typed in search.
  const openWatched = useCallback((entry: WatchEntry, live: LiveAircraft | null) => {
    if (live) { selectFlight(liveAircraftToFlight(live)); return; }
    selectFlight({
      icao24: entry.icao24, callsign: entry.registration || entry.label, registration: entry.registration ?? null, primary_time: 0,
      data_source: "live-nearby", status: "unknown", airline_name: "",
    } as Flight);
  }, [selectFlight]);

  const openAirport = useCallback((airport: Airport, options: { date?: string; mode?: FlightMode } = {}) => {
    setMapMenu(null);
    restoredFlight.current = true;
    setPreviewFlight(null);
    setSheetExpanded(false);
    setAirportFocusRequest(value => value + 1);
    setRequest({ airport, date: options.date ?? date, mode: options.mode ?? mode });
    setSelectedFlight(null);
    setTab("airport");
    setTrafficOpen(true);
    setRecent((current) => [airport, ...current.filter((item) => item.icao !== airport.icao)].slice(0, 6));
  }, [date, mode, setRecent, setTrafficOpen]);

  function changeDate(next: string) {
    setDate(next);
    setRequest((current) => current ? { ...current, date: next } : current);
  }

  function changeMode(next: FlightMode) {
    setMode(next);
    setRequest((current) => current ? { ...current, mode: next } : current);
  }

  // A circular reveal from the theme button, using the View Transitions API
  // where the browser has it; elsewhere the theme simply swaps.
  function toggleTheme(origin?: { x: number; y: number }) {
    const next = theme === "dark" ? "light" : "dark";
    const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    if (!document.startViewTransition || reduced || !origin) {
      setTheme(next);
      return;
    }
    const radius = Math.hypot(Math.max(origin.x, window.innerWidth - origin.x), Math.max(origin.y, window.innerHeight - origin.y));
    const transition = document.startViewTransition(() => flushSync(() => setTheme(next)));
    transition.ready.then(() => {
      document.documentElement.animate(
        { clipPath: [`circle(0px at ${origin.x}px ${origin.y}px)`, `circle(${radius}px at ${origin.x}px ${origin.y}px)`] },
        { duration: 560, easing: "cubic-bezier(0.22, 1, 0.36, 1)", pseudoElement: "::view-transition-new(root)" },
      );
    }).catch(() => undefined);
  }

  toggleThemeRef.current = () => toggleTheme();

  function toggleFavorite(airport: Airport) {
    const code = airport.iata || airport.icao;
    if (favoriteCodes.has(airport.icao)) {
      setFavorites(favorites.filter((item) => item.icao !== airport.icao));
      setToast(t("app.favRemoved", { code }));
    } else if (favorites.length >= FAVORITE_LIMIT) {
      // Dropping the oldest favourite without a word would lose a saved airport.
      setToast(t("app.favFull", { n: FAVORITE_LIMIT, code }));
    } else {
      setFavorites([airport, ...favorites]);
      setToast(t("app.favAdded", { code }));
    }
  }

  async function shareReplay(flight: Flight, episodeTime: number, instant: number) {
    const url = new URL(window.location.href);
    url.search = buildUrlQuery({
      request: null, airportView: "live", selectedFlight: { ...flight, primary_time: episodeTime },
      openingSharedFlight: false, sharedIcao24: null, view: null, replayTime: instant,
    });
    try {
      await navigator.clipboard.writeText(url.href);
      setToast(t("replay.copied"));
    } catch {
      setToast(t("replay.copyError"));
    }
  }

  async function shareFilteredMap() {
    const view = latestViewRef.current ?? mapView;
    if (!view) return;
    const url = new URL(window.location.href);
    url.search = buildUrlQuery({ request: null, airportView: "live", selectedFlight: null, openingSharedFlight: false, sharedIcao24: null, view, filters });
    try {
      await navigator.clipboard.writeText(url.href);
      setToast(t("toolbar.filteredLinkCopied"));
    } catch {
      setToast(t("toolbar.filteredLinkUnavailable"));
    }
  }

  async function shareView() {
    const url = window.location.href;
    // Phones get the native share sheet; desktops keep the quick copy.
    const coarse = window.matchMedia?.("(pointer: coarse)").matches;
    if (coarse && typeof navigator.share === "function") {
      try {
        await navigator.share({ title: document.title, url });
        return;
      } catch (error) {
        if (error instanceof DOMException && error.name === "AbortError") return;
      }
    }
    try {
      await navigator.clipboard.writeText(url);
      setToast(t("app.linkCopied"));
    } catch {
      setToast(t("app.linkFailed"));
    }
  }

  const dockOpen = Boolean(detailsFlight) && !mapExpanded;
  // An empty bookmarks card only takes room from the map.
  const visibleWidgets = shownWidgets(widgetPreferences).filter((id) => id !== "bookmarks" || mobile || watchlist.length > 0);
  const widgetsVisible = !mobile && !dockOpen && !mapExpanded && visibleWidgets.length > 0 && (roomy || !trafficOpen);
  const widgets = <Widgets shown={visibleWidgets} aircraft={filteredLive} traffic={liveStates} watchlist={watchlist} airports={favorites.length ? favorites : homeAirport ? [homeAirport] : []}
    onSelectFlight={selectFlight} onSelectAirport={openAirport} onOpenWatched={openWatched} onShowAlerts={() => { setMapMenu(null); setTrafficOpen(true); setTab("alerts"); }} />;
  const dockItems: DockItem[] = [
    { id: "Jet", label: "Jet", icon: JetIcon, panel: <JetPanel viewKey={JSON.stringify(latestViewRef.current ?? mapView)} available={!!liveFallbackSnapshot} replaying={replaying} key={detailsFlight?.icao24 ?? request?.airport.icao} flight={detailsFlight} path={currentTrack?.track.path} traffic={liveStates}
      airport={request?.airport} airports={detailAirports} filters={filters} setFilters={setFilters} openAirport={openAirport}
      openFlight={flight => selectFlight(liveAircraftToFlight({ ...flight, origin_country: flight.origin_country ?? undefined }))} menu={setMapMenu} settings={{
        dark: [theme === "dark", (on) => setTheme(on ? "dark" : "light")], labels: [labelsEnabled, setLabelsEnabled],
        trails: [trailsEnabled, setTrailsEnabled], airports: [airportPinsEnabled, setAirportPinsEnabled],
      }} /> },
    { id: "Settings", label: t("dock.settings"), icon: Sliders, panel: <SettingsPanel labels={{ value: labelsEnabled, onChange: setLabelsEnabled }} trails={{ value: trailsEnabled, onChange: setTrailsEnabled }}
      airports={{ value: airportPinsEnabled, onChange: setAirportPinsEnabled }} favoritesOnly={{ value: favoriteAirportsOnly, onChange: setFavoriteAirportsOnly }} favoriteCount={favorites.length} /> },
    { id: "Weather", label: t("dock.weather"), icon: CloudRain, count: weatherCount, panel: <WeatherPanel /> },
    { id: "Filters", label: t("toolbar.filters"), icon: Filter, count: activeFilterCount(filters), panel: <FiltersPanel filters={filters} onChange={setFilters} onShare={shareFilteredMap} /> },
    { id: "Widgets", label: t("dock.widgets"), icon: WidgetsIcon, panel: <>{mobile && <div className="widget-sheet">{widgets}</div>}<WidgetsPanel preferences={widgetPreferences} onChange={setWidgetPreferences} /></> },
    ...(replayable ? [{ id: "Playback", label: t("dock.playback"), icon: Play, pressed: replaying, onPress: () => {
      setMapMenu(null);
      if (replaying) { stopReplay(); return; }
      startReplay(replayable.start);
      setSheetExpanded(false);
      document.querySelector(".replay-controls")?.scrollIntoView({ block: "center", behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
    } }] : []),
  ];

  return (
    <div className={`app theme-${theme} ${mapExpanded ? "map-expanded" : ""} ${home === "closed" ? "" : `home-${home}`}`}>
      <a
        className="skip-link"
        href="#workspace"
        onClick={event => {
          // The results panel can be collapsed: open it, then land on it.
          event.preventDefault();
          setTrafficOpen(true);
          requestAnimationFrame(() => (document.getElementById("flight-results") ?? document.getElementById("workspace"))?.focus());
        }}
      >
        {t("app.skipResults")}
      </a>
      {liveSummary.total > DENSE_MAP_AIRCRAFT && (
        <a
          className="skip-link"
          href="#flight-results"
          onClick={event => {
            // Land on the first aircraft of the In view list, ready for the arrow keys.
            event.preventDefault();
            setTrafficOpen(true);
            setTab("live");
            const focusFirst = (attempt: number) => {
              const first = document.querySelector<HTMLElement>(".flight-list .flight-card");
              if (first) first.focus();
              else if (attempt < 10) requestAnimationFrame(() => focusFirst(attempt + 1));
            };
            requestAnimationFrame(() => focusFirst(0));
          }}
        >
          {t("app.skipList", { count: liveSummary.total })}
        </a>
      )}
      {embedMode(window.location).embed && <a className="embed-badge" href={window.location.origin} target="_blank" rel="noreferrer">SkyTrace</a>}
      <Topbar
        liveCause={liveCause}
        health={health.data}
        healthPending={health.isPending}
        healthFailed={health.isError}
        livePaused={!liveEnabled}
        theme={theme}
        onToggleTheme={toggleTheme}
        onShowHome={opener => {
          homeOpener.current = opener;
          setHomeVisit(visit => visit + 1);
          setHome("open");
        }}
        onShowTour={() => setTourOpen(true)}
        onShowShortcuts={() => setShortcutsOpen(true)}
        search={(
          <OmniSearch filterCount={activeFilterCount(filters)} filterLabel={filters.label} clearFilters={() => setFilters(NO_FILTERS)}
            focusRequest={searchFocusRequest}
            aircraft={liveStates}
            recent={recent}
            popular={popular.data ?? []}
            onSelectAircraft={(aircraft) => selectFlight(liveAircraftToFlight(aircraft))}
            onSelectAirframe={(icao24, registration, registry) => selectFlight({
              icao24, callsign: registration || icao24.toUpperCase(), registration, primary_time: 0,
              data_source: "live-nearby", status: "unknown", airline_name: "",
              aircraft_owner: registry?.owner ?? null, aircraft_type: registry?.type_code ?? null, aircraft_description: registry?.type ?? null,
            })}
            onSelectAirport={openAirport}
          />
        )}
      />

      <main id="workspace" tabIndex={-1} className={`workspace ${dockOpen ? "has-dock" : ""} ${dockOpen && sheetExpanded ? "sheet-expanded" : ""} ${widgetsVisible ? "has-widgets" : ""} ${trafficOpen ? "traffic-open" : ""}`}>
        <FlightMap
          viewKey={tab}
          // A shared map position wins over the home airport until one is opened.
          airport={request?.airport ?? (sharedView ? null : homeAirport)}
          airportFocusRequest={airportFocusRequest}
          readingDetails={dockOpen && sheetExpanded}
          initialView={sharedView}
          onViewChange={handleViewChange}
          onUserLocation={setUserPosition}
          locateSignal={locateSignal}
          airports={airportPinsEnabled ? favoriteAirportsOnly ? favorites : mapAirports : []}
          nearbyAirports={mapAirports}
          nearbyOpen={mapMenu === "Nearby"}
          onNearbyOpenChange={open => setMapMenu(open ? "Nearby" : null)}
          airportCatalogLoading={airportCatalog.isPending}
          airportCatalogError={airportCatalog.isError}
          onRetryAirportCatalog={() => { void airportCatalog.refetch(); }}
          selectedFlight={mapSelectedFlight}
          previewFlight={previewFlight}
          track={currentTrack}
          theme={theme}
          filters={deferredFilters}
          labelsEnabled={labelsEnabled}
          trailsEnabled={trailsEnabled}
          liveEnabled={liveEnabled && liveAvailable}
          liveAvailable={liveAvailable}
          liveProbePending={health.isPending}
          expanded={mapExpanded}
          onToggleLive={() => liveAvailable ? setLiveEnabled(!liveEnabled) : setToast(t("app.liveDown"))}
          onToggleExpanded={() => setMapExpanded(!mapExpanded)}
          onSelectFlight={selectFlight}
          onSelectAirport={openAirport}
          onLiveSnapshot={handleLiveSnapshot}
          onLiveCause={setLiveCause}
          onMapUnavailable={markMapUnavailable}
          onSearchFlights={focusSearch}
          onBrowseAirports={browseAirports}
          onViewportCenter={setMapCenter}
        />

        {sharedIcao24 && !restoredFlight.current && initialParams.get("scheduled") !== "1" && <div className="shared-flight-notice" role="status">
          <strong>{sharedFlight.isError ? t("app.sharedDown") : t("app.sharedOpening")}</strong>
          {sharedFlight.isError && <><p>{readableApiError(sharedFlight.error)}</p><button type="button" className="text-button" onClick={() => sharedFlight.refetch()}>{t("alerts.retry")}</button></>}
        </div>}
        {initialAirport.isError && !sharedIcao24 && !request && !selectedFlight && <div className="shared-flight-notice" role="status">
          <strong>{t("app.sharedAirportDown", { code: initialCode!.toUpperCase() })}</strong>
          <p>{readableApiError(initialAirport.error)}</p><button type="button" className="text-button" onClick={() => initialAirport.refetch()}>{t("alerts.retry")}</button>
        </div>}
        {!(mapExpanded || mobile && dockOpen && sheetExpanded) && <MapDock items={dockItems} menu={mapMenu} onMenuChange={setMapMenu} />}

        <AnimatePresence>
          {widgetsVisible && <motion.aside key="widgets" className="widget-column" aria-label={t("widgets.aria")}
            initial={{ opacity: 0, x: -16 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -12, transition: LEAVE }} transition={PANEL_SPRING}><PanelBoundary label="widgets"><Suspense fallback={null}>{widgets}</Suspense></PanelBoundary></motion.aside>}
        </AnimatePresence>

        <AnimatePresence>
          {emergencies.length > 0 && (
            <motion.div
              className="emergency-banner"
              role="alert"
              initial={{ opacity: 0, y: -10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              transition={{ duration: 0.2 }}
            >
              {emergencies.slice(0, 2).map(({ aircraft, info }) => (
                <button key={aircraft.icao24} type="button" onClick={() => selectFlight(liveAircraftToFlight(aircraft))}>
                  <TriangleAlert size={14} aria-hidden="true" />
                  <strong>{/^[0-9]+$/.test(info.code) ? `Squawk ${info.code}` : t("panel.emergency")}</strong>
                  <span>{aircraft.callsign || aircraft.icao24.toUpperCase()}: {info.label}</span>
                </button>
              ))}
              {emergencies.length > 2 && <span className="emergency-more">{t("app.emergencyMore", { n: emergencies.length - 2 })}</span>}
            </motion.div>
          )}
        </AnimatePresence>

        <AnimatePresence>
          {detailsFlight && !mapExpanded && (
            <PanelBoundary key="details" label="flight details" resetKey={detailsFlight.icao24} frameClassName="details-drawer dock-panel">
            <Suspense fallback={<aside className="details-drawer dock-panel" aria-busy="true" />}>
            <FlightDetails
              replayTime={replayTime}
              onShareReplay={shareReplay}
              flight={detailsFlight}
              track={currentTrack}
              trackLoading={trackLoading}
              trackError={track.error ? readableApiError(track.error) : undefined}
              routeLoading={!detailsFlight.departure_airport && !detailsFlight.arrival_airport && (route.isFetching || flightInfo.isFetching)}
              photo={photo.data}
              photoLoading={photo.isPending && photo.fetchStatus !== "idle"}
              photoError={photo.isError}
              airports={detailAirports}
              onRetryTrack={retryTrack}
              expanded={sheetExpanded}
              onToggleExpanded={() => setSheetExpanded(value => !value)}
              onBack={() => { setTrafficOpen(true); setSelectedFlight(null); requestAnimationFrame(() => document.getElementById(`traffic-tab-${tab}`)?.focus()); }}
              backLabel={t("app.back", { place: t(tab === "alerts" ? "app.placeAlerts" : tab === "airport" ? "app.placeAirport" : "app.placeTraffic") })}
              onClose={() => { setSelectedFlight(null); requestAnimationFrame(() => (document.getElementById(`traffic-tab-${tab}`) ?? document.getElementById("omni-search"))?.focus()); }}
              onShare={shareView}
              watched={isWatched(watchlist, detailsFlight.icao24)}
              onToggleWatch={() => toggleWatched(detailsFlight)}
              onFilterOperator={showOperatorTraffic}
              observer={userPosition}
            />
            </Suspense>
            </PanelBoundary>
          )}
        </AnimatePresence>

        <AnimatePresence initial={false}>
          {trafficOpen && !mapExpanded && (
            <motion.div
              key="traffic"
              className="traffic-slot"
              inert={mobile && dockOpen}
              initial={{ opacity: 0, x: mobile ? 0 : 24, y: mobile ? 48 : 0 }}
              animate={{ opacity: 1, x: 0, y: 0 }}
              exit={{ opacity: 0, x: mobile ? 0 : 12, y: mobile ? 10 : 0, transition: LEAVE }}
              transition={mobile ? SHEET_SPRING : PANEL_SPRING}
            >
              <TrafficPanel
                tab={tab}
                onTabChange={setTab}
                onClose={() => { setTrafficOpen(false); requestAnimationFrame(() => document.getElementById("open-traffic")?.focus({ preventScroll: true })); }}
                mobile={mobile}
                airportLabel={airportCode}
                alerts={(
                  <Suspense fallback={null}>
                    <WatchList entries={watchlist} live={liveStates} onOpen={openWatched} onRemove={entry => setWatchlist(current => current.filter(item => item.icao24 !== entry.icao24))}
                      onRestore={(entry, index) => setWatchlist(current => restoreWatch(current, entry, index))}
                      notify={typeof Notification === "undefined" ? undefined : { enabled: watchNotify, blocked: notificationsBlocked, onToggle: toggleWatchNotify }} />
                    <GlobalAlerts aircraft={liveStates} onSelect={selectFlight} />
                  </Suspense>
                )}
                live={mapUnavailable ? (
                  <div className="data-notice-inline">
                    {t("traffic.mapUnavailable")}
                    <button type="button" onClick={focusSearch}>{t("traffic.searchFlights")}</button>
                    <button type="button" onClick={browseAirports}>{t("traffic.browseAirports")}</button>
                  </div>
                ) : (
                  <>
                    <div className="traffic-summary">
                      <span><LiveValue text={t("traffic.airborneCount", { count: liveSummary.live_airborne })} value={liveSummary.live_airborne} /></span>
                      <span><LiveValue text={t("traffic.groundCount", { count: liveSummary.live_on_ground })} value={liveSummary.live_on_ground} /></span>
                      <button type="button" className="above-me" aria-pressed={aboveMe} onClick={toggleAboveMe}>{t("above.toggle")}</button>
                    </div>
                    {aboveMe && <p className="above-me-note" role="status">{t(userPosition ? "above.note" : "above.locating")}</p>}
                    {filtersActive && (
                      <div className="data-notice-inline" role="status">
                        {filters.group && <div>
                          <strong>{filters.group.name}</strong>, {t("traffic.groupCoverage")}
                          <button type="button" onClick={() => setFilters({ ...filters, group: undefined })}>{t("traffic.removeGroup")}</button>
                        </div>}
                        {t("traffic.filtersOn")}{filters.query && <>: <strong>{filters.query}</strong></>}. {t("traffic.filtersShown", { shown: filteredLive.length, total: liveStates.length })}
                        <button type="button" onClick={() => setFilters(NO_FILTERS)}>{t("traffic.reset")}</button>
                      </div>
                    )}
                    <FlightList
                      variant="live"
                      emptyMessage={liveCause ? listEmptyMessage(liveCause) : undefined}
                      flights={filteredLive}
                      selectedFlight={selectedFlight}
                      loading={false}
                      hasSearched
                      onSelect={selectFlight}
                      onPreview={setPreviewFlight}
                      onRetry={() => undefined}
                      referencePoint={aboveMe && userPosition ? userPosition : mapCenter}
                      fromYou={aboveMe && Boolean(userPosition)}
                    />
                  </>
                )}
                airport={(
                  <PanelBoundary label="airport board" resetKey={request?.airport.icao ?? null}>
                  <Suspense fallback={null}>
                  <AirportTab
                    selected={request?.airport ?? null}
                    popular={popular.data ?? []}
                    recent={recent}
                    favorites={favorites}
                    date={date}
                    mode={mode}
                    view={airportView}
                    onDateChange={changeDate}
                    onModeChange={changeMode}
                    onViewChange={setAirportView}
                    selectedIcao24={selectedFlight?.icao24 ?? null}
                    liveAircraft={liveStates}
                    onSelectFlight={selectFlight}
                    onPreviewFlight={setPreviewFlight}
                    onSelect={openAirport}
                    onClear={() => undefined}
                    onToggleFavorite={toggleFavorite}
                    onShare={shareView}
                    onClearRecent={() => setRecent([])}
                    heading={boardHeading}
                  >
                    {/* Counts of recorded flights: nothing to count without a record. */}
                    {!showingLiveFallback && !summaryUnknown && <>
                      <div className="stats-row">
                        <div><strong className="mono">{airportSummary?.total ?? 0}</strong><span>{t("traffic.statFlights")}</span></div>
                        <div><strong className="mono">{airportSummary?.live_airborne ?? 0}</strong><span>{t("traffic.statAirborne")}</span></div>
                        <div><strong className="mono">{airportSummary?.unique_airlines ?? 0}</strong><span>{t("traffic.statAirlines")}</span></div>
                      </div>
                      <Suspense fallback={null}><HourlyTraffic flights={airportFlights} timeZone={request?.airport.timezone} mode={mode} /></Suspense>
                    </>}
                    <FlightList
                      flights={airportFlights}
                      selectedFlight={selectedFlight}
                      loading={flights.isFetching}
                      errorMessage={flights.error ? readableApiError(flights.error) : undefined}
                      notice={airportNotice}
                      hasSearched={Boolean(request)}
                      onSelect={selectFlight}
                      onPreview={setPreviewFlight}
                      onRetry={() => flights.refetch()}
                      referencePoint={mapCenter}
                    />
                  </AirportTab>
                  </Suspense>
                  </PanelBoundary>
                )}
              />
            </motion.div>
          )}
        </AnimatePresence>
        {!trafficOpen && !mapExpanded && (
          <button id="open-traffic" type="button" className="traffic-reopen" onClick={() => { setMapMenu(null); setTrafficOpen(true); requestAnimationFrame(() => document.getElementById(`traffic-tab-${tab}`)?.focus({ preventScroll: true })); }} aria-label={t("traffic.reopenAria", { count: liveSummary.total })}>
            <List size={15} aria-hidden="true" />
            <span>{t("traffic.reopen")}</span>
            <b className="mono">{liveSummary.total}</b>
          </button>
        )}
      </main>

      {home !== "closed" && <PanelBoundary label="home"><Suspense fallback={null}>
        <Home key={homeVisit} aircraft={liveCause ? null : liveSummary.total || null} leaving={home === "leaving"} onLeave={leaveHome} />
      </Suspense></PanelBoundary>}
      {tourOpen && <Suspense fallback={null}><Onboarding onClose={closeTour} /></Suspense>}
      <Suspense fallback={null}><AnimatePresence>{shortcutsOpen && <ShortcutsDialog onClose={closeShortcuts} />}</AnimatePresence></Suspense>

      <AnimatePresence>
        {toast && (
          <motion.div
            key={toast.id}
            className="toast"
            role="status"
            initial={{ opacity: 0, y: 12, x: "-50%", scale: 0.96 }}
            animate={{ opacity: 1, y: 0, x: "-50%", scale: 1 }}
            exit={{ opacity: 0, y: 8, x: "-50%", scale: 0.98 }}
            transition={{ type: "spring", stiffness: 420, damping: 32 }}
          >
            {toast.message}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
