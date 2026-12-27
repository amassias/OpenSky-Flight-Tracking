// Short facts about SkyTrace, taken from README.md and docs/BEHAVIOUR.md. Update them with the feature.
const cards = [
  [/\b(jet|conversation\w*|discussions?|historique|chats?|history|memori\w*)\b/, "Jet: the clock (History / Historique) reopens or deletes a chat on this device. The plus starts a new conversation. AI settings can disable Cloudflare. Chats stay in this browser until deleted."],
  [/\b(compagnies?|airlines?|operators?|exploitants?|nationalit\w*)\b/, "Find a French airline flight / Trouve un vol français shows a card. Show French flights / Montre les vols français filters visible traffic. The country is the one of the airline, read from the callsign, never the registration. Jet also searches by airline, type, destination, altitude, size or speed."],
  [/\b(filtre\w*|filter\w*|militaires?|military|au sol|on the ground|altitude range)\b/, "Filters / Filtres: Clear filters / Effacer les filtres under the search bar restores all traffic without moving the map. The Filters button in the bottom bar searches by airline, type or registration, sets an altitude range, hides aircraft on the ground or keeps military aircraft only."],
  [/\b(revoir|revois|relecture|rejouer|replay|trajectoires?|traces?|track|gpx|csv|export\w*)\b/, "Replay: select a flight, then use the slider or play button in its panel. Speed goes from x1 to x300. A recorded trace exports to GPX or CSV from the altitude profile."],
  [/\b(squawk|7500|7600|7700|urgences?|emergenc(?:y|ies)|alertes?|alerts?)\b/, "Emergencies: the Alerts tab lists worldwide squawks 7500 (unlawful interference), 7600 (radio failure) and 7700 (general emergency). A code does not say what the cause is."],
  [/\b(meteo|weather|radar|nuages?|clouds?|pluie|rain|vents?|winds?|foudre|lightning|turbulences?|givrage|icing|volcans?|volcano(?:es)?)\b/, "Weather: the Weather button in the bottom bar has airport reports, rain radar, clouds, forecast precipitation, winds by flight level, lightning, SIGMET areas, icing, turbulence and volcanic activity. Each layer is toggled by its preview."],
  [/\b(aeroports?|airports?|departs?|departures?|arrivees?|arrivals?|tableau|board|metar|taf|pistes?|runways?)\b/, "Airport: opening an airport shows local time, weather, departures and arrivals, history, runways and frequencies. Live movements are ADS-B observations, not a timetable."],
  [/\b(above me|au.dessus de moi|autour de moi|near me|ma position|my location)\b/, "Above me: the button in the In view list uses your location to list aircraft nearest first with their direction. The position is not sent to SkyTrace."],
  [/\b(partag\w*|shar(?:e|ing)|liens?|links?|embed|integrer)\b/, "Sharing: the share button on a flight copies its link, a flight can be saved as an image, and /embed shows the map alone."],
  [/\b(favoris?|suivre|suis|bookmarks?|watch\w*|follow|notif\w*|prevenir|notify)\b/, "Watchlist: bookmark an aircraft to be told of take-off, landing or an emergency while the page is open and the aircraft is in view. Follow, in the flight panel, keeps the map on it."],
  [/\b(sources?|donnees?|data|retards?|delay\w*|perdu|lost|fiables?|accura\w*|precision|precis|couverture|coverage)\b/, "Data: positions come from OpenSky and public ADS-B receivers, so coverage has gaps. Signal lost means no position for a minute, not a delayed flight."],
  [/\b(satellite|relief|3d|terrain|cartes?|maps?|theme|sombre|dark|francais|english|langue|language|unites?|units?)\b/, "Map and settings: Settings offers satellite, relief, airport layout, density and 3D terrain, and switches units and language (English or French)."],
];

