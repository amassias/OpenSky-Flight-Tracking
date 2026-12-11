import { positionAge, positionAgeLabel } from "../../features/flights/flightTelemetry";
import { useNowSeconds } from "../../features/map/aircraftMotion";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Database, MapPin, Plane, Search, X } from "../../shared/components/icons";
import { api } from "../../shared/api";
import { looksLikeRegistration } from "../../features/flights/airframe";
import type { AirframeRegistry, Airport, LiveAircraft } from "../../shared/types";
import { callsignsForFlightNumber, flightNumberForCallsign } from "../../shared/utils";

interface OmniSearchProps {
  /** Aircraft currently on the map; complete callsigns can also be resolved globally. */
  aircraft: readonly LiveAircraft[];
  recent: Airport[];
  popular: Airport[];
  focusRequest?: number;
  onSelectAircraft: (aircraft: LiveAircraft) => void;
  /** An airframe found by registration or hex code, wherever it is. */
  onSelectAirframe?: (icao24: string, registration: string | null, registry?: AirframeRegistry | null) => void;
  onSelectAirport: (airport: Airport) => void;
}

type Option =
  | { kind: "aircraft"; id: string; flight: LiveAircraft }
  | { kind: "airframe"; id: string; icao24: string; registration: string | null; registry: AirframeRegistry | null }
  | { kind: "airport"; id: string; airport: Airport };

function matchAircraft(aircraft: readonly LiveAircraft[], query: string): LiveAircraft[] {
  const terms = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (!terms.length) return [];
  // A ticket flight number (AF1234) also finds the callsign it flies as (AFR1234).
  const alternatives = terms.map(callsignsForFlightNumber);
  const scored: Array<{ flight: LiveAircraft; score: number }> = [];
  for (const flight of aircraft) {
    const callsign = (flight.callsign || "").toLowerCase();
    const registration = (flight.registration || "").toLowerCase();
    const haystack = [callsign, registration, flight.icao24, flight.airline_name, flight.aircraft_type, flight.aircraft_description].filter(Boolean).join(" ").toLowerCase();
    if (!terms.every((term, index) => haystack.includes(term) || alternatives[index].some((callsignForm) => callsign.startsWith(callsignForm)))) continue;
    const first = terms[0];
    const flightNumber = alternatives[0].some((callsignForm) => callsign.startsWith(callsignForm));
    scored.push({ flight, score: callsign.startsWith(first) || registration.startsWith(first) || flightNumber ? 0 : callsign.includes(first) || registration.includes(first) ? 1 : 2 });
  }
  return scored.sort((a, b) => a.score - b.score || (a.flight.callsign || "").localeCompare(b.flight.callsign || "")).slice(0, 6).map((entry) => entry.flight);
}

