import type { FlightAwareDetails } from "../../shared/types";

export interface Duration {
  kind: "total" | "elapsed" | "remaining";
  op: ">" | ">=" | "<" | "<=" | "=" | "range" | "inside";
  minutes: number;
  upper?: number;
}

const unit = /(\d{1,4})\s*(?:h(?:ours?|eures?|rs?)?(?:\s*([0-5]?\d)(?:\s*min(?:utes?)?)?)?|(min(?:utes?)?))\b/;
const operators = [
  ["at least|au moins|minimum", ">="],
  ["at most|au plus|maximum", "<="],
  ["plus de|superieure? a|exceeding|longer than|more than|over", ">"],
  ["moins de|inferieure? a|under|less than|shorter than", "<"],
  ["exactement|exactly", "="],
] as const;

export function readDuration(q: string): { duration: Duration; rest: string } | undefined {
  const numbers = [
    "zero une deux trois quatre cinq six sept huit neuf dix onze douze treize quatorze quinze seize",
    "zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen",
  ];
  q = q
    .replace(/\b([a-z]+)(?= (?:heures?|hours?|minutes?)\b)/g, (word) => {
      const n = Math.max(...numbers.map((list) => list.split(" ").indexOf(word)));
      return n > 0 ? String(n) : word;
    })
    .replace(/\b(?:qui a decolle il y a|aloft for|in flight for)\b/g, "airborne for")
    .replace(/\b(?:(?:that|which) )?(?:has|have) been (?=airborne|in the air|flying)/g, "")
    .replace(/\bsomething airborne for\b/, "a flight airborne for")
    .replace(/\bd[' ]une duree\b/, "duree")
    .replace(/\bd[' ](?=\d)/g, "de ")
    .replace(/\b(?:long courrier|long haul flight)\b/, "flight")
    .replace(/\btu as ca$/, "")
    .trim();
  const match = unit.exec(q);
  if (!match) return;
  const value = (m: RegExpExecArray) => Number(m[1]) * (m[3] ? 1 : 60) + Number(m[2] ?? 0);
  const minutes = value(match);
  const before = q.slice(0, match.index).trim();
  const after = q.slice(match.index + match[0].length).trim();
  const kind = /\b(?:depuis|airborne for|in the air for|flying for|temps ecoule)\b/.test(before)
    ? "elapsed"
    // "Landing in 40 minutes" is time left; "landing in Asia" is a place.
    : /\b(?:reste|restant|left|remaining)\b/.test(q) || /\blanding in(?: (?:at least|at most|less than|more than|under|over|exactly|between))?$/.test(before)
      ? "remaining"
      : "total";
  const prefix =
    /\b(?:qui dure|dure|duree|durant|lasting|with|with a duration of|airborne for|in the air for|flying for|en vol depuis|depuis|auquel il reste|il reste|landing in|de|d|for)$/;
  const comparison = operators.find(([words]) => new RegExp("\\b(?:" + words + ")$").test(before));
  const range = /\b(?:entre|between)$/.test(before);
  const inside = comparison?.[1] === ">" && /^(?:but less than|mais moins de) /.test(after);
  const second = inside || (range && /^(?:et|and) /.test(after)) ? unit.exec(after) : null;
  if (!comparison && !second && !prefix.test(before)) return;
  if (inside && !second) return;
  const start = before
    .replace(new RegExp("\\b(?:" + (comparison?.[0] ?? "entre|between") + ")$"), "")
    .trim()
    .replace(prefix, "")
    .replace(/\blasts$/, "");
  const end = (second ? after.slice(second.index + second[0].length).trim() : after)
    .replace(/^(?:de vol|de duree totale|remaining|left)\b/, "")
    .replace(/\b(?:sans changer la carte|without changing the map)$/, "");
  if (second && value(second) < minutes) return;
  return {
    duration: {
      kind,
      minutes,
      op: inside ? "inside" : second ? "range" : (comparison?.[1] ?? "="),
      ...(second ? { upper: value(second) } : {}),
    },
    rest: (start + " " + end).replace(/\s+/g, " ").trim(),
  };
}

export function matchesDuration(n: number, d: Duration) {
  switch (d.op) {
    case ">":
      return n > d.minutes;
    case "<":
      return n < d.minutes;
    case ">=":
      return n >= d.minutes;
    case "<=":
      return n <= d.minutes;
    case "=":
      return n === d.minutes;
    case "inside":
      return n > d.minutes && n < d.upper!;
    case "range":
      return n >= d.minutes && n <= d.upper!;
  }
}

const instant = (s?: string | null) => (s && /(?:Z|[+-]\d\d:\d\d)$/.test(s) ? Date.parse(s) : NaN);
export function measure(row: FlightAwareDetails, kind: Duration["kind"], now: number) {
  if (!row.matches_current_flight || row.cancelled || row.diverted || row.actual_on || row.actual_in) return;
  const off = instant(row.actual_off);
  if (!(off <= now && now - off < 36 * 3600000)) return;
  const ms =
    kind === "elapsed"
      ? now - off
      : kind === "remaining"
        ? instant(row.estimated_on) - now
        : instant(row.scheduled_on) - instant(row.scheduled_off);
  if (ms > 0 && ms < 36 * 3600000) return ms / 60000;
}

/** Only add a duration to an explicit UTC departure. No timezone inference. */
export function utcArrival(question: string, fr: boolean) {
  const q = question
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
  const departure = /\b(?:depart(?:ure)?|decolle|take off|leave)\s+(?:(?:at|a) )?([01]?\d|2[0-3]):([0-5]\d)\s*(?:utc|z)\b/.exec(q);
  if (!departure || !/\b(?:arrival|arrive|arrivee|atterrissage)\b/.test(q)) return;
  const elapsed = /\b(?:duree|fly|flight time|flying for|pendant)\s*(?:de |of )?(.+)/.exec(q)?.[1];
  if (!elapsed || !/^\d/.test(elapsed)) return;
  const duration = readDuration("lasting " + elapsed)?.duration;
  if (!duration || duration.op !== "=" || duration.minutes > 36 * 60) return;
  const total = +departure[1] * 60 + +departure[2] + duration.minutes;
  const clock = [Math.floor(total / 60) % 24, total % 60].map((n) => String(n).padStart(2, "0")).join(":");
  const day = Math.floor(total / 1440);
  return (fr ? "Arrivée calculée à " : "Calculated arrival at ") + clock + " UTC" + (day ? (fr ? " (J+" : " (D+") + day + ")" : "") + ".";
}
