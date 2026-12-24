import { act, render, waitFor } from "@testing-library/react";
import type { LayerSpecification } from "maplibre-gl";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { MapContext, type MapHandle } from "../../map/mapHandle";
import { resetWeatherState, setWeatherEnabled, useWeatherStatuses, type WeatherStatus } from "../weatherState";
import type { WeatherLayerId } from "../weatherCatalogue";
import { WeatherLayers, type WeatherLayersProps } from "./WeatherLayers";

const now = () => Math.floor(Date.now() / 1000);
const square = [[0, 0], [2, 0], [2, 2], [0, 2], [0, 0]];
const area = (id: string, hazard: string) => ({ id, kind: "sigmet", hazard, region: null, qualifier: null, base_ft: 0, top_ft: 10_000, base_label: null, valid_from: now() - 60, valid_to: now() + 3600, raw: `RAW ${id}`, polygons: [square] });

/** The parts of a MapLibre map the layers use, without WebGL. */
function fakeMap() {
  const layers: LayerSpecification[] = [];
  const sources = new Map<string, { data?: GeoJSON.FeatureCollection; setData: (data: GeoJSON.FeatureCollection) => void }>();
  const listeners = new Map<string, Set<(event: unknown) => void>>();
  const container = document.createElement("div");
  const on = (type: string, listener: (event: unknown) => void) => { listeners.set(type, (listeners.get(type) ?? new Set()).add(listener)); };
  const map = {
    layers, sources, container,
    getContainer: () => container,
    addSource(id: string, source: object) { const entry = { ...source, setData(data: GeoJSON.FeatureCollection) { entry.data = data; } } as { data?: GeoJSON.FeatureCollection; setData: (data: GeoJSON.FeatureCollection) => void }; sources.set(id, entry); },
    getSource: (id: string) => sources.get(id),
    removeSource: (id: string) => sources.delete(id),
    addLayer(layer: LayerSpecification, before?: string) { const index = layers.findIndex((item) => item.id === before); layers.splice(index < 0 ? layers.length : index, 0, layer); },
    getLayer: (id: string) => layers.find((layer) => layer.id === id),
    removeLayer(id: string) { layers.splice(layers.findIndex((layer) => layer.id === id), 1); },
    getLayersOrder: () => layers.map((layer) => layer.id),
    getPaintProperty: (id: string, name: string) => (map.getLayer(id)?.paint as Record<string, unknown>)[name],
    setPaintProperty(id: string, name: string, value: unknown) { (map.getLayer(id)!.paint as Record<string, unknown>)[name] = value; },
    isSourceLoaded: () => true, hasImage: () => true, addImage: vi.fn(),
    queryRenderedFeatures: (_point: unknown, { layers: ids }: { layers: string[] }) => ids.flatMap((id) => sources.get((map.getLayer(id) as { source: string }).source)?.data?.features ?? []),
    on, once: on,
    off(type: string, listener: (event: unknown) => void) { listeners.get(type)?.delete(listener); },
    fire(type: string, event: unknown = {}) { act(() => [...(listeners.get(type) ?? [])].forEach((listener) => listener(event))); },
    listenerCount: () => [...listeners.entries()].filter(([type]) => type !== "render").reduce((sum, [, set]) => sum + set.size, 0),
  };
  return map;
}

let statuses: Partial<Record<WeatherLayerId, WeatherStatus>>;
function Probe() { statuses = useWeatherStatuses(); return null; }
function mount(props: WeatherLayersProps = {}) {
  const map = fakeMap();
  const view = render(<MapContext.Provider value={{ map, gl: {} } as unknown as MapHandle}><WeatherLayers {...props} /><Probe /></MapContext.Provider>);
  return { map, ...view };
}
const answer = (body: unknown, ok = true) => ({ ok, status: ok ? 200 : 503, json: async () => body, text: async () => String(body) });
const serve = (answers: Record<string, unknown>) => {
  const request = vi.fn(async (url: string) => {
    const match = Object.entries(answers).find(([part]) => String(url).includes(part));
    if (!match) throw new Error(`unexpected request ${url}`);
    return match[1] === null ? answer({}, false) : answer(match[1]);
  });
  vi.stubGlobal("fetch", request);
  return request;
};
const advisories = (list: unknown[], unavailable: string[] = []) => ({ advisories: list, checked_at: now(), unavailable });

beforeEach(() => { resetWeatherState(); });

