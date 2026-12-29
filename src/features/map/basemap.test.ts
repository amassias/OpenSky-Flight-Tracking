import type { Map as GlMap } from "maplibre-gl";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { drawBasemap, repaintBasemap, STREET_PATIENCE_MS, STREET_SOURCE, STREET_TILES } from "./basemap";

/** The parts of a MapLibre map the street map touches. */
function fakeMap() {
  const sources = new Set<string>();
  const layers = ["land", "aircraft"];
  const heard: Record<string, (event: object) => void> = {};
  const map = {
    addSource: (id: string) => sources.add(id), getSource: (id: string) => sources.has(id) || undefined, removeSource: (id: string) => sources.delete(id),
    addLayer: ({ id }: { id: string }, before?: string) => layers.splice(before ? layers.indexOf(before) : layers.length, 0, id),
    getLayer: (id: string) => layers.includes(id) || undefined, removeLayer: (id: string) => layers.splice(layers.indexOf(id), 1),
    getLayersOrder: () => layers, setPaintProperty: vi.fn(), setLayoutProperty: vi.fn(),
    on: (name: string, listen: (event: object) => void) => { heard[name] = listen; }, off: (name: string) => { delete heard[name]; },
  };
  return { map: map as unknown as GlMap, layers, sources, tell: (name: string, event: object) => heard[name]?.(event), spies: map };
}
const now = () => ({ theme: "dark" as const, language: "fr" });
beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

it("draws the street map between the land and the aircraft", () => {
  const { map, layers } = fakeMap();
  drawBasemap(map, now)();
  expect(layers[0]).toBe("land");
  expect(layers.at(-1)).toBe("aircraft");
  expect(layers).toContain("street-water");
});

it.each([
  ["the list of tiles cannot be read", (tell: ReturnType<typeof fakeMap>["tell"]) => tell("error", { error: { url: STREET_TILES } })],
  ["the first tiles all fail", (tell: ReturnType<typeof fakeMap>["tell"]) => { for (let i = 0; i < 4; i++) tell("error", { sourceId: STREET_SOURCE, error: {} }); }],
  ["every tile is missing", (tell: ReturnType<typeof fakeMap>["tell"]) => { tell("sourcedata", { sourceId: STREET_SOURCE, tile: { state: "loaded", buckets: {} } }); vi.advanceTimersByTime(STREET_PATIENCE_MS); }],
  ["nothing arrives", () => { vi.advanceTimersByTime(STREET_PATIENCE_MS); }],
])("shows the OpenStreetMap images when %s", (_, fail) => {
  const { map, layers, sources, tell } = fakeMap();
  drawBasemap(map, now);
  fail(tell);
  expect(layers).toEqual(["land", "basemap", "aircraft"]);
  expect([...sources]).toEqual(["osm"]);
});

it("keeps the street map once a tile has arrived", () => {
  const { map, layers, tell } = fakeMap();
  drawBasemap(map, now);
  tell("sourcedata", { sourceId: STREET_SOURCE, tile: { state: "loaded", buckets: { "street-water": {} } } });
  vi.advanceTimersByTime(STREET_PATIENCE_MS);
  expect(layers).not.toContain("basemap");
});

it("changes the place names with the language", () => {
  const { map, spies } = fakeMap();
  drawBasemap(map, now)();
  repaintBasemap(map, "light", "en");
  expect(spies.setLayoutProperty).toHaveBeenCalledWith("street-city-name", "text-field", expect.arrayContaining([["get", "name:en"]]));
});