// Round figures read from the Wikipedia page of each family on 25 December 2026. Seats: usual layout, then the most allowed or offered.
const types = [
  [/\ba380\b/, /^A388/, "A380: 4 engines, two full decks, about 525 seats, up to 853, range 14,800 km, Mach 0.85"],
  [/\b(b?747|jumbo)\b/, /^B74/, "747: 4 engines, a short upper deck, about 366 seats in three classes, cruise about 900 km/h. Smaller than the A380"],
  [/\ba319\b/, /^A(319|19N)/, "A319: 2 engines, one aisle, 124 to 140 seats, up to 160, range about 6,900 km, 33.8 m long"],
  [/\ba320\b/, /^A(320|20N)/, "A320: 2 engines, one aisle, 150 to 165 seats, up to 195, range about 6,200 to 6,500 km, 37.6 m long. Its cabin (3.70 m) is a little wider than a 737's"],
  [/\ba321\b/, /^A(321|21N)/, "A321: 2 engines, one aisle, 185 to 206 seats, up to 244, range about 5,900 to 7,400 km, 44.5 m long"],
  [/\b(b?737)\b/, /^B73/, "737-800: 2 engines, one aisle, about 162 seats, up to 189, range about 5,400 km, 39.5 m long. Its cabin is a little narrower than an A320's"],
  [/\b737 ?max|\bmax 8\b/, /^B3[789]M/, "737 MAX 8: 2 engines, one aisle, about 178 seats, up to 210, range about 6,500 km, 39.5 m long"],
  [/\ba330\b/, /^A33/, "A330: 2 engines, two aisles, 246 (A330-200) to 300 seats (A330-300), up to 440, range 13,450 or 11,750 km"],
  [/\ba350\b/, /^A35/, "A350: 2 engines, two aisles, about 325 seats (A350-900) or 369 (A350-1000), range about 15,700 or 16,700 km, Mach 0.85"],
  [/\b(b?777)\b/, /^B77/, "777-300ER: 2 engines, two aisles, about 392 seats in two classes, range 13,650 km. The 777-200ER has about 301 seats in three classes and a range of 13,080 km"],
  [/\b(b?787|dreamliner)\b/, /^B78/, "787: 2 engines, two aisles, about 248 (787-8), 296 (787-9) or 336 seats (787-10), range about 13,500, 14,000 or 11,700 km, Mach 0.85"],
  [/\ba220\b/, /^BCS/, "A220: 2 engines, one aisle, 108 to 133 (A220-100) or 130 to 160 seats (A220-300), range about 6,300 to 6,600 km"],
  [/\batr\b/, /^AT[47]/, "ATR 72: 2 turboprops, about 72 seats, up to 78, cruise about 510 km/h, 27.2 m long"],
  [/\b(e190|embraer)\b/, /^E190/, "Embraer E190: 2 engines, one aisle, about 96 seats, up to 114, range about 4,500 km, 36.3 m long"],
  [/\be175\b/, /^E75/, "Embraer E175: 2 engines, one aisle, about 76 seats, up to 88, range about 4,100 km, 31.7 m long"],
];
// Definitions models get wrong. FAA AC 91-70A, altimetry procedures.
const ALTIMETRY = [
  /\b(qnh|qfe|qne|altimet\w*|flight levels?|niveaux? de vol)\b/,
  "QNH is the local altimeter setting corrected to sea level: the altimeter reads altitude above mean sea level, so airfield elevation on the ground, never height above ground. QFE gives height above the aerodrome or runway threshold, zero on the ground. QNE is the standard 1013.25 hPa (29.92 inHg) used for flight levels.",
];
const ABOUT_THE_AIRCRAFT =
  /\b(places?|sieges?|passagers?|seats?|passengers?|gros|grand|petit|taille|big|large|small|size|long|longueur|autonomie|range|moteurs?|reacteurs?|engines?|quel avion|quel type|what (?:plane|aircraft|type))\b/;

const plain = (text) => text.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");

/** Up to two facts about the site and two aircraft, chosen by keyword. The type on screen counts when the question is about the aircraft itself. */
export function factsFor(question, screenType) {
  const text = plain(question);
  const onScreen = typeof screenType === "string" && ABOUT_THE_AIRCRAFT.test(text) ? screenType.toUpperCase() : null;
  const named = types.filter(([name]) => name.test(text));
  const aircraft = named.length ? named : types.filter(([, code]) => onScreen && code.test(onScreen));
  return [
    ...cards.filter(([pattern]) => pattern.test(text)).slice(0, 2).map(([, fact]) => "SkyTrace fact - " + fact),
    ...(ALTIMETRY[0].test(text) ? ["Reference fact - " + ALTIMETRY[1]] : []),
    ...aircraft.slice(0, 2).map(([, , fact]) => "Aircraft fact - " + fact + "."),
  ];
}
