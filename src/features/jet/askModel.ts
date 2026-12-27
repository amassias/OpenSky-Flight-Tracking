import { readStreamReply } from "./streamReply";

let resumeAt = 0;
let quotaUntil = 0;
export const quotaExhausted = () => Date.now() < quotaUntil;
export function paused() {
  return Date.now() < resumeAt;
}

/** Words, or a change to the map that the model proposes: see actions.ts. */
export type Reply = { answer: string } | { action: object };

/** Null means online answers are off for a while; a refused question throws and only costs itself. */
export async function askModel(question: string, context: object, history: string[], signal: AbortSignal, lookup = true, update?: (text: string) => void): Promise<Reply | null> {
  if (paused()) return null;
  let refused = false;
  const deadline = AbortSignal.any([signal, AbortSignal.timeout(24000)]);
  try {
    const response = await fetch("https://skytrace-jet.arthur-massias.workers.dev/ask", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "omit",
      referrerPolicy: "no-referrer",
      body: encodeRequest(question, context, history, lookup, !!update),
      signal: deadline,
    });
    const streamed = response.ok && response.headers.get("content-type")?.includes("application/x-ndjson") && response.body;
    const data = streamed ? await readStreamReply(streamed, deadline, update) : await response.json();
    if (signal.aborted) return null;
    if (response.ok && typeof data.answer === "string" && data.answer.trim()) return { answer: data.answer.trim() };
    if (response.ok && data.action && typeof data.action === "object") return { action: data.action };
    if ((response.status === 429 || streamed) && data.reason === "quota") {
      quotaUntil = resumeAt = (Math.floor(Date.now() / 86400000) + 1) * 86400000;
      return null;
    }
    refused = response.status === 400 || response.status === 403 || data.reason === "blocked";
  } catch {
    if (signal.aborted) return null;
  }
  if (refused) throw new Error("Question refused");
  resumeAt = Date.now() + 60000;
  return null;
}

/**
 * `can` and `search` tell the Worker what this page knows how to carry out; an older Worker ignores `search`.
 * Keep full message pairs. The server checks both bytes and serialized characters.
 */
export function encodeRequest(question: string, observations: object, history: string[], lookup = true, stream = false) {
  const recent = history.slice(-8).map((s) => s.slice(0, 320));
  if (recent.length % 2) recent.shift();
  const context = { ...observations } as Record<string, unknown>;
  const encode = () => JSON.stringify({ question, context, history: recent, can: lookup ? "act" : undefined, search: lookup, data: lookup, lookup, stream: stream || undefined });
  const encoder = new TextEncoder();
  const fits = () => encode().length <= 6000 && encoder.encode(encode()).length <= 8192;
  while (recent.length && !fits()) recent.splice(0, 2);
  for (const key of ["map", "flight", "airport", "comparison"]) {
    if (fits()) break;
    delete context[key];
  }
  if (!fits()) throw new Error("Request too long");
  return encode();
}
