import type { LiveAircraft, MapTheme } from "../../shared/types";
import { emergencyInfo } from "../../shared/utils";
import { positionAge } from "../flights/flightTelemetry";
import { aircraftGlyph } from "./aircraftGlyph";
import { mapColors } from "./mapColors";
import { aircraftGlide, type AircraftGlide } from "./aircraftGlide";

/**
 * Above this many aircraft in view the map stops giving each one a detailed DOM marker
 * (label, focus, keyboard) and draws them all in the WebGL layer (ADR 0009).
 */
export const DENSE_AIRCRAFT_THRESHOLD = 300;

/** A fix older than this, or of unknown age, is drawn faded: same glyph, lower opacity. */
const OLD_FIX_SECONDS = 60;

export interface AircraftFrameOptions {
  theme: MapTheme;
  /** Aircraft under the pointer or previewed from a list: drawn in the accent colour. */
  previewId: string | null;
  /** Aircraft drawn elsewhere (the selected one keeps its detailed marker). */
  excludeId: string | null;
  /** More aircraft drawn elsewhere (the Focus labels keep detailed markers). */
  excludeIds?: ReadonlySet<string>;
}

/** One aircraft as the WebGL layer draws it at one instant. */
export interface DrawnAircraft {
  id: string;
  aircraft: LiveAircraft;
  lat: number;
  lng: number;
  /** Degrees clockwise for a nose-east glyph. */
  rotation: number;
  color: string;
  opacity: number;
  /** Rendered size in CSS pixels. */
  size: number;
  /** Silhouette identity: model or kind. */
  shape: string;
  glyph: string;
}

/** Whether the source already holds the same geometry and paint properties. */
export function sameAircraftFrame(previous: readonly DrawnAircraft[], next: readonly DrawnAircraft[]): boolean {
  if (previous.length !== next.length) return false;
  return next.every((item, index) => {
    const before = previous[index];
    return before.id === item.id && before.lat === item.lat && before.lng === item.lng
      && before.rotation === item.rotation && before.color === item.color
      && before.opacity === item.opacity && before.size === item.size && before.shape === item.shape;
  });
}

/** Turns the latest live aircraft into drawable frames. Movement between fixes belongs to AircraftGlide. */
export class AircraftFrames {
  private aircraft: readonly LiveAircraft[] = [];
  private emergencyIds = new Set<string>();
  private glyphs = new Map<string, Pick<DrawnAircraft, "shape" | "glyph" | "size">>();

  constructor(private readonly glide: AircraftGlide = aircraftGlide) {}

  setAircraft(aircraft: readonly LiveAircraft[]) {
    if (this.aircraft === aircraft) return;
    this.aircraft = aircraft;
    // The silhouette only changes when a feed brings new identity, so it is resolved here, not per frame.
    this.glyphs = new Map();
    this.emergencyIds = new Set();
    for (const item of aircraft) {
      this.glyphs.set(item.icao24, aircraftGlyph(item));
      if (emergencyInfo(item)) this.emergencyIds.add(item.icao24);
    }
  }

  frame(now: number, { theme, previewId, excludeId, excludeIds }: AircraftFrameOptions): DrawnAircraft[] {
    const colors = mapColors(theme);
    const drawn: DrawnAircraft[] = [];
    for (const item of this.aircraft) {
      if (item.icao24 === excludeId || excludeIds?.has(item.icao24)) continue;
      const shown = this.glide.sample(item, now);
      if (!shown) continue;
      const age = positionAge(item, now);
      const { shape, glyph, size } = this.glyphs.get(item.icao24)!;
      drawn.push({
        id: item.icao24, aircraft: item, lat: shown.position[0], lng: shown.position[1], rotation: shown.heading - 90,
        color: item.icao24 === previewId ? colors.accent : this.emergencyIds.has(item.icao24) ? colors.danger : item.on_ground ? colors.ground : colors.aircraft,
        opacity: age == null || age > OLD_FIX_SECONDS ? 0.55 : 1, size, shape, glyph,
      });
    }
    return drawn;
  }
}

/** Aircraft shrink as the view widens: from full size at `toGlZoom` to `smallest` at `fromGlZoom`. */
export const AIRCRAFT_ZOOM_SCALE = { fromGlZoom: 3, toGlZoom: 8, smallest: 0.62 } as const;
export function aircraftZoomScale(glZoom: number): number {
  const { fromGlZoom, toGlZoom, smallest } = AIRCRAFT_ZOOM_SCALE;
  const share = Math.min(1, Math.max(0, (glZoom - fromGlZoom) / (toGlZoom - fromGlZoom)));
  return smallest + (1 - smallest) * share;
}

/** Fastest ground speed an airliner reaches, in metres per second. */
const FASTEST_AIRCRAFT_MS = 300;
/** An update is worth drawing once the fastest aircraft would have moved this many pixels. */
const VISIBLE_STEP_PIXELS = 0.25;
/** Up to this many aircraft, replacing the source is cheap enough for 30 updates a second. */
const LIGHT_TRAFFIC = 1500;

/**
 * How long the WebGL source may wait between two updates. Replacing 10,000
 * features is the main cost of the layer, and at a world view an aircraft moves
 * well under a pixel a second, so waiting changes nothing the visitor can see.
 */
export function updateIntervalMs(viewZoom: number, latitude: number, aircraftCount = Infinity): number {
  const metresPerPixel = 156_543 * Math.cos((latitude * Math.PI) / 180) / 2 ** viewZoom;
  const wait = (VISIBLE_STEP_PIXELS * metresPerPixel / FASTEST_AIRCRAFT_MS) * 1000;
  return Math.min(2000, Math.max(aircraftCount <= LIGHT_TRAFFIC ? 33 : 100, Math.round(wait)));
}

export function webglAvailable(): boolean {
  try {
    const canvas = document.createElement("canvas");
    return Boolean(canvas.getContext("webgl2") || canvas.getContext("webgl"));
  } catch {
    return false;
  }
}
