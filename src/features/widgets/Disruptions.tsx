import { lazy, Suspense, useEffect, useMemo, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { X } from "../../shared/components/icons";
import { useNow } from "../../shared/hooks/useNow";
import { useLanguage, useT } from "../../shared/i18n";
import type { Airport, AirportScheduleResponse, FlightMode } from "../../shared/types";
import { faaRows, fetchDisruptions, scheduleRate, type DisruptionRow } from "./disruptionData";
import "./disruptions.css";

const DisruptionMap = lazy(() => import("./DisruptionMap").then(module => ({ default: module.DisruptionMap })));

function Entry({ row, select }: { row: DisruptionRow; select: (row: DisruptionRow) => void }) {
  return <button type="button" className="widget-row" disabled={!row.airport} onClick={() => select(row)}>
    <span><strong>{row.label}</strong><small>{row.detail}</small></span>
    {row.score != null && <b>{row.score}%</b>}
  </button>;
}

function useSamples(mode: FlightMode | "faa", now: number, fr: boolean) {
  const client = useQueryClient();
  return useMemo(() => {
    if (mode === "faa") return [];
    const catalogue = client.getQueryData<Airport[]>(["map-airports"]) ?? [];
    const boards = client.getQueriesData<AirportScheduleResponse>({ queryKey: ["airport-schedule"] });
    return boards.flatMap(([, board]) => {
      if (!board || board.direction !== mode) return [];
      const sample = scheduleRate(board, now);
      const airport = catalogue.find(a => a.icao === board.airport);
      if (!sample || !airport) return [];
      const code = airport.iata || airport.icao;
      return [{ airport, code, score: sample.rate, label: [code, airport.city || airport.name].join(" · "),
        detail: fr ? `${sample.affected} vols touchés sur ${sample.count}` : `${sample.affected} of ${sample.count} flights affected` }];
    }).sort((a, b) => b.score - a.score || a.code.localeCompare(b.code));
  }, [client, fr, mode, now]);
}

export function Disruptions({ onSelectAirport }: { onSelectAirport: (airport: Airport) => void }) {
  const fr = useLanguage() === "fr";
  const t = useT();
  const dialog = useRef<HTMLDialogElement>(null);
  const [opened, setOpened] = useState(false);
  const [mode, setMode] = useState<FlightMode | "faa">("faa");
  const [text, setText] = useState("");
  const now = useNow(30_000);
  const report = useQuery({
    queryKey: ["disruptions"], queryFn: ({ signal }) => fetchDisruptions(signal),
    staleTime: 90_000, refetchInterval: 120_000, retry: false,
  });
  const updated = Date.parse(report.data?.updated || "");
  const stale = !(now - updated >= -120000 && now - updated <= 900000);
  const rows = useMemo(() => report.data && !stale && !report.isError ? faaRows(report.data, fr) : [], [fr, stale, report.data, report.isError]);
  const samples = useSamples(mode, now, fr);
  const filtered = useMemo(() => (mode === "faa" ? rows : samples).filter(row =>
    [row.label, row.airport?.icao, row.airport?.name, row.airport?.country].join(" ").toLowerCase().includes(text.trim().toLowerCase())
  ), [rows, samples, text, mode]);
  useEffect(() => {
    if (opened) dialog.current?.showModal();
  }, [opened]);
  const select = (row: DisruptionRow) => {
    if (!row.airport) return;
    dialog.current?.close();
    onSelectAirport(row.airport);
  };
  const status = report.isPending ? t("widgets.loading")
    : report.isError ? (fr ? "Flux FAA indisponible" : "FAA feed unavailable")
    : stale ? (fr ? "Bulletin FAA sans date récente" : "No recent FAA bulletin")
    : rows.length ? "" : (fr ? "Aucune alerte FAA aux États-Unis" : "No US airport alerts from the FAA");
  const timestamp = Number.isFinite(updated) ? new Date(updated).toISOString().slice(11, 16) + " UTC" : "";
  const title = t("widgets.disruptions");
  return <>
    <p>{status || `FAA · ${fr ? "États-Unis" : "US"} · ${timestamp}`}</p>
    {rows.slice(0, 2).map(row => <Entry key={row.code} row={row} select={select} />)}
    <button type="button" className="popover-reset" onClick={() => setOpened(true)}>{fr ? "Carte des perturbations" : "Disruption map"}</button>
    {opened && <dialog ref={dialog} className="disruptions" aria-label={title} onClose={() => setOpened(false)}>
      <header><h2>{title}</h2><button type="button" aria-label={t("toolbar.close", { name: title })} onClick={() => dialog.current?.close()}><X size={18}/></button></header>
      <div className="disruption-controls">
        <select aria-label={fr ? "Indicateur" : "Measure"} value={mode} onChange={event => setMode(event.target.value as typeof mode)}>
          <option value="faa">{fr ? "Alertes FAA · États-Unis" : "FAA alerts · US"}</option>
          <option value="departure">{fr ? "Classement · Départs" : "Ranking · Departures"}</option>
          <option value="arrival">{fr ? "Classement · Arrivées" : "Ranking · Arrivals"}</option>
        </select>
        <input type="search" aria-label={fr ? "Filtrer les aéroports" : "Filter airports"} placeholder={fr ? "Ville ou code" : "City or code"} value={text} onChange={event => setText(event.target.value)} />
      </div>
      {mode === "faa" ? <p><a href="https://nasstatus.faa.gov/" target="_blank" rel="noreferrer">FAA NAS</a> · {fr ? "États-Unis uniquement" : "US coverage only"} {timestamp && !stale && !report.isError && "· " + timestamp}</p>
        : <p>{fr ? "SkyTrace · Vols annulés ou retardés d’au moins 15 min parmi les vols prévus dans les 2 h. Échantillons des tableaux FlightAware consultés, datés de moins de 15 min, avec au moins 10 vols renseignés. Couverture partielle." : "SkyTrace · Cancellations or delays of 15+ min among flights due in the next 2 hours. Samples from viewed FlightAware boards under 15 min old with at least 10 known statuses. Partial coverage."}</p>}
      <div className="disruption-layout">
        <Suspense fallback={<p>{t("widgets.loading")}</p>}><DisruptionMap rows={filtered} fr={fr} select={select}/></Suspense>
        <div className="disruption-list">
          {filtered.map(row => <Entry key={row.code} row={row} select={select}/>)}
          {!filtered.length && <p role="status">{mode === "faa" && status ? status : mode !== "faa" && !samples.length ?
            (fr ? "Aucun tableau consulté ne contient assez de données récentes pour ce classement." : "No viewed board has enough recent data for this ranking.")
            : (fr ? "Aucun résultat pour ce filtre." : "No match for this filter.")}</p>}
        </div>
      </div>
    </dialog>}
  </>;
}
