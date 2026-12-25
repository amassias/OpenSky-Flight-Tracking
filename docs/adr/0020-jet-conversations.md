# Jet searches visible aircraft and remembers conversations locally

A free-text filter once consumed "trouve un vol d'une compagnie française ici" before the assistant could interpret it. A search is now a set of criteria (`src/features/jet/criteria.ts`): operator country, airline, type, military, altitude, destination or origin, climb or descent, order. The same criteria either find one aircraft, shown as a card, or filter the map. Both go through `filterAircraft`, so a card and a filter cannot disagree.

**Reading a question.** The browser reads each part of the sentence and carries out the search only when no word is left over. One unknown word sends the question to the model: half a request must not be carried out as if it were the whole one. The model answers with the same criteria. The browser refuses any unexpected field, and filters the map only when the visitor asked to see it change. A follow-up ("et les allemandes ?") changes the previous criteria.

**Operator country.** It is inferred from the callsign, never from the registration or the airport. `scripts/jet_catalog.py` builds the index from the bundled airline catalogue, its corrections and `data/airline-operator-countries.json`. That last file is curated by hand for airlines that are recent, renamed, or whose code changed owner; its entries were not each checked against a source. Operators whose sources disagree are left out. On a worldwide snapshot of December 2026 the index covers 95% of flights with an airline callsign.

**Destination.** Map traffic carries no route. "Going to Nice" is answered from the airport's live board, for airborne aircraft only, and the card shows the route that board observed. Elsewhere a card shows the usual route of the callsign, labelled as unconfirmed, without progress or arrival time. The map has no destination filter.

**Size.** Aircraft are ranked by the rounded maximum take-off weight of their type. Unlisted types are not ranked.

**What is missing.** Jet distinguishes matches hidden by filters, data that does not say, and no match. The map keeps emergency aircraft visible regardless of filters; a search does not return one that does not match.

**History.** Turns and compact card references are kept in IndexedDB. A write reads the stored threads in the same transaction, so two tabs do not erase each other. Removing a thread deletes its turns. Without storage the page still holds a conversation. Opening an old card checks the current traffic and never replays a command.

**Worker.** The client sends `can: "act"` and `search: true`. An older Worker ignores the second, an older tab does not send it, so either can be deployed first. Cloudflare receives at most two recent exchanges and a bounded summary. A past search is sent as its criteria, not as the sentence shown: tested on the real model, the sentence was copied back with invented figures. For the same reason the browser drops an aircraft type that nobody mentioned and converts altitudes given in metres itself. The model cannot write history, run scripts or change preferences.
