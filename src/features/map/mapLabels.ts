import { emergencyInfo } from "../../shared/utils";

export type LabelLevel = 0 | 1 | 2 | 3;
export const labelLevelForZoom = (zoom: number): LabelLevel => zoom >= 12 ? 3 : zoom >= 10 ? 2 : zoom >= 8 ? 1 : 0;

/** Nearest-to-centre labels need at least this zoom (the level at which callsigns start to show). */
export const NEAREST_LABEL_MIN_ZOOM = 8;
/** How many aircraft nearest the map centre are labelled. */
export const NEAREST_LABEL_COUNT = 15;

export type FocusReason = "selected" | "followed" | "emergency" | "nearest";
export interface FocusLabel { id: string; reason: FocusReason }
interface FocusAircraft { icao24: string; latitude?: number | null; longitude?: number | null; squawk?: string | null; emergency?: string | null }

/**
 * Focus labels: the aircraft that carry an on-map label. The selected and followed aircraft and
 * emergencies are labelled at any zoom; the NEAREST_LABEL_COUNT aircraft nearest the centre join
 * them from NEAREST_LABEL_MIN_ZOOM. Result is ordered by importance.
 */
export function focusLabels<T extends FocusAircraft>({ aircraft, selectedId, followedId, center, zoom, inView }: {
  aircraft: readonly T[]; selectedId: string | null; followedId: string | null; center: { lat: number; lng: number }; zoom: number; inView: (item: T) => boolean;
}): FocusLabel[] {
  const picked: FocusLabel[] = [];
  const taken = new Set<string>();
  const add = (id: string, reason: FocusReason) => { if (!taken.has(id)) { taken.add(id); picked.push({ id, reason }); } };
  const present = aircraft.filter(item => item.latitude != null && item.longitude != null);
  if (selectedId && present.some(item => item.icao24 === selectedId)) add(selectedId, "selected");
  if (followedId && present.some(item => item.icao24 === followedId)) add(followedId, "followed");
  present.filter(item => emergencyInfo(item)).map(item => item.icao24).sort().forEach(id => add(id, "emergency"));
  if (zoom >= NEAREST_LABEL_MIN_ZOOM) {
    const scale = Math.cos(center.lat * Math.PI / 180);
    const distance = (item: T) => (item.latitude! - center.lat) ** 2 + ((item.longitude! - center.lng) * scale) ** 2;
    present.filter(item => !taken.has(item.icao24) && inView(item))
      .map(item => ({ id: item.icao24, d: distance(item) }))
      .sort((a, b) => a.d - b.d || a.id.localeCompare(b.id))
      .slice(0, NEAREST_LABEL_COUNT)
      .forEach(item => add(item.id, "nearest"));
  }
  return picked;
}

export type LabelSide = "right" | "left" | "below" | "above";
export interface LabelBox { x: number; y: number; width: number; height: number }
/** A label and where its aircraft is, in pixels; the box is tried on each side in turn. */
export interface LabelCandidate { id: string; x: number; y: number; width: number; height: number; priority?: number; /** Shown even where it covers something. */ always?: boolean }

/** From the aircraft's centre to its label. */
const GAP = 18;
const SIDES: readonly LabelSide[] = ["right", "left", "below", "above"];

export function labelBox({ x, y, width, height }: LabelCandidate, side: LabelSide): LabelBox {
  if (side === "right") return { x: x + GAP, y: y - height / 2, width, height };
  if (side === "left") return { x: x - GAP - width, y: y - height / 2, width, height };
  return { x: x - width / 2, y: side === "below" ? y + GAP - 2 : y - GAP + 2 - height, width, height };
}

/**
 * Screen-space placement with a spatial grid. A label takes the first side that covers no other label,
 * no obstacle (aircraft, airport pins) and stays inside `area`; with none free it is left out.
 * The selection and the emergencies always have one. The order is the selection, then the higher priority,
 * and at equal priority the labels already shown, each tried first on the side it was on: nothing jumps between two refreshes.
 */
export function placeLabels(candidates: readonly LabelCandidate[], selectedId: string | null, obstacles: readonly LabelBox[] = [], area?: LabelBox, before: ReadonlyMap<string, LabelSide> = new Map()): Map<string, LabelSide> {
  const cells = new Map<string, LabelBox[]>();
  const keysOf = (box: LabelBox) => {
    const keys: string[] = [];
    for (let x = Math.floor(box.x / 160); x <= Math.floor((box.x + box.width) / 160); x++) {
      for (let y = Math.floor(box.y / 48); y <= Math.floor((box.y + box.height) / 48); y++) keys.push(`${x}:${y}`);
    }
    return keys;
  };
  const add = (box: LabelBox) => { for (const key of keysOf(box)) { const bucket = cells.get(key); if (bucket) bucket.push(box); else cells.set(key, [box]); } };
  const free = (box: LabelBox) => (!area || (box.x >= area.x && box.y >= area.y && box.x + box.width <= area.x + area.width && box.y + box.height <= area.y + area.height))
    && !keysOf(box).some(key => cells.get(key)?.some(other => box.x < other.x + other.width && box.x + box.width > other.x && box.y < other.y + other.height && box.y + box.height > other.y));
  obstacles.forEach(add);
  const kept = new Map<string, LabelSide>();
  const sorted = [...candidates].sort((a, b) => a.id === selectedId ? -1 : b.id === selectedId ? 1 : (b.priority ?? 0) - (a.priority ?? 0) || Number(before.has(b.id)) - Number(before.has(a.id)) || a.id.localeCompare(b.id));
  for (const candidate of sorted) {
    const last = before.get(candidate.id);
    const side = (last ? [last, ...SIDES] : SIDES).find(item => free(labelBox(candidate, item)))
      ?? (candidate.always || candidate.id === selectedId ? last ?? "right" : undefined);
    if (!side) continue;
    kept.set(candidate.id, side);
    add(labelBox(candidate, side));
  }
  return kept;
}

/** `placeLabels` for one map: it remembers where each label was, so that labels stay put between refreshes. */
export function steadyLabels() {
  let before = new Map<string, LabelSide>();
  return (candidates: readonly LabelCandidate[], selectedId: string | null, obstacles: readonly LabelBox[], area: LabelBox) =>
    before = placeLabels(candidates, selectedId, obstacles, area, before);
}
