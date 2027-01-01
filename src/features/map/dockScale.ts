const REACH = 84;
const GROWTH = 0.26;

/** The size of a dock icon for a mouse `distance` pixels away: full under it, normal beyond its reach. */
export function dockScale(distance: number): number {
  const closeness = 1 - Math.min(Math.abs(distance), REACH) / REACH;
  return 1 + GROWTH * closeness * closeness;
}
