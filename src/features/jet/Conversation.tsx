import { useEffect, useLayoutEffect, useRef } from "react";
import type { Airport, Flight } from "../../shared/types";
import { lastWith, type Turn } from "./history";
import { aircraftModel } from "../../shared/aircraftIdentity";
import { altitudeText, speedText, useUnits } from "../../shared/units";
import { recentPosition, references } from "./evidence";
import { JetThinking } from "./JetThinking";
import { ResultCard } from "./ResultCard";
import { jetText, useJetText } from "./text";

/** What the ranking was about, or else the altitude. */
function measure(flight: Flight | undefined, sort: string | undefined, units: ReturnType<typeof useUnits>) {
  if (!flight) return "";
  if (sort === "fastest" || sort === "slowest") return flight.velocity == null ? "" : speedText(flight.velocity, units);
  return flight.on_ground || flight.baro_altitude == null ? "" : altitudeText(flight.baro_altitude, units);
}

interface Props {
  turns: readonly Turn[];
  asked: string;
  draft: string;
  reading: string | null;
  busy: boolean;
  traffic: readonly Flight[];
  airports?: ReadonlyMap<string, Airport>;
  view: (turn: Turn, target?: Turn["result"]) => void;
  /** Sends the reply the visitor pressed. */
  choose: (ask: string) => void;
  /** Takes back the last change to the map, as long as it can be. */
  undo?: () => void;
}

function displayAnswer(text: string) {
  return text.replace(/^[ \t]*[·•⋅∙]+[ \t]*/gm, "").replace(/[ \t]*[·•⋅∙]+[ \t]*/g, ", ");
}

export function Conversation({ turns, asked, draft, reading, busy, traffic, airports, view, choose, undo }: Props) {
  const t = useJetText();
  const log = useRef<HTMLDivElement>(null);
  const following = useRef(true);
  /** Shows the end, or the start of the last exchange when it is taller than the panel. */
  const follow = () => {
    const box = log.current;
    const last = box?.lastElementChild;
    if (!box || !last || !following.current) return;
    const top = last.getBoundingClientRect().top - box.getBoundingClientRect().top + box.scrollTop;
    box.scrollTop = Math.min(top, box.scrollHeight - box.clientHeight);
  };
  useLayoutEffect(() => {
    following.current = true;
    follow();
  }, [turns, asked, reading]);
  // A route or a logo that arrives later makes the last card grow.
  useEffect(() => {
    const last = log.current?.lastElementChild;
    if (!last || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(follow);
    observer.observe(last);
    return () => observer.disconnect();
  }, [turns, asked]);
  const units = useUnits();
  const latestResult = lastWith(turns, "result");
  return (
    <div
      ref={log}
      className="jet-answer"
      role="log"
      aria-live="polite"
      onWheel={() => (following.current = false)}
      onTouchMove={() => (following.current = false)}
    >
      {turns.map((turn, i) => {
        const { result } = turn;
        return (
          <article key={i}>
            <span className="jet-asked">{turn.question}</span>
            <p>
              {displayAnswer(turn.answer)}{" "}
              {turn.source && references[turn.source] && (
                <a href={references[turn.source][1]} target="_blank" rel="noopener noreferrer">{references[turn.source][0]}</a>
              )}
              {undo && i === turns.length - 1 && !asked && (
                <button type="button" className="jet-undo" disabled={busy} onClick={undo}>
                  {jetText(turn.fr)("undo")}
                </button>
              )}
            </p>
            {!!turn.choices?.length && i === turns.length - 1 && !asked && (
              <ul className="jet-options" aria-label={jetText(turn.fr)("choose")}>
                {turn.choices.map((choice) => (
                  <li key={choice.ask}><button type="button" disabled={busy} onClick={() => choose(choice.ask)}>
                    <strong>{choice.label}</strong>
                    {choice.detail && <span>{choice.detail}</span>}
                  </button></li>
                ))}
              </ul>
            )}
            {result && (
              <ResultCard
                turn={turn}
                live={traffic.find((flight) => flight.icao24 === result.icao24)}
                airports={airports}
                full={turn === latestResult}
                disabled={busy}
                open={() => view(turn)}
              />
            )}
            {turn.table && (
              <table className="jet-table">
                <thead><tr><td />{turn.table.columns.map((name) => <th key={name} scope="col">{name}</th>)}</tr></thead>
                <tbody>{turn.table.rows.map((row) => <tr key={row.label}><th scope="row">{row.label}</th>{row.values.map((value, n) => <td key={n}>{value}</td>)}</tr>)}</tbody>
              </table>
            )}
            {!!turn.others?.length && i === turns.length - 1 && (
              <ul className="jet-others">
                {turn.others.map((item) => (
                  <li key={item.icao24}><button type="button" disabled={busy} onClick={() => view(turn, item)} aria-label={`${jetText(turn.fr)("view")}: ${item.callsign}`}>
                    <strong>{item.callsign}</strong>
                    <span>{[item.label, aircraftModel(item.details) ?? item.details].filter(Boolean).join(", ")}</span>
                    <span>{measure(traffic.find((flight) => flight.icao24 === item.icao24 && recentPosition(flight)), turn.criteria?.sort, units)}</span>
                  </button></li>
                ))}
              </ul>
            )}
          </article>
        );
      })}
      {asked && (
        <article>
          <span className="jet-asked">{asked}</span>
          {draft ? <p aria-live="off" className="jet-stream">{displayAnswer(draft)}</p> : <JetThinking label={reading ? t("reading", { place: reading }) : t("wait")} />}
        </article>
      )}
    </div>
  );
}
