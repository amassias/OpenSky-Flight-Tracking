import { AIRCRAFT_BOX, aircraftSilhouette, type AircraftLook, type AircraftSilhouette } from "./aircraftSilhouette";

const VIEW_BOX = `0 0 ${AIRCRAFT_BOX} ${AIRCRAFT_BOX}`;
const DETAIL = 'fill="none" stroke="#000" stroke-opacity=".5" stroke-width="9"';
const markup = new Map<string, string>();

/** The inline SVG of a detailed marker. It takes the marker's colour, and its rotor can turn. */
function glyphSvg({ id, body, detail, rotor }: AircraftSilhouette): string {
  let svg = markup.get(id);
  if (!svg) {
    svg = `<svg viewBox="${VIEW_BOX}" aria-hidden="true"><path d="${body}"/>${detail ? `<path ${DETAIL} d="${detail}"/>` : ""}${rotor ? `<path class="aircraft-model-rotor" style="transform-origin:${rotor.x}px ${rotor.y}px" d="${rotor.path}"/>` : ""}</svg>`;
    markup.set(id, svg);
  }
  return svg;
}

/** The silhouette of an aircraft with its marker markup. `model` is null when the drawing is not of its type or family. */
export function aircraftGlyph(aircraft: AircraftLook) {
  const silhouette = aircraftSilhouette(aircraft);
  const model = silhouette.match === "type" || silhouette.match === "family" ? silhouette : null;
  return { silhouette, model, glyph: glyphSvg(silhouette) };
}

/**
 * A self-contained SVG data URL of one silhouette, drawn as a map texture. The edge is stroked
 * under every part first, so overlapping parts show no seam and it stays readable on a light map.
 */
export function glyphImageUrl({ body, detail, rotor }: AircraftSilhouette, color: string, edge: string, pixels: number): string {
  const solid = `<path d="${body}${rotor?.path ?? ""}"`;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${VIEW_BOX}" width="${pixels}" height="${pixels}">`
    + `${solid} fill="none" stroke="${edge}" stroke-width="16" stroke-linejoin="round"/>${solid} fill="${color}"/>${detail ? `<path ${DETAIL} d="${detail}"/>` : ""}</svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}