export function OmniSearch({ aircraft, recent, popular, focusRequest = 0, onSelectAircraft, onSelectAirframe, onSelectAirport }: OmniSearchProps) {
  const listboxId = useId();
  const [shortcut] = useState(() => /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent) ? "⌘K" : "Ctrl K");
  const input = useRef<HTMLInputElement>(null);
  const container = useRef<HTMLDivElement>(null);
  const [query, setQuery] = useState("");
  const [debounced, setDebounced] = useState("");
  const [open, setOpen] = useState(false);
  const now = useNowSeconds(open);
  const [active, setActive] = useState(0);
  const lastFocusRequest = useRef(focusRequest);

  useEffect(() => {
    if (lastFocusRequest.current === focusRequest) return;
    lastFocusRequest.current = focusRequest;
    input.current?.focus();
    input.current?.select();
    setOpen(true);
  }, [focusRequest]);

  useEffect(() => {
    const timer = window.setTimeout(() => setDebounced(query.trim()), 200);
    return () => window.clearTimeout(timer);
  }, [query]);

  const trimmed = query.trim();
  const airportSearch = useQuery({
    queryKey: ["airport-search", debounced],
    queryFn: ({ signal }) => api.searchAirports(debounced, signal),
    enabled: open && debounced.length >= 2,
  });

  const aircraftMatches = useMemo(() => matchAircraft(aircraft, trimmed), [aircraft, trimmed]);
  const liveCallsign = debounced.toUpperCase();
  const completeCallsign = /^(?:[A-Z]{3}\d[A-Z0-9]{0,4}|[A-Z0-9]{2}\d{1,4}[A-Z]?)$/.test(liveCallsign) && !looksLikeRegistration(liveCallsign);
  const globalAircraft = useQuery({
    queryKey: ["global-callsign", liveCallsign],
    queryFn: async ({ signal }) => {
      const candidates = [...new Set([...callsignsForFlightNumber(liveCallsign), liveCallsign])].slice(0, 2);
      for (const callsign of candidates) {
        const answer = await api.callsignLookup(callsign.toUpperCase(), signal);
        if (answer.found && answer.aircraft) return answer.aircraft;
      }
      return null;
    },
    enabled: open && trimmed === debounced && completeCallsign && !aircraftMatches.length,
    staleTime: 30_000,
    retry: false,
  });
  // A registration can be looked up even when the aircraft is not in view.
  const airframeQuery = Boolean(onSelectAirframe) && looksLikeRegistration(debounced) && trimmed === debounced;
  const airframe = useQuery({
    queryKey: ["aircraft-lookup", debounced.toUpperCase()],
    queryFn: ({ signal }) => api.aircraftLookup(debounced, signal),
    enabled: open && airframeQuery,
    staleTime: 60 * 60_000,
    retry: false,
  });
  const airportData = airportSearch.data;
  const options = useMemo<Option[]>(() => {
    const airports = trimmed.length >= 2
      ? (trimmed === debounced ? (airportData ?? []).slice(0, 6) : [])
      : (recent.length ? recent : popular).slice(0, 5);
    const found = airframeQuery && airframe.data && !aircraftMatches.some((flight) => flight.icao24 === airframe.data.icao24)
      ? [{ kind: "airframe" as const, id: `r-${airframe.data.icao24}`, icao24: airframe.data.icao24, registration: airframe.data.registration, registry: airframe.data.registry }]
      : [];
    return [
      ...(trimmed === debounced && globalAircraft.data && !aircraftMatches.some(flight => flight.icao24 === globalAircraft.data!.icao24) ? [{ kind: "aircraft" as const, id: `g-${globalAircraft.data.icao24}`, flight: globalAircraft.data }] : []),
      ...aircraftMatches.map((flight) => ({ kind: "aircraft" as const, id: `a-${flight.icao24}`, flight })),
      ...found,
      ...airports.map((airport) => ({ kind: "airport" as const, id: `p-${airport.icao}`, airport })),
    ];
  }, [aircraftMatches, globalAircraft.data, airframe.data, airframeQuery, airportData, debounced, popular, recent, trimmed]);
  const searching = trimmed.length >= 2 && (trimmed !== debounced || airportSearch.isFetching || globalAircraft.isFetching);

  useEffect(() => {
    setActive((current) => Math.min(current, Math.max(options.length - 1, 0)));
  }, [options.length]);

  useEffect(() => {
    function dismiss(event: PointerEvent) {
      if (!container.current?.contains(event.target as Node)) setOpen(false);
    }
    document.addEventListener("pointerdown", dismiss);
    return () => document.removeEventListener("pointerdown", dismiss);
  }, []);

  function choose(option: Option) {
    if (option.kind === "aircraft") onSelectAircraft(option.flight);
    else if (option.kind === "airframe") onSelectAirframe?.(option.icao24, option.registration, option.registry);
    else onSelectAirport(option.airport);
    setQuery("");
    setOpen(false);
    input.current?.blur();
  }

  function handleKeyDown(event: React.KeyboardEvent<HTMLInputElement>) {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      if (!open) { setOpen(true); return; }
      setActive((current) => Math.max(0, Math.min(options.length - 1, current + (event.key === "ArrowDown" ? 1 : -1))));
    } else if (event.key === "Enter" && open && options[active]) {
      event.preventDefault();
      choose(options[active]);
    } else if (event.key === "Escape") {
      event.stopPropagation();
      if (query) setQuery(""); else { setOpen(false); input.current?.blur(); }
    }
  }

  const aircraftCount = options.filter(option => option.kind === "aircraft").length;
  const airframeCount = options.filter((option) => option.kind === "airframe").length;
  const showAircraftGroup = aircraftCount > 0;
  const airportStart = aircraftCount + airframeCount;
  const showAirportGroup = options.length > airportStart;
  const empty = trimmed.length >= 2 && !globalAircraft.isError && !searching && !(airframeQuery && airframe.isFetching) && options.length === 0;

  return (
    <div className="omni-search" role="search" ref={container}>
      <div className="omni-input">
        <Search size={15} aria-hidden="true" />
        <input
          ref={input}
          id="omni-search"
          type="text"
          role="combobox"
          aria-label="Search flights and airports"
          aria-autocomplete="list"
          aria-controls={listboxId}
          aria-expanded={open}
          aria-activedescendant={open && options[active] ? `${listboxId}-${active}` : undefined}
          aria-keyshortcuts="Meta+K Control+K /"
          placeholder="Search flight, registration or airport"
          autoComplete="off"
          spellCheck={false}
          value={query}
          onFocus={() => setOpen(true)}
          onChange={(event) => { setQuery(event.target.value); setActive(0); setOpen(true); }}
          onKeyDown={handleKeyDown}
        />
        {query
          ? <button type="button" className="omni-clear" aria-label="Clear search" onClick={() => { setQuery(""); input.current?.focus(); }}><X size={13} /></button>
          : <kbd className="omni-shortcut mono" aria-hidden="true">{shortcut}</kbd>}
      </div>

      {open && (
        // Keep input focus during pointer selection: Safari otherwise blurs it
        // with no relatedTarget and closes the list before click fires.
        <div className="omni-results" id={listboxId} role="listbox" onMouseDown={(event) => event.preventDefault()}>
          {showAircraftGroup && <div className="omni-group">{globalAircraft.data ? "Live aircraft" : "Aircraft on the map"}</div>}
          {options.map((option, index) => {
            const age = option.kind === "aircraft" ? positionAge(option.flight, now) : null;
            return (
            <div key={option.id}>
              {option.kind === "airframe" && index === aircraftCount && <div className="omni-group">Airframe by registration</div>}
              {option.kind === "airport" && index === airportStart && showAirportGroup && (
                <div className="omni-group">{trimmed.length >= 2 ? (searching ? "Airports · searching…" : "Airports") : recent.length ? "Recent airports" : "Popular airports"}</div>
              )}
              <button
                type="button"
                id={`${listboxId}-${index}`}
                role="option"
                aria-selected={active === index}
                className={`omni-option ${active === index ? "active" : ""}`}
                onMouseEnter={() => setActive(index)}
                onClick={() => choose(option)}
              >
                {option.kind === "aircraft" ? (
                  <>
                    <span className="omni-icon"><Plane size={14} aria-hidden="true" /></span>
                    <span className="omni-copy">
                      <strong className="mono">{option.flight.callsign || option.flight.icao24.toUpperCase()}</strong>
                      <small>{[flightNumberForCallsign(option.flight.callsign), option.flight.airline_name, option.flight.aircraft_type, option.flight.registration].filter(Boolean).join(" · ") || "Aircraft"}</small>
                    </span>
                    <span className="omni-tag">{age == null || age > 60 ? positionAgeLabel(age) : "Show"}</span>
                  </>
                ) : option.kind === "airframe" ? (
                  <>
                    <span className="omni-icon"><Database size={14} aria-hidden="true" /></span>
                    <span className="omni-copy">
                      <strong className="mono">{option.registration || option.icao24.toUpperCase()}</strong>
                      <small>{[option.registry?.type, option.registry?.owner, option.icao24.toUpperCase()].filter(Boolean).join(" · ")}</small>
                    </span>
                    <span className="omni-tag">History</span>
                  </>
                ) : (
                  <>
                    <span className="omni-icon omni-code mono">{option.airport.iata || option.airport.icao}</span>
                    <span className="omni-copy">
                      <strong>{option.airport.name}</strong>
                      <small><MapPin size={10} aria-hidden="true" /> {option.airport.region || option.airport.country} · {option.airport.icao}</small>
                    </span>
                    <span className="omni-tag">Board</span>
                  </>
                )}
              </button>
            </div>
            );
          })}
          {searching && options.length === 0 && <p className="omni-empty">Searching…</p>}
          {empty && <p className="omni-empty">No live aircraft or airport matches “{trimmed}”.</p>}
          {globalAircraft.isError && <p className="omni-empty" role="alert">Worldwide aircraft lookup is unavailable right now. Aircraft on the map can still be searched.</p>}
          {airportSearch.isError && trimmed.length >= 2 && !searching && <p className="omni-empty" role="alert">Airport search is unavailable right now.</p>}
          <details className="omni-hint"><summary>Search worldwide · callsign, registration or airport</summary><p>Complete callsigns such as BAW52T search live aircraft worldwide. Ticket flight numbers try the airline’s numeric callsign; ATC callsigns can differ. An aircraft registration opens its history.</p></details>
        </div>
      )}
    </div>
  );
}
