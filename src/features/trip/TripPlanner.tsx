import { useEffect, useRef, useState } from "react";
import { api } from "../../shared/api";
import { X } from "../../shared/components/icons";
import { useT } from "../../shared/i18n";
import type { Airport } from "../../shared/types";
import models from "../../../data/aircraft-types.json";
import { AircraftCabin } from "../flights/components/AircraftCabin";
import { AirportField } from "./AirportField";
import { TRIP_AIRLINES } from "./airlines";
import { SunSummary } from "./SunSummary";
import { flightSun, zonedTimeToUtc } from "./sunSide";

const TYPES = Object.entries(models as Record<string, string>).sort((a, b) => a[1].localeCompare(b[1]));

/** Seat map and sun side for a flight the visitor is going to take. Its choices live in the address bar. */
export function TripPlanner({ onClose, initialParams, returnFocusTo }: { onClose: () => void; initialParams?: URLSearchParams; returnFocusTo?: HTMLElement | null }) {
  const t = useT();
  const [initial] = useState(() => initialParams ?? new URLSearchParams(window.location.search));
  const [usual, setUsual] = useState(initial.get("usual") === "1");
  const [from, setFrom] = useState<Airport | null>(null);
  const [to, setTo] = useState<Airport | null>(null);
  // Codes from a shared link stay in the address until their airports have loaded.
  const [linked, setLinked] = useState({ from: initial.get("from") ?? "", to: initial.get("to") ?? "" });
  const [when, setWhen] = useState(initial.get("when") ?? "");
  const sharedAirline = initial.get("airline") ?? "";
  const listed = TRIP_AIRLINES.some(([code]) => code === sharedAirline);
  const [airline, setAirline] = useState(listed || !sharedAirline ? sharedAirline : "other");
  const [airlineName, setAirlineName] = useState(listed ? "" : sharedAirline);
  const [type, setType] = useState(initial.get("type") ?? "");
  const [copied, setCopied] = useState(false);
  const dialog = useRef<HTMLDivElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const previous = returnFocusTo ?? (document.activeElement instanceof HTMLElement ? document.activeElement : null);
    closeButton.current?.focus();
    return () => previous?.focus({ preventScroll: true });
  }, [returnFocusTo]);

  useEffect(() => {
    for (const [key, set] of [["from", setFrom], ["to", setTo]] as const) {
      const code = initial.get(key)?.toUpperCase();
      if (!code) continue;
      api.searchAirports(code)
        .then(found => set(current => current ?? found.find(airport => airport.icao === code) ?? null))
        .catch(() => undefined);
    }
  }, [initial]);

  useEffect(() => {
    const params = new URLSearchParams({ trip: "1" });
    const chosen = { from: from?.icao ?? linked.from, to: to?.icao ?? linked.to, when, airline: airline === "other" ? airlineName.trim() : airline, type };
    for (const [key, value] of Object.entries(chosen)) if (value) params.set(key, value);
    if (usual) params.set("usual", "1");
    window.history.replaceState(null, "", `${window.location.pathname}?${params.toString().replace(/%3A/g, ":")}`);
    setCopied(false);
  }, [airline, airlineName, from, linked, to, type, usual, when]);

  const choose = (key: "from" | "to", set: (airport: Airport | null) => void) => (airport: Airport | null) => {
    set(airport);
    setUsual(false);
    setLinked(current => ({ ...current, [key]: "" }));
  };

  const departure = when && from ? zonedTimeToUtc(when, from.timezone) : null;
  const sun = departure != null && from && to && from.icao !== to.icao
    ? flightSun({ latitude: from.latitude!, longitude: from.longitude! }, { latitude: to.latitude!, longitude: to.longitude! }, departure)
    : null;
  const name = airline === "other" ? airlineName.trim() : TRIP_AIRLINES.find(([code]) => code === airline)?.[1];

  function handleKeyDown(event: React.KeyboardEvent) {
    // Map shortcuts must not act behind the dialog.
    event.stopPropagation();
    if (event.key === "Escape") onClose();
    if (event.key !== "Tab") return;
    const controls = [...dialog.current!.querySelectorAll<HTMLElement>("button, input, select, a[href]")];
    const edge = event.shiftKey ? controls[0] : controls[controls.length - 1];
    if (document.activeElement === edge) {
      event.preventDefault();
      controls[event.shiftKey ? controls.length - 1 : 0].focus();
    }
  }

  return <div className="shortcuts trip" role="presentation" onMouseDown={event => { if (event.target === event.currentTarget) onClose(); }}>
    <div ref={dialog} className="shortcuts-card trip-card" role="dialog" aria-modal="true" aria-labelledby="trip-title" onKeyDown={handleKeyDown}>
      <button ref={closeButton} type="button" className="icon-button shortcuts-close" onClick={onClose} aria-label={t("trip.close")}><X size={15} /></button>
      <h2 id="trip-title">{t("trip.title")}</h2>
      {usual && <p className="conditions-note">{t("trip.usualRoute")}</p>}
      <AirportField name={t("trip.from")} value={from} onChange={choose("from", setFrom)} />
      <AirportField name={t("trip.to")} value={to} onChange={choose("to", setTo)} />
      <div className="trip-field">
        <label htmlFor="trip-when">{t("trip.when")}</label>
        <input id="trip-when" type="datetime-local" value={when} onChange={event => setWhen(event.target.value)} />
        {from && <p className="conditions-note">{t("trip.whenHint", { airport: from.iata || from.icao })}</p>}
      </div>
      <div className="trip-field">
        <label htmlFor="trip-airline">{t("trip.airline")}</label>
        <select id="trip-airline" value={airline} onChange={event => setAirline(event.target.value)}>
          <option value="">{t("trip.chooseAirline")}</option>
          {TRIP_AIRLINES.map(([code, label]) => <option key={code} value={code}>{label}</option>)}
          <option value="other">{t("trip.otherAirline")}</option>
        </select>
      </div>
      {airline === "other" && <div className="trip-field">
        <label htmlFor="trip-airline-name">{t("trip.airlineName")}</label>
        <input id="trip-airline-name" type="text" value={airlineName} maxLength={60} onChange={event => setAirlineName(event.target.value)} />
      </div>}
      <div className="trip-field">
        <label htmlFor="trip-type">{t("trip.aircraft")}</label>
        <select id="trip-type" value={type} onChange={event => setType(event.target.value)}>
          <option value="">{t("trip.chooseAircraft")}</option>
          {TYPES.map(([code, model]) => <option key={code} value={code}>{model}</option>)}
        </select>
      </div>
      <AircraftCabin showUnavailable={Boolean(name && type)} flight={{ callsign: "", airline_code: airline === "other" ? "" : airline, airline_name: name, aircraft_type: type }} />
      <section className="cabin-section" aria-label={t("trip.sunTitle")}>
        <h3>{t("trip.sunTitle")}</h3>
        {sun ? <SunSummary sun={sun} /> : <p className="conditions-note">{t("trip.sunNeeds")}</p>}
      </section>
      <button type="button" className="text-button" onClick={() => {
        void navigator.clipboard?.writeText(window.location.href).then(() => setCopied(true));
      }}>{t("trip.share")}</button>
      <span role="status">{copied ? t("trip.copied") : ""}</span>
    </div>
  </div>;
}
