export type AirportPinSize = "major" | "medium" | "small";

/**
 * CSS pixels at the intrinsic size. tipOffsetPx is the vector from the centre
 * of the SVG box to the tip, with positive y down. For map placement, align
 * the bottom centre to the coordinate (or subtract this vector from the centre).
 */
export const AIRPORT_PIN_METRICS = {
  major: { sizePx: [26, 32.5] },
  medium: { sizePx: [20, 25] },
  small: { sizePx: [14, 17.5] },
} as const satisfies Record<AirportPinSize, {
  sizePx: readonly [width: number, height: number];
}>;

const PIN = "M 16 40 C 12 34 2 24 2 15 C 2 7.3 8.3 1 16 1 C 23.7 1 30 7.3 30 15 C 30 24 20 34 16 40 Z";
// A control tower: roof with its antenna, glazed cab, shaft and base.
const TOWER = "M 15.2 4 H 16.8 V 7 H 23.5 V 9 H 8.5 V 7 H 15.2 Z M 9.2 10.2 H 22.8 L 20.6 15.8 H 11.4 Z M 13.4 17 H 18.6 V 23.5 H 21.5 V 25.5 H 10.5 V 23.5 H 13.4 Z";
const INK = "var(--airport-pin-ink, #ffffff)";

export function airportGlyph({ size, active }: { size: AirportPinSize; active: boolean }): string {
  const { sizePx: [width, height] } = AIRPORT_PIN_METRICS[size];
  const fill = active ? "var(--airport-pin-active, #004a9e)" : "var(--airport-pin, #0066cc)";
  const pictogram = size === "small"
    ? `<circle cx="16" cy="15" r="5" fill="${INK}"/>`
    : `<path d="${TOWER}" fill="${INK}" fill-rule="evenodd"/>`;

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 40" width="${width}" height="${height}" aria-hidden="true"><path d="${PIN}" fill="${fill}"/>${pictogram}</svg>`;
}
