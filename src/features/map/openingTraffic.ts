import { api } from "../../shared/api";
import type { LiveFlightsResponse } from "../../shared/types";
import { requestedBounds, sharedMapView, viewportTileCount } from "../../shared/utils";

/** Where the map opens without a shared position. */
export const OPENING_VIEW = { latitude: 48.5, longitude: 2.2, zoom: 6 };
/** More Local feed cells than this and the view reads the Global snapshot (ADR 0008). */
export const LOCAL_CELLS = 2;
/** An answer nobody asked for within this time is dropped: the map asks for a newer one. */
const KEEP_MS = 30_000;

let opening: { answer: Promise<LiveFlightsResponse>; until: number } | null = null;

/** Whether a page opened at this address shows more than the Local feed covers. */
export function opensWide(search: string, width: number, height: number): boolean {
  const view = sharedMapView(new URLSearchParams(search)) ?? OPENING_VIEW;
  // Mercator: 256 px hold the whole world at view zoom 0.
  const degreesPerPixel = 360 / (256 * 2 ** view.zoom);
  const halfWidth = degreesPerPixel * width / 2;
  const halfHeight = halfWidth * height / Math.max(1, width) * Math.cos(view.latitude * Math.PI / 180);
  return viewportTileCount(requestedBounds({
    lamin: view.latitude - halfHeight, lamax: view.latitude + halfHeight,
    lomin: view.longitude - halfWidth, lomax: view.longitude + halfWidth,
  })) > LOCAL_CELLS;
}

/**
 * Asks for the Global snapshot as the page opens (ADR 0027). Waiting for the map first would put this
 * request behind its library, its tiles and its fonts, seconds later on a slow phone.
 */
export function openTraffic(search: string, width: number, height: number) {
  if (!opensWide(search, width, height)) return;
  const asked = { answer: api.globalSnapshot(), until: Date.now() + KEEP_MS };
  opening = asked;
  // A failure before the map is ready is forgotten, so that the map asks again.
  asked.answer.catch(() => { if (opening === asked) opening = null; });
}

/** The answer asked at opening, once; null when there is none or it is too old. */
export function takeOpeningTraffic(): Promise<LiveFlightsResponse> | null {
  const taken = opening;
  opening = null;
  return taken && Date.now() < taken.until ? taken.answer : null;
}
