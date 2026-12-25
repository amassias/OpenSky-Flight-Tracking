import { useEffect, useRef, useState } from "react";
import { usePersistentState } from "../../shared/hooks/usePersistentState";
import { api } from "../../shared/api";
import { useLanguage, useT } from "../../shared/i18n";
import { setWeatherEnabled, useWeatherEnabled } from "../weather/weatherState";
import { WEATHER_SECTIONS } from "../weather/weatherCatalogue";
import { useNow } from "../../shared/hooks/useNow";
import { altitudeText, useUnits } from "../../shared/units";
import { callsignsForFlightNumber, formatDuration } from "../../shared/utils";
import { buildContext, wanted } from "./context";
import { flightCard } from "./flightCard";
import { JetScene } from "./JetScene";
import { pickScene, topicScene, type Scene } from "./scene";
import type { Airport, Flight, TrackPoint } from "../../shared/types";
import { NO_FILTERS, filterAircraft, type MapFilters } from "../map/mapFilters";
import { fromModel } from "./actions";
import { askModel, paused } from "./askModel";
import { local, type Result } from "./jet";
import { JetThinking } from "./JetThinking";
import { pickAirport, placeAsked } from "./places";
import { useJetText } from "./text";

interface Turn {
  question: string;
  answer: string;
  /** Jet's own notice, not an answer: it is left out of what the model reads back. */
  notice?: boolean;
}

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
  const t = useJetText();
  const title = useT();
  const weatherOn = useWeatherEnabled();
  const fr = useLanguage() === "fr";
  const [query, setQuery] = useState("");
  const [busy, setBusy] = useState(false);
  const [online, setOnline] = usePersistentState("skytrace-jet-cloud", true);
  const [turns, setTurns] = useState<Turn[]>([]);
  const last = turns.at(-1);
  /** The question on its way, and what Jet is reading to answer it. */
  const [asked, setAsked] = useState("");
  const [reading, setReading] = useState<string | null>(null);
  /** The airport the last answer was about, when it is not the open one. */
  const [about, setAbout] = useState<Airport | null>(null);
  const [undo, setUndo] = useState<(() => void) | null>(null);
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
  }, [acting, query, turns]);
  const units = useUnits();
  const now = useNow(10_000) / 1000;
  const card = flight ? flightCard(flight, airports, now) : null;
  const left = formatDuration(card?.etaSeconds);
  const status = card && [
    card.phase ? t(`phase.${card.phase}`) : null,
    card.altitudeM == null ? null : altitudeText(card.altitudeM, units),
    left ? t("left", { time: left }) : null,
  ].filter(Boolean).join(" · ");
  const choices = flight
    ? [
        ...(left ? [[t("when"), t("landing")]] : []),
        [t("explain"), t("explain")],
        [t("where"), t("destination")],
        [t("speed"), "km/h"],
        ...(path && path.length > 1 ? [[t("chartAsk"), t("chart")]] : []),
      ]
    : airport
    ? [
        [t("weatherHere"), t("rain")],
        [t("departuresAsk"), t("departures")],
        [t("arrivalsAsk"), t("arrivals")],
      ]
    : [
        [t("fastest"), t("quick")],
        [t("planes"), "A380"],
        [t("weather"), t("rain")],
      ];
  if (about) choices.unshift([t("open", { code: about.iata || about.icao }), t("open", { code: about.iata || about.icao })]);
  const contextLabel = selected || flight?.icao24 || t("intro");
  /** What the model gets to see: the screen, plus the airport the question is about. */
  async function gather(question: string, signal: AbortSignal) {
    const needs = wanted(question);
    let subject = airport;
    if (needs.conditions || needs.board.length) {
      for (const place of placeAsked(question)) {
        const hit = pickAirport(await api.searchAirports(place, signal).catch(() => []));
        if (!hit) continue;
        subject = hit;
        break;
      }
      // "Quel temps à l'arrivée ?" is about where the open flight is going.
      subject ??= airports?.get(flight?.arrival_airport ?? "");
    }
    if (subject && (needs.conditions || needs.board.length)) setReading(subject.iata || subject.icao);
    const [conditions, ...schedules] = await Promise.all([
      subject && needs.conditions ? api.airportConditions(subject.icao, signal).catch(() => null) : null,
      ...needs.board.map((direction) => (subject ? api.airportSchedule(subject.icao, direction, signal).catch(() => null) : null)),
    ]);
    // Without a timetable, what the receivers hear around the airport is the next best thing.
    const missing = !schedules.every((schedule) => schedule?.available && schedule.flights.length);
    const board = subject && missing ? await api.airportBoard(subject.icao, signal).catch(() => null) : null;
    if (signal.aborted) return null;
    setReading(null);
    if (subject && subject.icao !== airport?.icao) setAbout(subject);
    return buildContext({
      flight, card, path, airport: subject, airports, conditions, board,
      schedules: needs.board.length ? Object.fromEntries(needs.board.map((direction, index) => [direction, schedules[index]])) : undefined,
      traffic: filterAircraft(traffic, filters),
      now: Date.now() / 1000,
    });
  }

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
    setAbout(null);
    setAsked(question);
    setQuery("");
    // A command that closes the panel waits a moment, so Jet is seen doing it first.
    const show = async (next: Scene) => {
      setActing(next);
      if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
      await new Promise((done) => setTimeout(done, 1100));
    };
    const respond = (answer: string, notice?: boolean) => setTurns([...turns.slice(-2), { question, answer, notice }]);
    const find = async (place: string) => pickAirport(await api.searchAirports(place, signal));
    const screen = () => ({
      flight, fr, path, airports, etaSeconds: card?.etaSeconds, traffic: filterAircraft(traffic, filters),
    });
    // What closes the panel clears it first, so an older answer does not flash by.
    const leave = () => setTurns([]);
    const open = async (target: Airport) => {
      await show("airport");
      if (signal.aborted) return;
      leave();
      openAirport(target);
    };
    /** Carries out a command. False: it was only a guess, so the question goes to the model. */
    async function act(result: Result): Promise<boolean> {
      if (result.menu) {
        if (result.menu === "Weather" || result.menu === "Filters")
          await show(result.menu === "Weather" ? "weather" : "filter");
        if (!signal.aborted) menu(result.menu);
        return true;
      }
      if (result.weather) {
        const { layers, on } = result.weather;
        const all = WEATHER_SECTIONS.map(({ id }) => id);
        const changed = (layers.length ? layers : all).filter((id) => weatherOn(id) !== on);
        changed.forEach((id) => setWeatherEnabled(id, on));
        if (changed.length) setUndo(() => () => changed.forEach((id) => setWeatherEnabled(id, !on)));
        setSettled("weather");
        const names = layers.map((id) => title(`weather.${id}.title`)).join(", ");
        respond(names ? t(on ? "weatherOn" : "weatherOff", { layers: names }) : t("weatherCleared"));
        return true;
      }
      let target = result.flight;
      if (!target && result.callsign) {
        setActing("search");
        const code = result.callsign.toUpperCase();
        for (const callsign of [...new Set([...callsignsForFlightNumber(result.callsign), code])].slice(0, 2)) {
          const found = await api.callsignLookup(callsign.toUpperCase(), signal);
          target = found.aircraft ?? undefined;
          if (signal.aborted) return true;
          if (target) break;
        }
        if (!target) {
          respond(t("noFlight", { code }), true);
          return true;
        }
      }
      if (target) {
        await show("search");
        if (signal.aborted) return true;
        leave();
        openFlight(target);
        return true;
      }
      if (result.text) {
        setSettled(topicScene(question));
        respond(result.text);
        return true;
      }
      if (result.place) setActing(result.soft ? "think" : "airport");
      // A guess must not cost the visitor an answer when the search is down.
      const focus = result.place
        ? await find(result.place).catch((error) => {
            if (result.soft) return undefined;
            throw error;
          })
        : undefined;
      if (signal.aborted) return true;
      if (result.place && !focus && !result.soft) {
        respond(t("noAirport"), true);
        return true;
      }
      const window = result.minFt != null || result.maxFt != null;
      if (result.query || result.type || result.military || result.reset || result.ground !== undefined || window) {
        const chosen = !!(result.query || result.type || result.military);
        const next: MapFilters = result.reset
          ? NO_FILTERS
          : {
              // An altitude or ground request narrows what is shown; a new search replaces it.
              ...(chosen ? { ...NO_FILTERS, query: result.query ?? "", aircraftType: result.type, militaryOnly: !!result.military } : filters),
              ...(result.ground !== undefined ? { hideGround: result.ground } : {}),
              ...(window ? { minAltitudeFt: result.minFt ?? null, maxAltitudeFt: result.maxFt ?? null } : {}),
            };
        const found = filterAircraft(traffic, next).length;
        // An empty map helps nobody: keep it as it was, unless Jet is about to fly somewhere else.
        if (!found && !focus && !result.reset) {
          const place = result.query && !result.type ? await find(result.query) : undefined;
          if (signal.aborted) return true;
          if (place) await open(place);
          else respond(t("none"), true);
          return true;
        }
        const before = filters;
        setUndo(() => () => setFilters(before));
        setFilters(next);
        setSettled("filter");
        respond(t("count", { n: found }));
      }
      if (focus) {
        await open(focus);
        return true;
      }
      return !result.soft;
    }
    try {
      const result = local(question, screen());
      if (result && (await act(result))) return;
      if (signal.aborted) return;
      setActing("think");
      const context = online && !paused() ? await gather(question, signal) : null;
      if (signal.aborted) return;
      const said = turns.filter((turn) => !turn.notice).flatMap((turn) => [turn.question, turn.answer]);
      const reply = context && (await askModel(question, context, said, signal));
      if (signal.aborted) return;
      if (reply && "action" in reply) {
        setFailed(false);
        const asked = fromModel(reply.action, filterAircraft(traffic, filters));
        if (!asked || !(await act(asked))) respond(t("cannot"), true);
        return;
      }
      setFailed(!reply);
      if (reply) setSettled("found");
      respond(reply ? reply.answer : t(online ? "offline" : "off"), !reply);
    } catch {
      if (!signal.aborted) respond(t("failed"), true);
    } finally {
      if (!signal.aborted) {
        setBusy(false);
        setActing(null);
        setAsked("");
        setReading(null);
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
          aria-label={t("settings")}
          title={t("settings")}
          aria-expanded={settings}
          onClick={() => setSettings(!settings)}
        >
          {online && !paused() ? t("cloud") : t("local")}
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
          <strong>{card.from || card.to ? `${card.from ?? "?"} → ${card.to ?? "?"}` : t("noRoute")}</strong>
          {status && <span>{status}</span>}
          {card.emergency && <span className="jet-alert">{card.emergency.code} · {card.emergency.label}</span>}
          {card.late && <small>{t("late")}</small>}
          {card.unconfirmed && (card.from || card.to) && <small>{t("usual")}</small>}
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
                setTurns([]);
                setFailed(false);
              }}
            />{" "}
            {t("ai")}
          </label>
          <small>{t("privacy")}</small>
        </div>
      )}
      <div className="jet-answer" aria-live="polite">
        {(asked || last) && <small className="jet-asked">{asked || last!.question}</small>}
        {asked ? <JetThinking label={reading ? t("reading", { place: reading }) : t("wait")} /> : last && <p key={turns.length + last.question}>{last.answer}</p>}
      </div>
      {undo && (
        <button
          type="button"
          className="jet-undo"
          disabled={busy}
          onClick={() => {
            undo();
            setUndo(null);
            setTurns([]);
          }}
        >
          {t("undo")}
        </button>
      )}
      <div className="jet-choices">
        {choices
          .filter(([q]) => q !== last?.question)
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
          placeholder={t("ask")}
          aria-label={t("ask")}
        />
        <button type="submit" disabled={busy || !query.trim()} aria-label={t("send")}>
          ↑
        </button>
      </form>
    </div>
  );
}
