# Jet reads the whole world with its usual routes

"Find a flight New York to Paris" was answered "no matching live flight". A route search read the aircraft within 150 NM of the airport and one page of the FlightAware timetable. A long-haul flight on its way is in neither. The worldwide snapshot had the aircraft, but not where they were going.

**Decision.** The job that publishes the worldwide snapshot also publishes `routes.json`: the usual route of each callsign in the air, from the VRS standing data (CC0). Jet joins the two in the browser (`worldRoutes.ts`) and answers from them.

- The data is read by Jet only, through `/api/global-routes`. The map does not load it.
- The route table is downloaded at most once an hour. If that fails, the last copy serves for 24 hours. A failure never blocks the snapshot.
- A callsign can be reused. An aircraft counts for a leg only when flying by its position adds less than 300 km or 30 % to the direct line, and when it is not flying away from its destination. With several stops, Jet says when it is not sure of the leg.
- The answer says "usual route, not confirmed", the age of the reading and how many aircraft have a known route.
- Few receivers cover the oceans. The job keeps the aircraft last heard at cruise altitude that should not have landed yet, for 12 hours at most. Jet names them apart, with the time and place they were last received. They are not in the count.
- A route search never calls FlightAware. It has 600 pages a month and one search could take six. Timetables remain for journey times, departures and arrivals.
- The world is the default scope. The screen is used only when the visitor says "here", "on the map" or "in this view", and Jet says so when it falls back on it.
- "Over Spain" uses Natural Earth borders (public domain, simplified, loaded on demand). Seas are rough outlines.

**Limits.** About one aircraft in five has no known route: private and military flights, and callsigns missing from the table. A position more than 15 minutes old is not counted. Positions and routes are published together but cached apart, by GitHub (five minutes) and by our CDN, so an aircraft that has just appeared can lack its route for several minutes. Borders are simplified, so a count can differ by a few aircraft near them.

**Model.** Gemma 4 26B stays. On 31 questions the rules did not understand, it proposed the right search nearly every time; the page then refused some of them for a translated name or an extra field. The page was fixed, not the model.

**Measure.** `scripts/jet-campaign/world/` types random questions into the panel over a frozen world, with two different screens, and compares the answers with a separate Python program that shares no code with Jet.
