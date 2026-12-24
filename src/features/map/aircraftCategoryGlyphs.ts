/**
 * Original overhead silhouettes. Each drawing is the north half of a 64 px
 * square, with its nose to the right. Paths crossing the centreline overlap
 * their reflections by up to 2 units to keep the fuselage solid at small sizes.
 */
const northHalves = {
  "four-engine-heavy": [
    "M 3 33 L 10 29 L 19 27 L 48 26 Q 59 26 61 32 L 61 33 Z",
    "M 20 29 L 39 28 L 21 5 Q 19 3 15 3 L 14 5 L 20 15 L 23 25 Z",
    "M 7 31 L 15 29 L 8 19 L 3 18 L 5 25 Z",
    "M 25 14 L 31 14 Q 34 14 34 17 Q 34 20 31 20 L 25 19 Z",
    "M 18 7 L 24 7 Q 27 7 27 10 Q 27 13 24 13 L 18 12 Z",
  ],
  "twin-wide-body": [
    "M 3 33 Q 8 28 20 27 L 49 27 Q 59 27 61 32 L 61 33 Z",
    "M 20 29 L 39 28 L 20 5 L 13 3 L 15 9 L 21 18 L 24 26 Z",
    "M 7 31 L 16 28 L 8 19 L 3 17 L 4 22 Z",
    "M 26 12 L 34 12 Q 38 12 38 16 Q 38 20 34 20 L 25 19 Z",
  ],
  "narrow-body": [
    "M 3 33 Q 11 29 21 28 L 50 28 Q 59 28 61 32 L 61 33 Z",
    "M 22 29 L 40 29 L 22 9 L 17 7 L 17 11 L 24 24 Z",
    "M 8 31 L 17 29 L 9 21 L 4 20 L 5 25 Z",
    "M 28 16 L 36 16 Q 39 16 39 19 Q 39 22 36 22 L 27 21 Z",
  ],
  "regional-jet": [
    "M 4 33 Q 12 29 24 29 L 49 28 Q 57 28 60 32 L 60 33 Z",
    "M 24 30 L 39 29 L 25 10 L 20 9 L 20 13 L 27 25 Z",
    "M 7 32 L 17 30 L 11 20 L 5 19 L 5 24 Z",
    "M 13 29 L 14 24 L 21 24 Q 25 24 25 27 Q 25 30 21 30 Z",
  ],
  "regional-jet-underwing": [
    "M 4 33 Q 11 29 21 28 L 47 28 Q 56 28 60 32 L 60 33 Z",
    "M 23 30 L 39 29 L 26 11 L 23 7 L 19 6 L 19 12 L 24 19 L 26 27 Z",
    "M 8 31 L 17 30 L 10 23 L 5 23 Z",
    "M 28 17 L 34 17 Q 38 17 38 20 Q 38 23 34 23 L 27 22 Z",
  ],
  "regional-jet-four-engine": [
    "M 6 33 Q 11 29 22 27 L 46 27 Q 55 27 58 32 L 58 33 Z",
    "M 22 28 L 37 28 L 27 7 L 21 5 L 20 9 L 27 23 Z",
    "M 8 31 L 18 29 L 11 20 L 6 20 Z",
    "M 26 16 L 33 16 Q 36 16 36 19 Q 36 22 33 22 L 26 21 Z",
    "M 21 8 L 28 8 Q 31 8 31 11 Q 31 14 28 14 L 22 13 Z",
  ],
  "twin-turboprop": [
    "M 4 33 Q 10 29 22 28 L 49 28 Q 58 28 60 32 L 60 33 Z",
    "M 24 30 L 39 29 L 35 6 Q 33 4 30 5 L 26 6 L 29 21 Z",
    "M 6 31 L 19 29 L 13 20 L 5 19 L 5 24 Z",
    "M 26 18 L 39 17 Q 43 17 43 21 Q 43 25 39 25 L 24 24 Z",
    "M 41 13 Q 43 11 45 13 L 45 29 L 41 29 Z",
  ],
  "single-turboprop": [
    "M 4 33 L 13 29 L 23 28 L 43 27 Q 53 26 60 32 L 60 33 Z",
    "M 22 30 L 40 28 L 32 5 Q 30 3 27 5 L 23 6 L 26 18 Z",
    "M 6 31 L 20 29 L 13 20 L 5 19 L 5 23 Z",
    "M 52 33 L 52 23 Q 54 21 56 23 L 56 33 Z",
  ],
  "business-jet": [
    "M 4 33 Q 12 28 23 28 L 47 28 Q 55 28 60 32 L 60 33 Z",
    "M 24 30 L 38 29 L 22 8 L 15 6 L 17 11 L 25 24 Z",
    "M 7 31 L 16 30 L 12 20 L 5 18 Z",
    "M 12 29 L 11 25 Q 11 22 14 22 L 22 24 Q 26 25 25 29 Z",
  ],
  "light-piston-single": [
    "M 5 33 L 11 30 L 22 29 L 39 26 Q 53 25 59 32 L 59 33 Z",
    "M 22 30 L 36 28 L 36 7 Q 36 5 33 5 L 25 5 Q 22 5 22 8 Z",
    "M 6 31 L 19 30 L 16 21 Q 15 19 11 19 L 6 19 Z",
    "M 52 33 L 52 25 Q 54 23 56 25 L 56 33 Z",
  ],
  "light-piston-twin": [
    "M 4 33 L 12 30 L 27 28 L 45 27 Q 54 27 60 32 L 60 33 Z",
    "M 22 30 L 39 28 L 35 7 Q 34 5 30 5 L 23 5 L 24 16 Z",
    "M 6 32 L 19 30 L 16 21 L 8 21 L 5 24 Z",
    "M 23 19 L 40 16 Q 46 16 46 21 Q 46 25 42 25 L 23 24 Z",
  ],
  glider: [
    "M 5 33 L 13 30 L 31 29 Q 40 27 48 28 Q 56 28 59 32 L 59 33 Z",
    "M 28 31 L 38 30 L 33 3 L 29 2 L 28 4 L 30 16 Z",
    "M 7 32 L 16 31 L 12 22 L 5 21 Z",
  ],
  helicopter: [
    "M 4 33 L 4 23 Q 7 22 9 24 L 10 30 L 26 29 Q 30 23 40 23 Q 53 23 60 32 L 60 33 Z",
  ],
  "balloon-airship": [
    "M 4 33 Q 8 25 19 21 Q 37 15 50 22 Q 58 26 60 32 L 60 33 Z",
    "M 9 31 L 5 22 Q 5 19 9 19 L 14 19 L 24 27 Z",
  ],
  "military-fighter": [
    "M 4 33 L 8 28 L 24 27 L 40 26 L 52 29 L 60 32 L 60 33 Z",
    "M 13 30 L 43 29 L 21 10 L 14 9 L 19 20 L 20 25 Z",
    "M 5 31 L 17 29 L 10 18 L 4 17 Z",
  ],
  "military-transport": [
    "M 3 33 L 9 29 L 20 26 L 46 25 Q 58 25 61 32 L 61 33 Z",
    "M 21 29 L 40 27 L 32 4 L 25 3 L 26 14 L 27 22 Z",
    "M 6 31 L 19 29 L 13 17 L 5 16 L 4 21 Z",
    "M 24 11 L 36 10 Q 40 10 40 14 Q 40 17 36 17 L 24 16 Z",
    "M 30 19 L 42 18 Q 46 18 46 22 Q 46 25 42 25 L 30 24 Z",
  ],
  drone: [
    "M 7 33 L 12 30 L 31 29 L 43 27 Q 53 26 57 32 L 57 33 Z",
    "M 24 31 L 35 29 L 28 4 L 23 4 L 26 18 Z",
    "M 9 32 L 20 30 L 12 21 L 7 20 Z",
    "M 21 27 L 24 26 L 23 16 L 20 16 Z",
  ],
  "ground-vehicle": [
    "M 9 33 L 9 22 Q 9 19 13 19 L 34 19 L 40 24 L 51 24 Q 55 24 55 28 L 55 33 Z",
    "M 13 21 L 13 17 L 22 17 L 22 21 Z",
    "M 42 26 L 42 21 L 51 21 L 51 26 Z",
  ],
  ultralight: [
    "M 7 33 L 13 30 L 27 30 L 42 28 Q 53 28 57 32 L 57 33 Z",
    "M 17 30 L 44 31 Q 39 19 19 6 L 14 5 L 14 8 L 23 21 Z",
    "M 9 32 L 16 31 L 10 23 L 7 23 Z",
  ],
  unknown: [
    "M 5 33 Q 12 29 23 28 L 47 27 Q 56 27 59 32 L 59 33 Z",
    "M 23 30 L 38 28 L 26 9 Q 24 7 20 7 L 19 9 L 25 24 Z",
    "M 8 31 L 18 29 L 12 21 L 6 20 Z",
  ],
} as const;

/** Main rotor, over the cabin. It turns in flight, so it is not part of the mirrored body. */
const ROTOR = '<path class="aircraft-model-rotor" style="transform-origin:36px 32px" d="M 34 32 L 17 15 L 20 12 L 37 29 Z M 38 32 L 55 49 L 52 52 L 35 35 Z M 36 34 L 19 51 L 16 48 L 33 31 Z M 36 30 L 53 13 L 56 16 L 39 33 Z"/>';

export type AircraftTypologyId = keyof typeof northHalves;

function reflectNorthHalf(paths: readonly string[], overlay = ""): string {
  const half = paths.map(path => `<path d="${path}"/>`).join("");
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" fill="currentColor" aria-hidden="true"><g>${half}</g><g transform="translate(0 64) scale(1 -1)">${half}</g>${overlay}</svg>`;
}

export const aircraftCategoryGlyphs = new Map(
  (Object.keys(northHalves) as AircraftTypologyId[]).map(id => [id, reflectNorthHalf(northHalves[id], id === "helicopter" ? ROTOR : "")]),
);
