import { useSyncExternalStore } from "react";

export type Language = "en" | "fr";

const STORAGE_KEY = "skytrace-language";
const listeners = new Set<() => void>();

/** English is the source: the French table must define every key (checked by the compiler). */
export const en = {
  "topbar.offline": "Offline",
  "topbar.connecting": "Connecting",
  "topbar.unavailable": "Unavailable",
  "topbar.historyOnly": "History only",
  "topbar.paused": "Paused",
  "topbar.delayed": "Delayed",
  "topbar.live": "Live",
  "topbar.connectionStatus": "Connection status",
  "topbar.shortcuts": "Keyboard shortcuts",
  "topbar.shortcutsHint": "Keyboard shortcuts (?)",
  "topbar.tour": "Show the tour",
  "topbar.useLightMap": "Use light map",
  "topbar.useDarkMap": "Use dark map",
  "topbar.useLightMapKey": "Use light map (T)",
  "topbar.useDarkMapKey": "Use dark map (T)",
  "traffic.aria": "Traffic",
  "traffic.views": "Traffic views",
  "traffic.inView": "In view",
  "traffic.airport": "Airport",
  "traffic.alerts": "Alerts",
  "traffic.collapse": "Collapse traffic panel",
  "traffic.collapseTitle": "Collapse panel",
  "toolbar.aria": "Map options",
  "toolbar.filters": "Filters",
  "toolbar.close": "Close {name}",
  "toolbar.layers": "Map layers",
  "toolbar.nearby": "Nearby airports",
  "toolbar.legend": "Map legend",
  "toolbar.legendBody": "Outlined aircraft mark estimated positions. Faded symbols mark positions older than 60 seconds or of unknown age.",
  "traffic.reset": "Reset",
  "traffic.filtersOn": "Map filters are on",
  "traffic.filtersShown": "{shown} of {total} aircraft shown.",
  "traffic.mapUnavailable": "The map is unavailable. Use search or browse airports to find traffic.",
  "traffic.searchFlights": "Search flights",
  "traffic.browseAirports": "Browse airports",
  "traffic.statLiveAircraft": "Live aircraft",
  "traffic.statFlights": "Flights",
  "traffic.statAirborne": "Airborne",
  "traffic.statAirlines": "Airlines",
  "traffic.reopen": "Traffic",
  "traffic.reopenAria": "Traffic {count} Open traffic panel",
  "live.causeBackend": "SkyTrace cannot be reached",
  "live.causeProvider": "OpenSky is not answering",
  "live.causeQuota": "OpenSky credit budget reached",
  "live.listHint": "Zoom out or move the map to a busier area. The list follows what the map shows.",
  "live.listDown": "{cause}, so live aircraft cannot be listed right now. SkyTrace retries automatically.",
  "live.statusCount": "{count} aircraft",
  "live.statusDown": "Live traffic unavailable: {cause}",
  "live.statusReduced": "reduced coverage",
  "live.sourceGlobal": "global snapshot",
  "live.sourceLocal": "local observations",
  "live.sourceSnapshot": "snapshot",
  "live.statusAge": "{source} from {seconds} s ago",
  "list.aria": "Flight results",
  "list.statusLabel": "Flight status",
  "list.clear": "Clear",
  "list.emptyHistory": "No recorded flights for this airport and date. Try the previous day.",
  "list.retryLive": "Try again in a moment, or switch to Live for the aircraft around this airport now.",
  "traffic.airborneCount": "{count} airborne",
  "traffic.groundCount": "{count} on ground",
  "toolbar.display": "Display",
  "toolbar.presets": "Presets",
  "toolbar.presetName": "Preset name",
  "toolbar.presetNamePlaceholder": "Name this filter",
  "toolbar.save": "Save",
  "toolbar.deletePreset": "Delete preset {name}",
  "toolbar.queryLabel": "Airline, type or registration",
  "toolbar.queryPlaceholder": "e.g. Air France, A320, F-HBQE",
  "toolbar.altitude": "Altitude",
  "toolbar.ground": "Ground",
  "toolbar.any": "Any",
  "toolbar.minAltitude": "Minimum altitude",
  "toolbar.maxAltitude": "Maximum altitude",
  "toolbar.hideGround": "Hide aircraft on the ground",
  "toolbar.militaryOnly": "Military aircraft only",
  "details.militaryLabel": "Operator class",
  "details.military": "Military (database flag)",
  "preset.military": "Military",
  "toolbar.reset": "Reset filters",
  "toolbar.units": "Units",
  "toolbar.language": "Language",
  "toolbar.basemap": "Base map",
  "toolbar.basemapStreet": "Street",
  "toolbar.basemapSatellite": "Satellite",
  "toolbar.satelliteLoading": "Looking for the latest image…",
  "toolbar.satelliteDate": "Daily image from {date} (not live)",
  "toolbar.satelliteNone": "No recent satellite image available",
  "toolbar.relief": "Relief shading",
  "toolbar.reliefHint": "Terrain shadows over the base map",
  "toolbar.clouds": "Clouds (infrared satellite)",
  "toolbar.cloudsHint": "White is cold, high cloud; dark is clear ground",
  "toolbar.cloudsMeteosat": "Meteosat at {time} UTC over Europe and Africa; elsewhere up to {age} old",
  "toolbar.cloudsWorld": "World composite, up to {age} old",
  "toolbar.density": "Traffic density",
  "toolbar.densityHint": "Where the aircraft in view are concentrated right now",
  "hourly.departures": "Departures by hour",
  "hourly.arrivals": "Arrivals by hour",
  "hourly.peak": "Busiest {hour}: {count}",
  "hourly.summary": "{total} recorded movements, busiest hour {hour}",
  "hourly.note": "Recorded flights of the chosen day, in airport local time. Receiver coverage can leave gaps.",
  "airport.runwayObserved": "Aircraft in view lined up with",
  "toolbar.airspace": "Airspace (United States)",
  "toolbar.airspaceHint": "FAA Class B, C, D, E and Mode C airspace; nothing outside the US",
  "toolbar.airspace.ok": "FAA airspace in view. Click an area for its limits",
  "toolbar.airspace.loading": "Loading airspace…",
  "toolbar.airspace.zoom": "Zoom in to see airspace",
  "toolbar.airspace.outside": "No airspace data outside the United States",
  "toolbar.airspace.error": "Airspace data unavailable right now",
  "toolbar.surface": "Airport layout",
  "toolbar.surfaceHint": "Runways, taxiways and aprons of the open airport (OpenStreetMap)",
  "toolbar.surface.ok": "Layout of the open airport",
  "toolbar.surface.loading": "Loading airport layout…",
  "toolbar.surface.zoom": "Zoom in on the airport to see its layout",
  "toolbar.surface.no-airport": "Open an airport to see its layout",
  "toolbar.surface.empty": "OpenStreetMap has no layout for this airport",
  "toolbar.surface.error": "Layout service unavailable right now",
  "toolbar.tilt": "3D terrain view",
  "toolbar.tiltHint": "Tilts the map over real terrain. Uses more battery; altitude is not drawn to scale",
  "toolbar.radar": "Weather radar",
  "toolbar.radarHint": "Precipitation observed by radar, shown under the traffic",
  "toolbar.radarFrame": "Radar observed at {time} UTC",
  "toolbar.radarNone": "No recent radar frame available",
  "toolbar.labels": "Aircraft labels",
  "toolbar.labelsHint": "Zoom in for callsigns, airline logos, then altitude and speed",
  "toolbar.trails": "Aircraft trails",
  "toolbar.trailsHint": "Where each aircraft has been since you opened the page",
  "toolbar.favOnly": "Favourite airports only",
  "toolbar.favSaved": "{count} saved, applies to map markers",
  "toolbar.favNone": "No favourites yet. Save an airport using the heart in airport search.",
  "toolbar.airportMarkers": "Airport markers",
  "toolbar.airportMarkersHint": "Click one to open its departures and arrivals",
  "preset.cruising": "Cruising",
  "preset.below10k": "Below 10,000 ft",
  "list.summary": "View summary: {count} aircraft",
  "list.airborne": "Airborne",
  "list.onGround": "On ground",
  "list.meanAltitude": "Mean altitude",
  "list.topOperators": "Top operators",
  "list.topTypes": "Top types",
  "list.filterPlaceholder": "Filter this list",
  "list.filterLabel": "Filter flights",
  "list.fromCentre": "Distance and direction from the map centre",
  "map.contextLostTitle": "The map lost its graphics context",
  "map.contextLostBody": "It usually comes back on its own. Your selection and view are kept. If the map stays blank, rebuild it.",
  "map.rebuild": "Rebuild map",
  "map.unavailableTitle": "The map could not start",
  "map.unavailableBody": "This browser could not create a WebGL context. You can still search for a flight or open an airport board.",
  "map.searchFlights": "Search flights",
  "map.browseAirports": "Browse airports",
  "shortcuts.title": "Keyboard shortcuts",
  "shortcuts.close": "Close keyboard shortcuts",
  "shortcuts.focusSearch": "Focus search",
  "shortcuts.results": "Move through and open search or flight results",
  "shortcuts.follow": "Follow the selected aircraft",
  "shortcuts.route": "Frame the selected route",
  "shortcuts.theme": "Switch between dark and light map",
  "shortcuts.labels": "Show or hide aircraft labels",
  "shortcuts.trails": "Show or hide aircraft trails (paths)",
  "shortcuts.units": "Switch units: ft, kt or m, km/h",
  "shortcuts.help": "Show these shortcuts",
  "shortcuts.esc": "Close search, menu, full map or flight detail",
  "shortcuts.github": "SkyTrace on GitHub",
  "shortcuts.githubHint": "Open source: report an issue or contribute",
  "watch.in-view": "{label} is in view",
  "watch.takeoff": "{label} took off",
  "watch.landing": "{label} landed",
  "watch.emergency": "{label} is squawking {code}",
  "watch.notify": "Browser notifications",
  "watch.notifyOn": "On: alerts for aircraft in view while this page is open",
  "watch.notifyOff": "Off: alerts appear only inside the page",
  "watch.notifyBlocked": "Blocked by the browser. Allow notifications for this site to turn them on.",
  "details.filterOperator": "Show this operator in view",
  "replay.start": "Replay this flight",
  "replay.group": "Flight replay",
  "replay.play": "Play",
  "replay.pause": "Pause",
  "replay.again": "Replay again",
  "replay.stop": "Close replay",
  "replay.speed": "Speed",
  "replay.position": "Replay position",
  "replay.gap": "no recorded data here, last position held",
  "hint.tap": "Tap an aircraft to see its flight.",
  "hint.dismiss": "Dismiss hint",
  "alerts.title": "Worldwide emergency signals",
  "alerts.refresh": "Refresh",
  "alerts.refreshing": "Refreshing…",
  "alerts.note": "Transponder signals from the worldwide receiver network. Coverage varies; a signal does not establish the cause of an incident.",
  "alerts.checking": "Checking worldwide signals…",
  "alerts.delayed": "Updates delayed",
  "alerts.unavailable": "Worldwide signals unavailable",
  "alerts.keptNote": "The last observation is kept below. It is not a current emergency report.",
  "alerts.feedFailed": "The receiver feed could not be refreshed. We will try again automatically.",
  "alerts.logTitle": "Seen earlier by this browser ({count})",
  "alerts.logNote": "Signals observed while this page was open in the last 24 hours, with the last position received. Not a complete record, and not the outcome of any incident.",
  "alerts.logSeen": "{from}–{to} UTC",
  "alerts.logClear": "Clear this list",
  "compare.start": "Compare altitude with another flight",
  "compare.pinned": "{label} is pinned. Open another flight to overlay its altitude profile.",
  "compare.stop": "Stop comparing",
  "compare.aria": "Altitude of {a} compared with {b}",
  "compare.note": "Altitude ({unit}) against minutes since each flight's first altitude fix",
  "share.image": "Save a share image",
  "alerts.retry": "Retry",
  "alerts.lastObservation": "Last observation",
  "alerts.latestSnapshot": "Latest snapshot",
  "alerts.lessThanMinute": "less than a minute ago",
  "alerts.minutesAgo": "{count} min ago",
  "alerts.noneDelayed": "No signals were reported in that observation. Current status is unknown.",
  "alerts.none": "No emergency squawks reported in this snapshot. Coverage depends on the receiver network.",
  "alerts.awaiting": "Awaiting a fresh observation",
  "alerts.view": "View aircraft →",
  "alerts.codesHelp": "What do these codes mean?",
  "alerts.code7700": "7700: General emergency",
  "alerts.code7700Body": "A priority signal; the reason is not transmitted in the code.",
  "alerts.code7600": "7600: Radio communication failure",
  "alerts.code7600Body": "A signal that the aircraft cannot communicate normally by radio.",
  "alerts.code7500": "7500: Unlawful interference",
  "alerts.code7500Body": "A transponder indication, not independent confirmation of an incident.",
  "alerts.source": "Open data source: adsb.lol (ODbL)",
  "watch.aria": "Watched aircraft",
  "watch.title": "Watching",
  "watch.empty": "Press the bookmark on an aircraft to keep it here. Your list stays in this browser.",
  "watch.inView": "In view, {state}",
  "watch.onGround": "on ground",
  "watch.notInView": "Not in the current map view",
  "watch.stopLabel": "Stop watching {label}",
  "watch.stop": "Stop watching",
  "omni.label": "Search flights and airports",
  "omni.placeholder": "Search flight, registration or airport",
  "omni.clear": "Clear search",
  "omni.liveAircraft": "Live aircraft",
  "omni.mapAircraft": "Aircraft on the map",
  "omni.airframe": "Airframe by registration",
  "omni.airportsSearching": "Airports: searching…",
  "omni.airports": "Airports",
  "omni.recent": "Recent airports",
  "omni.popular": "Popular airports",
  "omni.aircraft": "Aircraft",
  "omni.show": "Show",
  "omni.history": "History",
  "omni.board": "Board",
  "omni.searching": "Searching…",
  "omni.worldwideDown": "Worldwide aircraft lookup is unavailable right now. Aircraft on the map can still be searched.",
  "omni.registryDown": "Aircraft registry is unavailable right now.",
  "omni.noMatch": "No live aircraft or airport matches “{query}”.",
  "omni.airportsDown": "Airport search is unavailable right now.",
  "omni.hintSummary": "Search worldwide: callsign, registration or airport",
  "omni.hintBody": "Type a full callsign such as BAW52T to search live aircraft worldwide. A ticket flight number tries the airline’s numeric callsign, which can differ from the one air traffic control uses. A registration opens the aircraft’s history.",
  "status.airborne": "Airborne",
  "status.onGround": "On ground",
  "status.completed": "Completed",
  "status.unknown": "Unknown",
  "list.loadingMovements": "Loading airport movements",
  "list.loadingMovementsBody": "Checking recorded flights and the latest available traffic…",
  "list.refreshing": "Refreshing movements",
  "list.refreshFailed": "Refresh failed, previous results kept",
  "list.unavailable": "Flight data unavailable",
  "list.clearFilters": "Clear filters",
  "list.noAirport": "No airport selected",
  "list.noAirportBody": "Search an airport to list its departures and arrivals.",
  "list.allStatus": "All status",
  "list.sortLatest": "Latest",
  "list.sortEarliest": "Earliest",
  "list.sortAirline": "Airline A–Z",
  "list.sortNearest": "Nearest",
  "list.sortHighest": "Highest",
  "list.sortFastest": "Fastest",
  "list.sortLabel": "Sort order",
  "list.shown": "{shown} of {total} shown",
  "list.showMore": "Show more, {count} remaining",
  "details.operations": "Operations",
  "details.aircraft": "Aircraft",
  "details.airframeHistory": "Airframe history",
  "details.airframeAside": "Owners, registrations",
  "details.altitudeProfile": "Altitude profile",
  "details.updating": "Updating…",
  "cabin.title": "Cabin",
  "cabin.seatMap": "See the seat map",
  "cabin.chooseVersion": "Choose your {type} version there.",
  "cabin.search": "Opens a Google search.",
  "watch.frame": "Frame watched aircraft in view",
  "trace.export": "Export trace",
  "trace.exportAria": "Export recorded trace",
} as const;

