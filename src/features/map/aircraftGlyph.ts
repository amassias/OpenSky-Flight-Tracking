import { aircraftSilhouette } from "./aircraftSilhouette";
import { aircraftTypology } from "./aircraftTypology";
import { aircraftIconKind } from "../../shared/utils";

/**
 * How an aircraft is drawn: the silhouette of its exact model when the catalogue
 * has one, otherwise the shape of its class. Its size follows the wingspan band.
 */
export function aircraftGlyph(aircraft: Parameters<typeof aircraftIconKind>[0]) {
  const model = aircraftSilhouette(aircraft.aircraft_type);
  const typology = aircraftTypology(aircraft);
  const glyph = model
    ? `<svg viewBox="0 0 64 64" aria-hidden="true"><use href="${model.symbol}"/>${model.rotor ? `<use href="${model.rotor.symbol}" class="aircraft-model-rotor" style="transform-origin:${model.rotor.cx}px ${model.rotor.cy}px"/>` : ""}</svg>`
    : typology.symbolSvg;
  return { model, glyph, kind: model?.kind ?? aircraftIconKind(aircraft), shape: model?.id ?? typology.id, size: typology.sizePx };
}

/**
 * A self-contained SVG data URL for one glyph and colour, so a WebGL texture
 * never depends on external <use> resolution or a zoom-time download. The dark
 * edge keeps the shape readable on a light map.
 */
export function glyphImageUrl(glyph: string, color: string, edge: string): string {
  const source = glyph.includes("xmlns=") ? glyph : glyph.replace("<svg ", '<svg xmlns="http://www.w3.org/2000/svg" ');
  const svg = new DOMParser().parseFromString(source, "image/svg+xml").documentElement;
  for (const use of svg.querySelectorAll("use")) {
    const symbol = document.querySelector(use.getAttribute("href") ?? "");
    if (!symbol) continue;
    const group = document.createElementNS("http://www.w3.org/2000/svg", "g");
    group.innerHTML = symbol.innerHTML;
    use.replaceWith(group);
  }
  svg.setAttribute("xmlns", "http://www.w3.org/2000/svg");
  svg.setAttribute("width", "64");
  svg.setAttribute("height", "64");
  svg.setAttribute("color", color);
  svg.setAttribute("fill", "currentColor");
  // Outline the combined silhouette so overlapping paths cannot draw seams.
  const silhouette = document.createElementNS("http://www.w3.org/2000/svg", "g");
  silhouette.style.filter = `drop-shadow(0 0 1px ${edge})`;
  silhouette.append(...svg.childNodes);
  svg.append(silhouette);
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(new XMLSerializer().serializeToString(svg))}`;
}
