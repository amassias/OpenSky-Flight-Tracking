import { useEffect, useId, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { api } from "../../shared/api";
import { useT } from "../../shared/i18n";
import type { Airport } from "../../shared/types";

const label = (airport: Airport) => `${airport.iata || airport.icao}, ${airport.name}`;

export function AirportField({ name, value, onChange }: { name: string; value: Airport | null; onChange: (airport: Airport | null) => void }) {
  const t = useT();
  const id = useId();
  const [typed, setTyped] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  useEffect(() => {
    const timer = window.setTimeout(() => setQuery(typed?.trim() ?? ""), 220);
    return () => window.clearTimeout(timer);
  }, [typed]);
  const searching = typed !== null && query.length >= 2;
  const search = useQuery({ queryKey: ["airport-search", query], queryFn: ({ signal }) => api.searchAirports(query, signal), enabled: searching });
  const options = searching ? (search.data ?? []).filter(airport => airport.latitude != null && airport.longitude != null).slice(0, 6) : [];
  const choose = (airport: Airport) => { onChange(airport); setTyped(null); };

  return <div className="trip-field">
    <label htmlFor={id}>{name}</label>
    <input id={id} type="text" autoComplete="off" placeholder={t("trip.airportPlaceholder")}
      value={typed ?? (value ? label(value) : "")}
      onChange={event => { setTyped(event.target.value); if (value) onChange(null); }}
      onKeyDown={event => { if (event.key === "Enter" && options[0]) { event.preventDefault(); choose(options[0]); } }} />
    {options.length > 0 && <ul className="trip-options">
      {options.map(airport => <li key={airport.icao}><button type="button" onClick={() => choose(airport)}>{label(airport)}</button></li>)}
    </ul>}
    {searching && search.isError && <p className="conditions-note" role="alert">{t("trip.searchFailed")}</p>}
    {searching && search.data && !options.length && <p className="conditions-note">{t("trip.noAirport")}</p>}
  </div>;
}