export type TranslationKey = keyof typeof en;


let revision = 0;
type Table = Record<TranslationKey, string>;
/** English is always present; other languages arrive as their own chunk. */
const tables: Partial<Record<Language, Table>> = { en };

async function loadTable(language: Language) {
  if (tables[language]) return;
  if (language === "fr") tables.fr = (await import("./i18n.fr")).default;
  // A loaded table must re-render subscribers even though the language itself did not change.
  revision += 1;
  listeners.forEach((listener) => listener());
}

function detect(): Language {
  try {
    const stored = window.localStorage.getItem(STORAGE_KEY);
    if (stored === "en" || stored === "fr") return stored;
  } catch {
    // Fall through to the browser language.
  }
  return typeof navigator !== "undefined" && /^fr\b/i.test(navigator.language || "") ? "fr" : "en";
}

let current: Language = detect();
void loadTable(current);
if (typeof document !== "undefined") document.documentElement.lang = current;

export function getLanguage(): Language {
  return current;
}

export function setLanguage(next: Language) {
  if (next === current) return;
  current = next;
  void loadTable(next);
  try { window.localStorage.setItem(STORAGE_KEY, next); } catch { /* the choice resets on the next visit */ }
  if (typeof document !== "undefined") document.documentElement.lang = next;
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

/** Subscribes a component to the language so it re-renders when the choice changes. */
export function useLanguage(): Language {
  useSyncExternalStore(subscribe, () => `${current}:${revision}`, () => "en:0");
  return current;
}

export function translate(key: TranslationKey, vars?: Record<string, string | number>, language: Language = current): string {
  const text = tables[language]?.[key] ?? en[key];
  return vars ? text.replace(/\{(\w+)\}/g, (match, name) => (name in vars ? String(vars[name]) : match)) : text;
}

/** `const t = useT()`: a translate function bound to the current language. */
export function useT() {
  const language = useLanguage();
  return (key: TranslationKey, vars?: Record<string, string | number>) => translate(key, vars, language);
}

/** Resolves once a language table is available (tests and callers that must not flash English). */
export const ensureLanguage = loadTable;
