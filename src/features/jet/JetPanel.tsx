import face from "./jet.svg?no-inline";
import { useEffect, useRef, useState } from "react";
import { usePersistentState } from "../../shared/hooks/usePersistentState";
import { api } from "../../shared/api";
import { useLanguage, useT } from "../../shared/i18n";
import type { Airport, Flight, TrackPoint } from "../../shared/types";
import { NO_FILTERS, filterAircraft, type MapFilters } from "../map/mapFilters";
import { askModel, local, paused, profile } from "./jet";

interface Props {
  flight: Flight | null;
  path?: readonly TrackPoint[];
  traffic: readonly Flight[];
  airport?: Airport;
  filters: MapFilters;
  setFilters: (next: MapFilters) => void;
  openFlight: (flight: Flight) => void;
  openAirport: (airport: Airport) => void;
  menu: (id: "Weather" | "Filters" | "Widgets") => void;
}

export default function JetPanel({
  flight,
  path,
  traffic,
  airport,
  filters,
  setFilters,
  openFlight,
  openAirport,
  menu,
}: Props) {
  const t = useT();
  const fr = useLanguage() === "fr";
  const [query, setQuery] = useState("");
  const [busy, setBusy] = useState(false);
  const [online, setOnline] = usePersistentState("skytrace-jet-cloud", true);
  const [history, setHistory] = useState<string[]>([]);
  const [undo, setUndo] = useState<MapFilters | null>(null);
  const pending = useRef<AbortController | null>(null);
  useEffect(() => () => pending.current?.abort(), []);
  const selected = flight?.callsign || flight?.registration || airport?.iata || airport?.icao;
  const [settings, setSettings] = useState(false);
  const [failed, setFailed] = useState(false);
  const [turn, setTurn] = useState(0);
  const [fact] = useState(() => Math.random() < 0.15);
  const mood = busy
    ? "thinking"
    : query.trim()
      ? "listening"
      : failed
        ? "puzzled"
        : history.length
          ? "happy"
          : "hello";
  const choices = flight
    ? [
        [t("jet.explain"), t("jet.explain")],
        [t("jet.where"), t("jet.destination")],
        [t("jet.speed"), "km/h"],
        ...(path && path.length > 1 ? [[fr ? "Explique le graphique" : "Explain the chart", t("jet.chart")]] : []),
      ]
    : [
        [t("jet.fastest"), t("jet.quick")],
        [t("jet.planes"), "A380"],
        [t("jet.weather"), t("jet.rain")],
      ];
  const contextLabel = selected || flight?.icao24 || t("jet.intro");
  async function send(input: string) {
    const question = input.trim();
    if (!question || busy) return;
    const controller = new AbortController();
    pending.current = controller;
    const { signal } = controller;
    setBusy(true);
    setFailed(false);
    setTurn((n) => n + 1);
    setQuery("");
    const respond = (answer: string) => setHistory([...history.slice(-4), question, answer]);
    try {
      const result = local(question, flight, filterAircraft(traffic, filters), fr, path);
      if (result?.menu) return menu(result.menu);
      if (result?.flight) return openFlight(result.flight);
      if (result?.text) return respond(result.text);
      let focus: Airport | undefined;
      if (result?.airport) {
        const code = result.airport;
        const hits = await api.searchAirports(code, signal);
        if (signal.aborted) return;
        focus = hits.find((a) => a.iata === code || a.icao === code);
        if (!focus) return respond(t("jet.noAirport"));
      }
      if (result?.query || result?.reset || result?.ground !== undefined) {
        const next = result.reset
          ? NO_FILTERS
          : result.query
            ? { ...NO_FILTERS, query: result.query }
            : { ...filters, hideGround: !!result.ground };
        setUndo(filters);
        setFilters(next);
        respond(t("jet.count", { n: filterAircraft(traffic, next).length }));
      }
      if (focus) openAirport(focus);
      if (result) return;
      const context = {
        airport: airport?.icao,
        visible: filterAircraft(traffic, filters).length,
        flight: flight && {
          callsign: flight.callsign,
          type: flight.aircraft_type,
          from: flight.departure_airport,
          to: flight.arrival_airport,
          routeSource: flight.route_source,
          altitudeM: flight.baro_altitude,
          speedMps: flight.velocity,
          verticalMps: flight.vertical_rate,
          observedUnix: flight.time_position,
          altitudeProfileUnixM: profile(path),
          source: flight.data_source,
        },
      };
      const answer = online ? await askModel(question, context, history, signal) : null;
      if (!signal.aborted) {
        setFailed(!answer);
        respond(answer ?? t("jet.offline"));
      }
    } catch {
      if (!signal.aborted) {
        setFailed(true);
        respond(t("jet.failed"));
      }
    } finally {
      if (!signal.aborted) setBusy(false);
    }
  }
  return (
    <div className="jet-panel" data-mood={mood}>
      <div className="jet-title">
        <img key={turn} className="jet-face" src={face + "#" + mood} alt="" width="56" height="48" />
        <strong>Jet</strong>
        <span>{contextLabel}</span>
        <button
          type="button"
          className="jet-settings"
          aria-label={t("jet.settings")}
          title={t("jet.settings")}
          aria-expanded={settings}
          onClick={() => setSettings(!settings)}
        >
          {online && !paused() ? t("jet.cloud") : t("jet.local")}
          <svg
            width="13"
            height="13"
            viewBox="0 0 16 16"
            aria-hidden="true"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.5"
          >
            <path d="M1 5h4m4 0h6M1 11h7m4 0h3" />
            <circle cx="7" cy="5" r="2" />
            <circle cx="10" cy="11" r="2" />
          </svg>
        </button>
      </div>
      {settings && (
        <div className="jet-prefs">
          <label>
            <input
              type="checkbox"
              checked={online}
              disabled={busy}
              onChange={(e) => {
                setOnline(e.target.checked);
                setHistory([]);
                setFailed(false);
              }}
            />{" "}
            {t("jet.ai")}
          </label>
          <small>{t("jet.privacy")}</small>
        </div>
      )}
      <div className="jet-answer" aria-live="polite">
        {busy ? <p>{t("jet.wait")}</p> : history.length > 0 ? <p>{history.at(-1)}</p> : null}
      </div>
      {undo && (
        <button
          type="button"
          className="jet-undo"
          onClick={() => {
            setFilters(undo);
            setUndo(null);
            setHistory([]);
          }}
        >
          {t("jet.undo")}
        </button>
      )}
      <div className="jet-choices">
        {choices
          .filter(([q]) => q !== history.at(-2))
          .slice(0, 3)
          .map(([q, label]) => (
            <button
              type="button"
              className="jet-choice"
              aria-label={q}
              title={q}
              key={q}
              disabled={busy}
              onClick={() => send(q)}
            >
              {label}
            </button>
          ))}
        {fact && !flight && history.length > 0 && history.at(-2) !== t("jet.fact") && (
          <button type="button" className="jet-choice" onClick={() => send(t("jet.fact"))}>
            {t("jet.fact")}
          </button>
        )}
      </div>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          void send(query);
        }}
      >
        <input
          maxLength={600}
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder={t("jet.ask")}
          aria-label={t("jet.ask")}
        />
        <button type="submit" disabled={busy || !query.trim()} aria-label={t("jet.send")}>
          ↑
        </button>
      </form>
    </div>
  );
}