describe("WeatherLayers", () => {
  it("requests and draws nothing while every layer is off", () => {
    const request = serve({});
    const { map } = mount();
    expect(request).not.toHaveBeenCalled();
    expect(map.layers).toHaveLength(0);
  });

  it("draws areas, fades them in and removes everything when switched off", async () => {
    serve({ "weather-advisories": advisories([area("a", "thunderstorm")]) });
    const { map } = mount();
    act(() => setWeatherEnabled("sigmet", true));
    await waitFor(() => expect(statuses.sigmet?.state).toBe("ok"));
    expect(statuses.sigmet?.timeKind).toBe("checked");
    const line = () => map.layers.find((layer) => layer.type === "line")!.paint as Record<string, unknown>;
    expect(line()["line-opacity"]).toBe(0);
    expect(line()["line-opacity-transition"]).toEqual({ duration: 300, delay: 0 });
    map.fire("render");
    expect(line()["line-opacity"]).toBe(0.9);

    act(() => setWeatherEnabled("sigmet", false));
    expect(line()["line-opacity"]).toBe(0);
    await waitFor(() => expect(map.layers).toHaveLength(0));
    expect(map.sources.size).toBe(0);
    expect(map.listenerCount()).toBe(0);
    expect(statuses.sigmet).toBeUndefined();
  });

  it("does not animate when reduced motion is asked for", async () => {
    vi.stubGlobal("matchMedia", () => ({ matches: true, addEventListener() {}, removeEventListener() {} }));
    serve({ "weather-advisories": advisories([area("a", "icing")]) });
    const { map } = mount();
    act(() => setWeatherEnabled("icing", true));
    await waitFor(() => expect(statuses.icing?.state).toBe("ok"));
    expect((map.layers.find((layer) => layer.type === "line")!.paint as Record<string, unknown>)["line-opacity"]).toBe(0.9);
    act(() => setWeatherEnabled("icing", false));
    expect(map.layers).toHaveLength(0);
    vi.stubGlobal("matchMedia", undefined);
  });

  it("gives the raw text and validity of the areas clicked, unless the traffic wants the click", async () => {
    serve({ "weather-advisories": advisories([area("a", "thunderstorm"), area("b", "icing")]) });
    const onSelectAdvisories = vi.fn();
    const ignoreClick = vi.fn(() => false);
    const { map } = mount({ onSelectAdvisories, ignoreClick });
    act(() => { setWeatherEnabled("sigmet", true); setWeatherEnabled("icing", true); });
    await waitFor(() => expect(statuses.sigmet?.state).toBe("ok"));
    map.fire("click", { point: { x: 1, y: 1 } });
    const [selected] = onSelectAdvisories.mock.calls[0];
    expect(selected.map((item: { id: string }) => item.id)).toEqual(["b", "a"]);
    expect(selected[0]).toMatchObject({ raw: "RAW b", valid_to: expect.any(Number) });
    ignoreClick.mockReturnValue(true);
    map.fire("click", { point: { x: 1, y: 1 } });
    expect(onSelectAdvisories).toHaveBeenCalledTimes(1);
  });

  it("tells nothing in force apart from a source that did not answer", async () => {
    serve({ "weather-advisories": advisories([area("a", "thunderstorm")], ["airmet"]) });
    mount();
    act(() => { setWeatherEnabled("sigmet", true); setWeatherEnabled("icing", true); });
    await waitFor(() => expect(statuses.sigmet).toMatchObject({ state: "ok", partial: true }));
    expect(statuses.icing).toEqual({ state: "error", partial: true });
  });

  it("reports an empty sky as empty and a failed request as an error", async () => {
    serve({ "weather-advisories": advisories([]), "weather-stations": null });
    mount();
    act(() => { setWeatherEnabled("turbulence", true); setWeatherEnabled("airportWeather", true); });
    await waitFor(() => expect(statuses.turbulence?.state).toBe("empty"));
    await waitFor(() => expect(statuses.airportWeather).toEqual({ state: "error" }));
  });

  it("shows a dated radar image and refuses an old one", async () => {
    const dated = (seconds: number) => `<Dimension name="time" default="x">${new Date(seconds * 1000).toISOString()}</Dimension>`;
    const time = now() - 300;
    serve({ "geo.weather.gc.ca": dated(time) });
    const { map, unmount } = mount();
    act(() => setWeatherEnabled("radarNorthAmerica", true));
    await waitFor(() => expect(statuses.radarNorthAmerica).toEqual({ state: "ok", time, timeKind: "observed" }));
    expect(map.layers).toHaveLength(1);
    map.fire("error", { sourceId: (map.layers[0] as { source: string }).source });
    expect(statuses.radarNorthAmerica).toEqual({ state: "error" });
    unmount();

    serve({ "geo.weather.gc.ca": dated(now() - 7200) });
    const old = mount();
    await waitFor(() => expect(statuses.radarNorthAmerica).toEqual({ state: "empty" }));
    expect(old.map.layers).toHaveLength(0);
  });
});
