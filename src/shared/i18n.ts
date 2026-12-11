import { useSyncExternalStore } from "react";

export type Language = "en" | "fr";

const STORAGE_KEY = "skytrace-language";
const listeners = new Set<() => void>();

/** English is the source: the French table must define every key (checked by the compiler). */
const en = {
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
  "toolbar.reset": "Reset filters",
  "toolbar.units": "Units",
  "toolbar.language": "Language",
  "toolbar.radar": "Weather radar",
  "toolbar.radarHint": "Precipitation observed by radar, shown under the traffic",
  "toolbar.radarFrame": "Radar observed at {time} UTC",
  "toolbar.radarNone": "No recent radar frame available",
  "toolbar.labels": "Aircraft labels",
  "toolbar.labelsHint": "Zoom in for callsigns, airline logos, then altitude and speed",
  "toolbar.trails": "Aircraft trails",
  "toolbar.trailsHint": "Where each aircraft has been since you opened the page",
  "toolbar.favOnly": "Favourite airports only",
  "toolbar.favSaved": "{count} saved · applies to map markers",
  "toolbar.favNone": "No favourites yet. Save an airport using the heart in airport search.",
  "toolbar.airportMarkers": "Airport markers",
  "toolbar.airportMarkersHint": "Click one to open its departures and arrivals",
  "preset.cruising": "Cruising",
  "preset.below10k": "Below 10,000 ft",
  "list.summary": "View summary · {count} aircraft",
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
  "shortcuts.units": "Switch units: ft · kt or m · km/h",
  "shortcuts.help": "Show these shortcuts",
  "shortcuts.esc": "Close search, menu, full map or flight detail",
  "shortcuts.github": "SkyTrace on GitHub",
  "shortcuts.githubHint": "Open source · report an issue or contribute",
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
  "trace.export": "Export trace",
  "trace.exportAria": "Export recorded trace",
} as const;

export type TranslationKey = keyof typeof en;

