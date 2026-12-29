import type { TrackPoint } from "../../shared/types";

/** How far back the story goes, and the silence after which two points no longer belong together. */
const WINDOW = 30 * 60;
const SILENCE = 10 * 60;
/** Metres: less than this between two ends is a level flight. */
const LEVEL = 200;

type Phase = { kind: "climb" | "descent" | "level"; from: number; to: number; minutes: number };
interface Reading {
  phases: Phase[];
  /** Complete turns, all on the same side, in one stretch. */
  loops: { turns: number; side: "left" | "right"; minutes: number } | null;
  minutes: number;
}

/** What the recent part of a track shows, read from its points alone. */
export function readTrack(path: readonly TrackPoint[], now: number): Reading {
  let points = path.filter(([time]) => time >= now - WINDOW && time <= now + 60);
  points = points.slice(points.reduce((cut, point, i) => (i > 0 && point[0] - points[i - 1][0] > SILENCE ? i : cut), 0));
  const minutes = points.length > 1 ? Math.round((points[points.length - 1][0] - points[0][0]) / 60) : 0;
  return { phases: phasesOf(points), loops: loopsOf(points), minutes };
}

function phasesOf(points: readonly TrackPoint[]): Phase[] {
  // Of the time on the ground, only the ends count: where the climb starts, where the descent stops.
  const heights = points.filter((point, i) => point[3] != null && !(point[5] && (points[i - 1]?.[5] ?? true) && (points[i + 1]?.[5] ?? true)))
    .map((point) => ({ time: point[0], metres: point[3]! }));
  const steps: { kind: Phase["kind"]; from: (typeof heights)[0]; to: (typeof heights)[0] }[] = [];
  for (let i = 1; i < heights.length; i++) {
    const from = heights[i - 1], to = heights[i];
    const rate = (to.metres - from.metres) / Math.max(1, to.time - from.time);
    const kind = rate > 1.2 ? "climb" : rate < -1.2 ? "descent" : "level";
    const last = steps[steps.length - 1];
    if (last?.kind === kind) last.to = to;
    else steps.push({ kind, from, to });
  }
  const phases: Phase[] = [];
  for (const { kind, from, to } of steps) {
    // A short pause in a climb is still the same climb.
    const slight = kind !== "level" && Math.abs(to.metres - from.metres) < LEVEL || kind === "level" && to.time - from.time < 120;
    const last = phases[phases.length - 1];
    const minutes = (to.time - from.time) / 60;
    if (last && (slight || last.kind === kind)) { last.to = to.metres; last.minutes += minutes; }
    else phases.push({ kind: slight ? "level" : kind, from: from.metres, to: to.metres, minutes });
  }
  return phases;
}

function loopsOf(points: readonly TrackPoint[]): Reading["loops"] {
  const headings = points.filter((point) => point[4] != null && !point[5]);
  let best: Reading["loops"] = null;
  let sum = 0, since = 0;
  for (let i = 1; i < headings.length; i++) {
    const turn = ((headings[i][4]! - headings[i - 1][4]! + 540) % 360) - 180;
    // Between two distant points the shorter way round is only a guess.
    const unsure = Math.abs(turn) > 150 || headings[i][0] - headings[i - 1][0] > 240;
    if (unsure || (Math.abs(turn) > 10 && Math.sign(turn) !== Math.sign(sum) && sum !== 0)) { sum = unsure ? 0 : turn; since = unsure ? i : i - 1; }
    else {
      // A turn starts where the heading first changes.
      if (sum === 0) since = i - 1;
      sum += turn;
    }
    const turns = Math.floor((Math.abs(sum) + 20) / 360);
    if (turns > (best?.turns ?? 0)) best = { turns, side: sum > 0 ? "right" : "left", minutes: Math.round((headings[i][0] - headings[since][0]) / 60) };
  }
  return best;
}

/** The last half hour of a flight in a few sentences. Null: the track is too short to say anything. */
export function flightStory(path: readonly TrackPoint[], now: number, fr: boolean): string | null {
  const { phases, loops, minutes } = readTrack(path, now);
  if (!phases.length || minutes < 1) return null;
  const feet = (metres: number) => `${(Math.round((metres * 3.28084) / 100) * 100).toLocaleString(fr ? "fr-FR" : "en-US")} ft`;
  const lasting = (value: number) => `${Math.max(1, Math.round(value))} min`;
  const told = phases.slice(-3).map(({ kind, from, to, minutes: length }) => {
    if (kind === "level") return fr ? `en palier vers ${feet(to)} pendant ${lasting(length)}` : `level near ${feet(to)} for ${lasting(length)}`;
    if (fr) return `${kind === "climb" ? "montée" : "descente"} de ${feet(from)} à ${feet(to)} en ${lasting(length)}`;
    return `${kind === "climb" ? "climb" : "descent"} from ${feet(from)} to ${feet(to)} in ${lasting(length)}`;
  });
  const list = told.join(fr ? ", puis " : ", then ");
  const parts = [fr ? `Sur les ${minutes} dernières minutes reçues : ${list}.` : `Over the last ${minutes} minutes received: ${list}.`];
  if (loops) {
    const { turns, side } = loops;
    parts.push(fr
      ? `Il a fait ${turns === 1 ? "un tour complet" : `${turns} tours complets`} par la ${side === "right" ? "droite" : "gauche"} en ${lasting(loops.minutes)}. Cela ressemble à une attente ou à un travail aérien ; la trace ne dit pas pourquoi.`
      : `It made ${turns === 1 ? "a full turn" : `${turns} full turns`} to the ${side} in ${lasting(loops.minutes)}. That looks like a hold or aerial work; the track does not say why.`);
  }
  return parts.join(" ");
}
