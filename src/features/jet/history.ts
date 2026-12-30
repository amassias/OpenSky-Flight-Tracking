import { useEffect, useSyncExternalStore } from "react";
import type { Airport } from "../../shared/types";
import type { Criteria } from "./criteria";
import type { Choice } from "./understand";

/** Both ends of a flight, as an airport board observed them. */
export interface BoardRoute {
  from: string;
  fromCity: string;
  to: string;
  toCity: string;
  /** The place whose board says so. */
  board: string;
  /** From the FlightAware timetable, or only the usual route of the callsign, rather than from the traffic heard around the airport. */
  source?: "schedule" | "usual" | "unsure";
}

export interface Turn {
  question: string;
  answer: string;
  source?: keyof typeof import("./evidence").references;
  date: number;
  fr: boolean;
  /** Reference only, never a cached weather report. */
  airport?: Airport;
  /** ICAO code of the airport open on the map when the question was asked. */
  selected?: string;
  /** A code follow-up rechecks the whole list until the visitor chooses. */
  ambiguousPlace?: string;
  topic?: string;
  flightCallsign?: string;
  /** Said by the page, not an answer: left out of what the model reads. */
  notice?: boolean;
  criteria?: Criteria;
  /** How many aircraft matched, the one on the card included. */
  count?: number;
  result?: { icao24: string; callsign: string; label: string; details: string; route?: BoardRoute };
  /** The next best ones, each with its own card. */
  others?: NonNullable<Turn["result"]>[];
  /** What to answer, when Jet asks. */
  choices?: Choice[];
  /** Two airports side by side, from their own reports. */
  table?: { columns: string[]; rows: { label: string; values: string[] }[] };
  /** Found in the view: "another one" looks there again rather than across the world. */
  scope?: "view";
  /** "Another one" asks this again. */
  again?: "surprise";
  /** The aircraft open on the map when the question was asked. */
  open?: string;
  /** Matches the active filters keep off the map. */
  hidden?: number;
}
/** The most recent turn that has a result, or a search to carry on from. */
export const lastWith = (turns: readonly Turn[], field: "result" | "criteria") => [...turns].reverse().find((turn) => turn[field]);

/** What the model reads of a past exchange. A search is told as a search: given the sentence, it copies it with made-up figures. */
export const recall = ({ answer, criteria }: Turn) => (criteria ? `ACTION ${JSON.stringify({ do: "search", ...criteria })}` : answer);

export type Thread = { id: string; turns: Turn[] };
type State = { threads: Thread[]; active: string; ready: boolean; temporary: boolean };

let state: State = { threads: [], active: "", ready: false, temporary: false };
const listeners = new Set<() => void>();
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};
function update(patch: Partial<State>) {
  state = { ...state, ...patch };
  listeners.forEach((listener) => listener());
}

let db: IDBDatabase | undefined;
let started = false;
let writing = 0;
function fallback() {
  update({ ready: true, temporary: true });
}
const store = (mode?: IDBTransactionMode) => db!.transaction("history", mode).objectStore("history");

function load() {
  if (started) return;
  started = true;
  try {
    const req = indexedDB.open("skytrace-jet", 1);
    req.onupgradeneeded = () => req.result.createObjectStore("history");
    req.onblocked = req.onerror = fallback;
    req.onsuccess = () => {
      if (state.ready) {
        req.result.close();
        return;
      }
      db = req.result;
      db.onversionchange = () => {
        db?.close();
        db = undefined;
        fallback();
      };
      const read = store().get("threads");
      read.onerror = fallback;
      read.onsuccess = () => update({ ...read.result, ready: true });
    };
  } catch {
    fallback();
  }
}

/** Picks up what another tab wrote since. */
function refresh() {
  if (!db || writing) return;
  try {
    const read = store().get("threads");
    read.onsuccess = () => {
      if (!writing) update({ threads: read.result?.threads ?? [] });
    };
  } catch {
    fallback();
  }
}

/**
 * Changes the stored conversations, not this tab's copy of them: reading and writing in one transaction
 * keeps what another tab added. `confirmed` waits for the disk, so that a deletion is never just apparent.
 */
function save(change: (threads: Thread[]) => Thread[], active: string, confirmed = false) {
  if (!db || !confirmed) update({ threads: change(state.threads), active });
  if (!db) return;
  try {
    const history = store("readwrite");
    let threads: Thread[] = [];
    writing++;
    history.transaction.onabort = () => {
      writing--;
      fallback();
    };
    history.transaction.oncomplete = () => {
      // With another write on its way, this one is already out of date.
      if (--writing === 0) update(confirmed ? { threads, active } : { threads });
    };
    const read = history.get("threads");
    read.onsuccess = () => {
      threads = change(read.result?.threads ?? []);
      history.put({ threads, active }, "threads");
    };
  } catch {
    writing = 0;
    fallback();
  }
}

export function useHistory() {
  const snapshot = useSyncExternalStore(subscribe, () => state);
  useEffect(load, []);
  return {
    ...snapshot,
    turns: snapshot.threads.find((thread) => thread.id === snapshot.active)?.turns ?? NO_TURNS,
    refresh,
    append(turn: Turn) {
      const id = state.active || crypto.randomUUID();
      save((threads) => [
        { id, turns: [...(threads.find((thread) => thread.id === id)?.turns ?? []), turn] },
        ...threads.filter((thread) => thread.id !== id),
      ], id);
    },
    select: (id: string) => save((threads) => threads, id),
    remove: (id: string) => save((threads) => threads.filter((thread) => thread.id !== id), id === state.active ? "" : state.active, true),
  };
}
const NO_TURNS: Turn[] = [];
