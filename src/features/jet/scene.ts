/** The eleven things Jet can be seen doing, plus the calm pose it returns to. */
export type Scene =
  | "hello" | "listen" | "search" | "think" | "weather" | "airport"
  | "filter" | "found" | "landing" | "coffee" | "sleep" | "rest";

export function pickScene(state: {
  /** The command or question being handled right now. */
  acting: Scene | null;
  typing: boolean;
  /** Online answers are unavailable: the last question failed or the quota is spent. */
  asleep: boolean;
  idle: boolean;
  /** Where the last exchange left Jet. */
  settled: Scene;
}): Scene {
  if (state.acting) return state.acting;
  if (state.typing) return "listen";
  // A local answer still gets its own pose while online answers are off.
  if (state.asleep && ["hello", "rest", "found"].includes(state.settled)) return "sleep";
  return state.idle ? "coffee" : state.settled;
}

/** The pose that goes with an answer read off the card or the built-in glossary. */
export function topicScene(question: string): Scene {
  if (/atterri|\bland\b|arrive-t|quand arrive/i.test(question)) return "landing";
  if (/m[eé]t[eé]o|weather|pluie|\brain\b|\b(mvfr|vfr|ifr|lifr)\b/i.test(question)) return "weather";
  return "rest";
}
