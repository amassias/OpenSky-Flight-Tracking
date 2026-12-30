import type { Airport } from "../../shared/types";
import { normalize } from "./places";

/*
 * People do not type the way the rules are written: "open up chales de gaulles airpot". A question is put
 * in the words the rules know before they read it, and a place that stays doubtful becomes a choice.
 */

/** A reply the visitor can press: it asks `ask`. */
export interface Choice {
  label: string;
  detail?: string;
  ask: string;
}

/** A place no airport is named after, with those that have a name like it. */
export interface Doubt {
  place: string;
  airports: Airport[];
}

/** Typed letters between two words: one added, missing, changed or swapped. */
export function oneTypo(a: string, b: string): boolean {
  if (a === b) return true;
  if (Math.abs(a.length - b.length) > 1) return false;
  let start = 0;
  while (start < a.length && a[start] === b[start]) start++;
  const rest = (left: number, right: number) => a.slice(start + left) === b.slice(start + right);
  return rest(1, 1) || rest(1, 0) || rest(0, 1) || (a[start] === b[start + 1] && a[start + 1] === b[start] && rest(2, 2));
}

/** The same word, give or take a typo or two in a long one. */
export const sameWord = (a: string, b: string) =>
  oneTypo(a, b) || (Math.min(a.length, b.length) > 6 && a.slice(0, 3) === b.slice(0, 3) && Math.abs(a.length - b.length) < 3);

/** Long words of Jet's own vocabulary, none of them one letter away from another common word. */
const WORDS = "airport airports aeroport aeroports weather flight flights aircraft closest nearest highest fastest departures arrivals satellite turbulence turbulences registration immatriculation".split(" ");
const spelled = (word: string) => {
  const plain = normalize(word);
  if (plain.length < 5 || WORDS.includes(plain) || !/^[a-z]+$/.test(plain)) return word;
  return WORDS.find((known) => known[0] === plain[0] && oneTypo(plain, known)) ?? word;
};

const POLITE = "(?:(?:hey|ok|salut|hello|hi)[ ,]+)?(?:jet[ ,]+)?(?:(?:please|svp|stp|s'il te pla[iî]t|s'il vous pla[iî]t)[ ,]+)?(?:(?:can|could|would|will) (?:you|u|ya) (?:please |pls |plz )?|i (?:want|wanna|need|would like|'d like) (?:you )?(?:to )?|i'd like (?:you )?(?:to )?|let's |(?:est-ce que )?tu peux |peux[- ]tu |pourrais[- ]tu |tu pourrais |je (?:veux|voudrais|aimerais) (?:que tu )?|j'aimerais )?";
const OPEN_EN = "open(?: up)?|pull up|bring up|bring me to|take me(?: over)? to|go(?: over)? to|fly(?: me| over)? to|jump to|head(?: over)? to|navigate to|move to|zoom(?: in)?(?: on| to| into)|(?:show me|see|view|check out|look at) (?=(?:the )?[^ ]+(?: [^ ]+){0,3} airports?$)";
const OPEN_FR = "ouvr(?:e|ir|es|ez)(?:[- ]moi)?|(?:em|a)m[eè]ne[- ]moi (?:[aà] |au |aux |sur |vers )|va (?:[aà] |au |aux |sur |vers )|aller (?:[aà] |au |aux |sur |vers )|zoome?r? sur|centre(?:r)? (?:la carte )?sur|direction";
const opening = (words: string) => new RegExp(`^${POLITE}(?:${words}) ?(?=\\S)`, "i");
const opensEnglish = opening(OPEN_EN), opensFrench = opening(OPEN_FR);

/** The same request in the words the rules read: one verb to open things, common words spelled right. */
export function plainly(question: string): string {
  const text = question.replace(/’/g, "'").replace(/\s+/g, " ").trim().replace(/[\p{L}]+/gu, spelled)
    // "pls" is also an airport's code: said last, it is only polite.
    .replace(/[ ,]+(?:please|pls|plz|thx|thanks|stp|svp|s'il (?:te|vous) pla[iî]t|merci)(?=[ !?.]*$)/i, "");
  if (opensEnglish.test(text)) return text.replace(opensEnglish, "open ");
  if (opensFrench.test(text)) return text.replace(opensFrench, "ouvre ");
  return text === question.trim().replace(/’/g, "'") ? question.trim() : text;
}

/** Airports whose name resembles what was typed, when none has it. */
export const lookalikes = (hits: readonly Airport[]) => hits.filter((hit) => hit.match === "close" || hit.match === "similar").slice(0, 4);

/** The question again with the doubtful place replaced by an airport's code. */
export function withPlace(question: string, place: string, code: string): string {
  const at = normalize(question).indexOf(normalize(place));
  // Same length once accents are gone, so the position holds in the original.
  if (at < 0 || normalize(question).length !== question.length) return `airport ${code}`;
  return (question.slice(0, at) + code + question.slice(at + normalize(place).length)).trim();
}

export function airportChoice(hit: Airport, fr: boolean, ask: string): Choice {
  const country = /^[A-Z]{2}$/.test(hit.country) ? new Intl.DisplayNames([fr ? "fr" : "en"], { type: "region" }).of(hit.country) : hit.country;
  const city = hit.city?.split(/[,(/]/)[0].trim();
  return {
    label: hit.name.replace(/ (?:International )?Airport\b.*$/i, "") || hit.name,
    detail: [hit.iata || hit.icao, city && !normalize(hit.name).includes(normalize(city)) ? city : undefined, country].filter(Boolean).join(", "),
    ask,
  };
}

/** Choices the model proposes when it hesitates. Anything unexpected is refused. */
export function fromAsk(action: unknown): { question: string; choices: Choice[] } | undefined {
  const a = action as { do?: unknown; question?: unknown; options?: unknown };
  if (a?.do !== "ask" || typeof a.question !== "string" || !Array.isArray(a.options)) return;
  const clean = (value: unknown, limit: number) => (typeof value === "string" && value.trim() && value.length <= limit && !/[<>{}\n]/.test(value) ? value.trim() : undefined);
  const question = clean(a.question, 160);
  const options = [...new Set(a.options.map((option) => clean(option, 80)))];
  if (!question || options.length < 2 || options.length > 4 || options.some((option) => !option)) return;
  return { question, choices: options.map((option) => ({ label: option!, ask: option! })) };
}
