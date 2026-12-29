import { useSyncExternalStore } from "react";

/** The instant of the trace the altitude chart is being read at, in Unix seconds; the map shows it. */
let time: number | null = null;
const listeners = new Set<() => void>();

export function setScrub(next: number | null) {
  if (next === time) return;
  time = next;
  listeners.forEach((listener) => listener());
}
const subscribe = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; };
export const useScrub = () => useSyncExternalStore(subscribe, () => time, () => time);
