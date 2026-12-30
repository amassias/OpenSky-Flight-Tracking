import { api } from "./api";
import type { LiveFlightsResponse } from "./types";

/** The Global snapshot is republished every two or three minutes: within this time a new download brings nothing. */
const REUSE_MS = 60_000;

let last: { answer: LiveFlightsResponse; at: number } | null = null;

export function rememberSnapshot(answer: LiveFlightsResponse) {
  if (!answer.degraded) last = { answer, at: Date.now() };
}

/** The Global snapshot the map, Jet or the alerts just read, else a new download. */
export async function recentSnapshot(signal?: AbortSignal): Promise<LiveFlightsResponse> {
  if (last && Date.now() - last.at < REUSE_MS) return last.answer;
  const answer = await api.globalSnapshot(signal);
  rememberSnapshot(answer);
  return answer;
}

export function forgetSnapshot() { last = null; }
