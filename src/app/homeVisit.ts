import { readStored } from "../shared/hooks/usePersistentState";

const SEEN = "skytrace-onboarded";

/** "leaving" lasts while the home page goes and the interface arrives. */
export type HomeState = "open" | "leaving" | "closed";

/** The home page greets a first visit to the bare address. A link to a place, a flight or an embed opens what it names. */
export function opensOnHome(location: Pick<Location, "pathname" | "search">): boolean {
  return location.pathname === "/" && location.search === "" && !readStored<unknown>(SEEN, false);
}

export function rememberHome() {
  try { window.localStorage.setItem(SEEN, "true"); } catch { /* The home page simply greets again. */ }
}
