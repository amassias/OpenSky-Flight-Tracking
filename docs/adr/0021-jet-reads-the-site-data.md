# Jet reads the site's data

Jet only searched the aircraft in view, so "a flight from Marrakech" found no airport and a journey time came from the model's memory. SkyTrace already holds the answers: the Global snapshot, airport boards and timetables, the aircraft registry and the emergency feed.

**The page reads, the page writes.** A flight to or from a place is found in the boards and the FlightAware timetables, then located in the Global snapshot by callsign. A journey time, an airframe or the current emergencies are read from the API and written from fixed sentences. The model only names what to look up, from a closed list; it never states the figure.

**Cost.** A place search reads at most two timetables per feed and a journey time at most four, within the shared FlightAware budget and its ten-minute cache. The `departed` direction is new: it is the only way to know about flights far from the airport they left.

**Types.** A worldwide search by type asks `/api/aircraft-by-type` for the airframes of that type (`data/type-index.json.gz`, built from the aircraft history by `scripts/build_type_index.py`; rebuild it after that history) and matches them by ICAO24 code. The Global snapshot carried no type at the time; it does since [ADR 0026](0026-existing-aircraft-drawings.md), but a search by maker or size still needs this list. An airframe newer than the database is missed, and the answer says only known types are counted.

**Limits.** The Global snapshot carries no military flag, so that search still covers the view. A journey time that no timetable lists is an estimate from the distance, and says so. A flight missing from every timetable and board is unknown.

Actions on the map stay as in ADR 0019 and searches as in ADR 0020. Opening a flight from a search happens only when the question asked to open it.

**Display.** A request about how the map looks (satellite view, theme, units and so on) is read locally and applied through the same setters as the Settings panel, with an Undo. The model can propose the same change, and the page accepts only known names with true or false.
