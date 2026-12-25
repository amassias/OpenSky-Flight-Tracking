import { useEffect, useRef, useState } from "react";
import { usePersistentState } from "../../shared/hooks/usePersistentState";
import { api } from "../../shared/api";
import { useLanguage, useT } from "../../shared/i18n";
import { useNow } from "../../shared/hooks/useNow";
import { formatDuration } from "../../shared/utils";
import { buildContext, wanted } from "./context";
import { flightCard } from "./flightCard";
import { JetScene } from "./JetScene";
import { pickScene, topicScene, type Scene } from "./scene";
import type { Airport, Flight, TrackPoint } from "../../shared/types";
import { NO_FILTERS, filterAircraft, type MapFilters } from "../map/mapFilters";
import { askModel, local, paused, pickAirport } from "./jet";

interface Props {
  flight: Flight | null;
  path?: readonly TrackPoint[];
  traffic: readonly Flight[];
  airport?: Airport;
  airports?: ReadonlyMap<string, Airport>;
  filters: MapFilters;
  setFilters: (next: MapFilters) => void;
  openFlight: (flight: Flight) => void;
  openAirport: (airport: Airport) => void;
  menu: (id: "Weather" | "Filters" | "Widgets" | "Settings") => void;
}

export default function JetPanel({
  flight,
  path,
  traffic,
  airport,
  airports,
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
  const [acting, setActing] = useState<Scene | null>(null);
  const [settled, setSettled] = useState<Scene>("hello");
  const [idle, setIdle] = useState(false);
  const scene = pickScene({ acting, typing: !!query.trim(), asleep: failed || paused(), idle, settled });
  // Left alone for a while, Jet takes a break.
  useEffect(() => {
    setIdle(false);
    if (acting || query) return;
    const timer = setTimeout(() => setIdle(true), 15_000);
    return () => clearTimeout(timer);
  }, [acting, query, history]);
  const now = useNow(10_000) / 1000;
  const card = flight ? flightCard(flight, airports, now) : null;
  const left = formatDuration(card?.etaSeconds);
  const status = card && [
    card.phase ? t(`jet.phase.${card.phase}`) : null,
    card.altitudeFt == null ? null : `${card.altitudeFt.toLocaleString(t("format.locale"))} ft`,
    left ? t("jet.left", { time: left }) : null,
  ].filter(Boolean).join(" · ");
  const choices = flight
    ? [
        ...(left ? [[t("jet.when"), t("jet.landing")]] : []),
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
    setSettled("rest");
    setIdle(false);
    // A command closes the panel, so Jet is seen doing it first.
    const show = async (next: Scene) => {
      setActing(next);
      if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
      await new Promise((done) => setTimeout(done, 1100));
    };
    setQuery("");
    const respond = (answer: string) => setHistory([...history.slice(-4), question, answer]);
    try {
      const result = local(question, flight, filterAircraft(traffic, filters), fr, path, card?.etaSeconds);
      if (result?.menu) {
        if (result.menu === "Weather" || result.menu === "Filters")
          await show(result.menu === "Weather" ? "weather" : "filter");
        if (!signal.aborted) menu(result.menu);
        return;
      }
      if (result?.flight) {
        await show("search");
        if (!signal.aborted) openFlight(result.flight);
        return;
      }
      if (result?.text) {
        setSettled(topicScene(question));
        return respond(result.text);
      }
      let focus: Airport | undefined;
      const place = result?.airport ?? result?.airportName;
      if (place) {
        await show("airport");
        if (signal.aborted) return;
        const hits = await api.searchAirports(place, signal);
        if (signal.aborted) return;
        focus = pickAirport(hits, place);
        if (!focus) return respond(t("jet.noAirport"));
      }
      if (result?.query || result?.reset || result?.ground !== undefined) {
        const next = result.reset
          ? NO_FILTERS
          : result.query
            ? { ...NO_FILTERS, query: result.query }
            : { ...filters, hideGround: !!result.ground };
        setUndo(filters);
        await show("filter");
        if (signal.aborted) return;
        setFilters(next);
        setSettled("filter");
        respond(t("jet.count", { n: filterAircraft(traffic, next).length }));
      }
      if (focus) openAirport(focus);
      if (result) return;
      setActing("think");
      // The open airport's feeds are only asked for when the question is about them.
      const needs = online && !paused() && airport ? wanted(question) : null;
      const [conditions, board] = await Promise.all([
        needs?.conditions ? api.airportConditions(airport!.icao, signal).catch(() => null) : null,
        needs?.board ? api.airportBoard(airport!.icao, signal).catch(() => null) : null,
      ]);
      if (signal.aborted) return;
      const context = buildContext({
        flight, card, path, airport, airports, conditions, board,
        traffic: filterAircraft(traffic, filters),
        now: Date.now() / 1000,
      });
      const answer = online ? await askModel(question, context, history, signal) : null;
      if (!signal.aborted) {
        setFailed(!answer);
        if (answer) setSettled("found");
        respond(answer ?? t("jet.offline"));
      }
    } catch {
      if (!signal.aborted) {
        setFailed(true);
        respond(t("jet.failed"));
      }
    } finally {
      if (!signal.aborted) {
        setBusy(false);
        setActing(null);
      }
    }
  }
  return (
    <div className="jet-panel" data-scene={scene}>
      <div className="jet-title">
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
      <JetScene scene={scene} fr={fr} />
      {card && (
        <div className="jet-card">
          <strong>{card.from || card.to ? `${card.from ?? "?"} → ${card.to ?? "?"}` : t("jet.noRoute")}</strong>
          {status && <span>{status}</span>}
          {card.emergency && <span className="jet-alert">{card.emergency.code} · {card.emergency.label}</span>}
          {card.late && <small>{t("jet.late")}</small>}
          {card.usual && (card.from || card.to) && <small>{t("jet.usual")}</small>}
        </div>
      )}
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
        {acting === "think" ? <p>{t("jet.wait")}</p> : history.length > 0 ? <p>{history.at(-1)}</p> : null}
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
