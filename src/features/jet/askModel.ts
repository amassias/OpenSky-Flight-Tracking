import { normalize } from "./places";

const WANTS_DETAIL = /detail|developpe|en savoir plus|longuement|more about|in depth|explique|explain|decode|decrypte|metar|\btaf\b/;
/** Full stops that do not end a sentence. */
const ABBREVIATION = /(?:\b(?:approx|env|etc|ex|vs|st|mr|mrs|dr|no|min|max)|\b[a-z])\.$/i;

/** The model is asked to be brief and does not always listen: keep two sentences unless detail was asked. */
export function brief(answer: string, question: string) {
  const text = answer.trim();
  if (WANTS_DETAIL.test(normalize(question)) || /(?:^|\s)2[.)]\s/.test(text)) return text;
  const sentences: string[] = [];
  for (const part of text.split(/(?<=[.!?])\s+(?=\p{Lu})/u)) {
    if (sentences.length && ABBREVIATION.test(sentences.at(-1)!)) sentences.push(`${sentences.pop()} ${part}`);
    else sentences.push(part);
  }
  const two = sentences.slice(0, 2).join(" ");
  // "Non." alone says too little to stand without its reason.
  return two.split(/\s+/).length <= 40 || sentences[0].split(/\s+/).length < 4 ? two : sentences[0];
}

let resumeAt = 0;
export function paused() {
  return Date.now() < resumeAt;
}

/** Words, or a change to the map that the model proposes: see actions.ts. */
export type Reply = { answer: string } | { action: object };

/** Null means online answers are off for a while; a refused question throws and only costs itself. */
export async function askModel(question: string, context: object, history: string[], signal: AbortSignal, lookup = true): Promise<Reply | null> {
  if (paused()) return null;
  let refused = false;
  try {
    const response = await fetch("https://skytrace-jet.arthur-massias.workers.dev/ask", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "omit",
      referrerPolicy: "no-referrer",
      body: encodeRequest(question, context, history, lookup),
      signal: AbortSignal.any([signal, AbortSignal.timeout(18000)]),
    });
    const data = await response.json();
    if (response.ok && typeof data.answer === "string") return { answer: brief(data.answer, question) };
    if (response.ok && data.action && typeof data.action === "object") return { action: data.action };
    if (response.status === 429 && data.reason === "quota") {
      resumeAt = (Math.floor(Date.now() / 86400000) + 1) * 86400000;
      return null;
    }
    refused = response.status === 400 || response.status === 403;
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
export function encodeRequest(question: string, observations: object, history: string[], lookup = true) {
  const recent = history.slice(-4).map((s) => s.slice(0, 320));
  if (recent.length % 2) recent.shift();
  const context = { ...observations } as Record<string, unknown>;
  const encode = () => JSON.stringify({ question, context, history: recent, can: lookup ? "act" : undefined, search: lookup, lookup });
  const encoder = new TextEncoder();
  const fits = () => encode().length <= 6000 && encoder.encode(encode()).length <= 8192;
  while (recent.length && !fits()) recent.splice(0, 2);
  for (const key of ["map", "flight", "airport"]) {
    if (fits()) break;
    delete context[key];
  }
  if (!fits()) throw new Error("Request too long");
  return encode();
}