const fr: Record<TranslationKey, string> = {
  "topbar.offline": "Hors ligne",
  "topbar.connecting": "Connexion",
  "topbar.unavailable": "Indisponible",
  "topbar.historyOnly": "Historique seul",
  "topbar.paused": "En pause",
  "topbar.delayed": "Différé",
  "topbar.live": "En direct",
  "topbar.connectionStatus": "État de la connexion",
  "topbar.shortcuts": "Raccourcis clavier",
  "topbar.shortcutsHint": "Raccourcis clavier (?)",
  "topbar.tour": "Afficher la visite guidée",
  "topbar.useLightMap": "Utiliser la carte claire",
  "topbar.useDarkMap": "Utiliser la carte sombre",
  "topbar.useLightMapKey": "Utiliser la carte claire (T)",
  "topbar.useDarkMapKey": "Utiliser la carte sombre (T)",
  "traffic.aria": "Trafic",
  "traffic.views": "Vues du trafic",
  "traffic.inView": "À l’écran",
  "traffic.airport": "Aéroport",
  "traffic.alerts": "Alertes",
  "traffic.collapse": "Réduire le panneau de trafic",
  "traffic.collapseTitle": "Réduire le panneau",
  "toolbar.aria": "Options de la carte",
  "toolbar.filters": "Filtres",
  "toolbar.display": "Affichage",
  "toolbar.presets": "Préréglages",
  "toolbar.presetName": "Nom du préréglage",
  "toolbar.presetNamePlaceholder": "Nommer ce filtre",
  "toolbar.save": "Enregistrer",
  "toolbar.deletePreset": "Supprimer le préréglage {name}",
  "toolbar.queryLabel": "Compagnie, type ou immatriculation",
  "toolbar.queryPlaceholder": "ex. Air France, A320, F-HBQE",
  "toolbar.altitude": "Altitude",
  "toolbar.ground": "Sol",
  "toolbar.any": "Libre",
  "toolbar.minAltitude": "Altitude minimale",
  "toolbar.maxAltitude": "Altitude maximale",
  "toolbar.hideGround": "Masquer les avions au sol",
  "toolbar.reset": "Réinitialiser les filtres",
  "toolbar.units": "Unités",
  "toolbar.language": "Langue",
  "toolbar.radar": "Radar météo",
  "toolbar.radarHint": "Précipitations observées par radar, sous le trafic",
  "toolbar.radarFrame": "Radar observé à {time} UTC",
  "toolbar.radarNone": "Aucune image radar récente disponible",
  "toolbar.labels": "Étiquettes des avions",
  "toolbar.labelsHint": "Zoomez pour voir les indicatifs, les logos, puis l’altitude et la vitesse",
  "toolbar.trails": "Traînées des avions",
  "toolbar.trailsHint": "Où chaque avion est passé depuis l’ouverture de la page",
  "toolbar.favOnly": "Aéroports favoris uniquement",
  "toolbar.favSaved": "{count} enregistré(s) · s’applique aux repères de la carte",
  "toolbar.favNone": "Aucun favori. Enregistrez un aéroport avec le cœur dans la recherche d’aéroports.",
  "toolbar.airportMarkers": "Repères d’aéroports",
  "toolbar.airportMarkersHint": "Cliquez sur l’un d’eux pour ouvrir ses départs et arrivées",
  "preset.cruising": "En croisière",
  "preset.below10k": "Sous 10 000 ft",
  "list.summary": "Résumé de la vue · {count} avions",
  "list.airborne": "En vol",
  "list.onGround": "Au sol",
  "list.meanAltitude": "Altitude moyenne",
  "list.topOperators": "Principaux opérateurs",
  "list.topTypes": "Principaux types",
  "list.filterPlaceholder": "Filtrer cette liste",
  "list.filterLabel": "Filtrer les vols",
  "list.fromCentre": "Distance et direction depuis le centre de la carte",
  "map.contextLostTitle": "La carte a perdu son contexte graphique",
  "map.contextLostBody": "Il revient en général tout seul. Votre sélection et votre vue sont conservées. Si la carte reste vide, reconstruisez-la.",
  "map.rebuild": "Reconstruire la carte",
  "map.unavailableTitle": "La carte n’a pas pu démarrer",
  "map.unavailableBody": "Ce navigateur n’a pas pu créer de contexte WebGL. Vous pouvez toujours chercher un vol ou ouvrir un tableau d’aéroport.",
  "map.searchFlights": "Chercher des vols",
  "map.browseAirports": "Parcourir les aéroports",
  "shortcuts.title": "Raccourcis clavier",
  "shortcuts.close": "Fermer les raccourcis clavier",
  "shortcuts.focusSearch": "Activer la recherche",
  "shortcuts.results": "Parcourir et ouvrir les résultats de recherche ou de vols",
  "shortcuts.follow": "Suivre l’avion sélectionné",
  "shortcuts.route": "Cadrer la route sélectionnée",
  "shortcuts.theme": "Basculer entre la carte sombre et claire",
  "shortcuts.labels": "Afficher ou masquer les étiquettes des avions",
  "shortcuts.trails": "Afficher ou masquer les traînées des avions",
  "shortcuts.units": "Changer d’unités : ft · kt ou m · km/h",
  "shortcuts.help": "Afficher ces raccourcis",
  "shortcuts.esc": "Fermer la recherche, le menu, la carte plein écran ou le détail du vol",
  "shortcuts.github": "SkyTrace sur GitHub",
  "shortcuts.githubHint": "Open source · signaler un problème ou contribuer",
  "watch.in-view": "{label} est en vue",
  "watch.takeoff": "{label} a décollé",
  "watch.landing": "{label} a atterri",
  "watch.emergency": "{label} émet le code {code}",
  "watch.notify": "Notifications du navigateur",
  "watch.notifyOn": "Activées : alertes pour les avions en vue tant que cette page est ouverte",
  "watch.notifyOff": "Désactivées : les alertes n’apparaissent que dans la page",
  "watch.notifyBlocked": "Bloquées par le navigateur. Autorisez les notifications pour ce site pour les activer.",
  "details.filterOperator": "Voir cet opérateur à l’écran",
  "replay.start": "Rejouer ce vol",
  "replay.group": "Replay du vol",
  "replay.play": "Lecture",
  "replay.pause": "Pause",
  "replay.again": "Rejouer",
  "replay.stop": "Fermer le replay",
  "replay.speed": "Vitesse",
  "replay.position": "Position du replay",
  "replay.gap": "pas de données enregistrées ici, dernière position conservée",
  "trace.export": "Exporter la trace",
  "trace.exportAria": "Exporter la trace enregistrée",
};

const tables: Record<Language, Record<TranslationKey, string>> = { en, fr };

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
if (typeof document !== "undefined") document.documentElement.lang = current;

export function getLanguage(): Language {
  return current;
}

export function setLanguage(next: Language) {
  if (next === current) return;
  current = next;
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
  return useSyncExternalStore(subscribe, getLanguage, () => "en");
}

export function translate(key: TranslationKey, vars?: Record<string, string | number>, language: Language = current): string {
  const text = tables[language][key] ?? en[key];
  return vars ? text.replace(/\{(\w+)\}/g, (match, name) => (name in vars ? String(vars[name]) : match)) : text;
}

/** `const t = useT()`: a translate function bound to the current language. */
export function useT() {
  const language = useLanguage();
  return (key: TranslationKey, vars?: Record<string, string | number>) => translate(key, vars, language);
}

export const languageTables = tables;
