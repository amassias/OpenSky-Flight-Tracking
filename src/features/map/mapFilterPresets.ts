import { NO_FILTERS, type MapFilters } from "./mapFilters";

export interface FilterPreset {
  id: string;
  name: string;
  filters: MapFilters;
  /** Built-in presets cannot be deleted. */
  builtIn?: boolean;
}

export const MAX_SAVED_PRESETS = 8;

export const BUILT_IN_PRESETS: readonly FilterPreset[] = [
  { id: "builtin-a380", name: "A380", builtIn: true, filters: { ...NO_FILTERS, query: "A388" } },
  { id: "builtin-747", name: "Boeing 747", builtIn: true, filters: { ...NO_FILTERS, query: "B74" } },
  { id: "builtin-cruise", name: "Cruising", builtIn: true, filters: { ...NO_FILTERS, hideGround: true, minAltitudeFt: 30_000 } },
  { id: "builtin-low", name: "Below 10,000 ft", builtIn: true, filters: { ...NO_FILTERS, hideGround: true, maxAltitudeFt: 10_000 } },
  { id: "builtin-military", name: "Military", builtIn: true, filters: { ...NO_FILTERS, militaryOnly: true } },
];

export function sameFilters(a: MapFilters, b: MapFilters): boolean {
  return a.hideGround === b.hideGround && Boolean(a.militaryOnly) === Boolean(b.militaryOnly) && a.minAltitudeFt === b.minAltitudeFt && a.maxAltitudeFt === b.maxAltitudeFt
    && a.group?.kind === b.group?.kind && a.group?.key === b.group?.key
    && a.query.trim().toLowerCase() === b.query.trim().toLowerCase();
}

/** Adds a preset; the same name replaces the older one and the list keeps the newest few. */
export function savePreset(saved: readonly FilterPreset[], name: string, filters: MapFilters): FilterPreset[] {
  const clean = name.trim().slice(0, 24);
  if (!clean) return [...saved];
  const id = `saved-${clean.toLowerCase()}`;
  const next = saved.filter((preset) => preset.id !== id);
  next.push({ id, name: clean, filters });
  return next.slice(-MAX_SAVED_PRESETS);
}

export function removePreset(saved: readonly FilterPreset[], id: string): FilterPreset[] {
  return saved.filter((preset) => preset.id !== id);
}
