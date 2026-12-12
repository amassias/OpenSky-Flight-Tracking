/**
 * Embedded mode: `/embed?at=lat,lon,zoom` is the same read-only map without the top bar, the
 * traffic panel or the tour, meant for an iframe. `panel=1` keeps the traffic panel.
 */
export function embedMode(location: Pick<Location, "pathname" | "search">): { embed: boolean; panel: boolean } {
  const embed = location.pathname.replace(/\/+$/, "") === "/embed";
  return { embed, panel: embed && new URLSearchParams(location.search).get("panel") === "1" };
}

export function applyEmbedMode(root: HTMLElement, location: Pick<Location, "pathname" | "search">) {
  const mode = embedMode(location);
  root.classList.toggle("embed", mode.embed);
  root.classList.toggle("embed-panel", mode.panel);
  return mode;
}
