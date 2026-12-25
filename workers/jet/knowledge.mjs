// Short facts about SkyTrace, taken from README.md and docs/BEHAVIOUR.md. Update them with the feature.
const cards = [
  [/filtr|filter|militaire|military|au sol|ground|altitude range|compagnie|airline/, "Filters: the Filters button in the bottom bar searches by airline, type or registration, sets an altitude range, hides aircraft on the ground or keeps military aircraft only."],
  [/revoir|relecture|rejouer|replay|trajectoire|trace|track|gpx|csv|export/, "Replay: select a flight, then use the slider or play button in its panel. Speed goes from x1 to x300. A recorded trace exports to GPX or CSV from the altitude profile."],
  [/squawk|7500|7600|7700|urgence|emergency|alerte|alert/, "Emergencies: the Alerts tab lists worldwide squawks 7500 (unlawful interference), 7600 (radio failure) and 7700 (general emergency). A code does not say what the cause is."],
  [/meteo|weather|radar|nuage|cloud|pluie|rain|vent|wind|foudre|lightning|turbulence|givrage|icing|volcan/, "Weather: the Weather button in the bottom bar has airport reports, rain radar, clouds, forecast precipitation, winds by flight level, lightning, SIGMET areas, icing, turbulence and volcanic activity. Each layer is toggled by its preview."],
  [/aeroport|airport|depart|arrivee|arrival|tableau|board|metar|taf|piste|runway/, "Airport: opening an airport shows local time, weather, departures and arrivals, history, runways and frequencies. Live movements are ADS-B observations, not a timetable."],
  [/above me|au.dessus de moi|autour de moi|near me|ma position|my location/, "Above me: the button in the In view list uses your location to list aircraft nearest first with their direction. The position is not sent to SkyTrace."],
  [/partag|share|lien|link|embed|integr/, "Sharing: flight links can be copied and shared, a flight can be saved as an image, and /embed shows the map alone."],
  [/favori|suivre|bookmark|watch|notification|prevenir|notify/, "Watchlist: bookmark an aircraft to be told of take-off, landing or an emergency while the page is open and the aircraft is in view."],
  [/source|donnee|data|retard|delay|perdu|lost|fiable|accurate|precis|couverture|coverage/, "Data: positions come from OpenSky and public ADS-B receivers, so coverage has gaps. Signal lost means no position for a minute, not a delayed flight."],
  [/satellite|relief|3d|terrain|carte|map|theme|sombre|dark|francais|english|langue|language/, "Map and settings: Settings offers satellite, relief, airport layout, density and 3D terrain, and switches between English and French."],
];

export function factsFor(question) {
  const text = question.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  return cards.filter(([pattern]) => pattern.test(text)).slice(0, 2).map(([, fact]) => "SkyTrace fact - " + fact);
}
