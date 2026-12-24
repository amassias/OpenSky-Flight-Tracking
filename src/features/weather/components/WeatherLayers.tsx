import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { MapMouseEvent, MapSourceDataEvent, SourceSpecification } from "maplibre-gl";
import { useMediaQuery } from "../../../shared/hooks/useMediaQuery";
import { isNight, skyKind } from "../../../shared/sky";
import { LAYERS, useOverlayToken } from "../../map/mapLayers";
import { useMapHandle } from "../../map/mapHandle";
import { useOverlayInfo } from "../../map/overlays";
import { latestRadarFrame, RADAR_INDEX_URL, RADAR_MAX_AGE_SECONDS, RADAR_MAX_ZOOM, useRadar, type RadarFrame } from "../../map/radar";
import { addFadingLayers, type FadingLayer, type FadingLayers } from "../fadingLayers";
import { useCurrentData } from "../useCurrentData";
import { weatherSection, type WeatherLayerId } from "../weatherCatalogue";
import {
  AMERICAS_LIGHTNING, ATLANTIC_LIGHTNING, AREA_LAYERS, areaFeatures, AUSTRALIA_BOUNDS, barbsInView, fetchAdvisories, fetchPrecipitation, fetchStations, fetchVolcanoes,
  fetchWind, fetchWmsTime, FORECAST_MAX_DRIFT_SECONDS, HEAVY_RAIN_STOPS, MERCATOR_LIMIT, NORTH_AMERICA_RADAR, paintGrid, RAIN_STOPS, readStations, selectAreas, STATION_MAX_AGE_SECONDS, WIND_STOPS, wmsTiles,
  type AdvisoryResponse, type AreaLayerId, type StationResponse, type VolcanoResponse, type WeatherAdvisory, type WeatherGrid, type WeatherStation, type WeatherVolcano, type WmsLayer,
} from "../weatherData";
import { barbIcon, skyIcon, volcanoIcon } from "../weatherIcons";
import { setWeatherStatus, useWeatherEnabled, useWeatherPreferences, type WeatherStatus, type WindLevel } from "../weatherState";

export interface WeatherLayersProps {
  /** Every area under the click, most specific first; empty when a click lands outside them. */
  onSelectAdvisories?: (advisories: WeatherAdvisory[]) => void;
  onSelectStation?: (station: WeatherStation) => void;
  onSelectVolcano?: (volcano: WeatherVolcano) => void;
  /** Return true to leave a click to the traffic, for example when an aircraft is under the pointer. */
  ignoreClick?: (event: MapMouseEvent) => boolean;
}

/** Not a power of two: MapLibre samples those with mipmaps, which a canvas source does not have, and draws them black. */
const GRID_IMAGE_SIZE = 1000;
const WORLD: [[number, number], [number, number], [number, number], [number, number]] = [[-180, MERCATOR_LIMIT], [180, MERCATOR_LIMIT], [180, -MERCATOR_LIMIT], [-180, -MERCATOR_LIMIT]];
/** How long the layers drawn elsewhere (radar, clouds) may stay without a time before that is reported. */
const REUSED_LAYER_TIMEOUT_MS = 20_000;

const refreshOf = (id: WeatherLayerId) => weatherSection(id).refreshMs;
const useReducedMotion = () => useMediaQuery("(prefers-reduced-motion: reduce)");

/** Reports the status of a layer while it is mounted. */
function useStatus(id: WeatherLayerId, status: WeatherStatus) {
  const key = JSON.stringify(status);
  useEffect(() => { setWeatherStatus(id, JSON.parse(key) as WeatherStatus); }, [id, key]);
  useEffect(() => () => setWeatherStatus(id, undefined), [id]);
}

const opacityOf = (id: WeatherLayerId) => weatherSection(id).opacity;

/** Draws a source for as long as it is given; a new one takes over once it has loaded. */
function useFadingLayers(make: (() => { source: SourceSpecification; layers: readonly FadingLayer[] }) | null, opacity: number) {
  const { map } = useMapHandle();
  const animate = !useReducedMotion();
  const drawn = useRef<FadingLayers | null>(null);
  const latest = useRef({ opacity, animate });
  latest.current = { opacity, animate };

  useEffect(() => {
    const previous = drawn.current;
    drawn.current = null;
    if (!make) { previous?.remove(); return; }
    const { source, layers } = make();
    const next = addFadingLayers(map, source, layers, latest.current.opacity, latest.current.animate);
    drawn.current = next;
    if (previous) next.whenLoaded(() => previous.remove());
    // If this source is replaced before it has loaded, the one it was to replace must still go.
    return () => { previous?.remove(); };
  }, [map, make]);
  useEffect(() => { drawn.current?.setOpacity(opacity); }, [opacity]);
  useEffect(() => () => { drawn.current?.remove(); drawn.current = null; }, [map]);
  return drawn;
}

/** Whether the tiles of a source arrive. The service may give a time and still fail on its images. */
function useTileErrors(id: string, key: unknown): boolean {
  const { map } = useMapHandle();
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    setFailed(false);
    let loaded = false;
    const matches = (sourceId: unknown) => typeof sourceId === "string" && sourceId.split("~")[0] === id;
    const onError = (event: unknown) => { if (!loaded && matches((event as { sourceId?: unknown }).sourceId)) setFailed(true); };
    const onData = (event: MapSourceDataEvent) => { if (event.tile?.state === "loaded" && matches(event.sourceId)) { loaded = true; setFailed(false); } };
    map.on("error", onError);
    map.on("sourcedata", onData);
    return () => { map.off("error", onError); map.off("sourcedata", onData); };
  }, [map, id, key]);
  return failed;
}

// Images from map services ---------------------------------------------------

interface DatedTiles { time: number; tiles: string }
interface TileOptions { maxzoom: number; tileSize: number; attribution: string; bounds?: [number, number, number, number] }

function useDatedTiles(layerId: string, dated: DatedTiles | null, options: TileOptions, opacity: number) {
  const tiles = dated?.tiles;
  const make = useMemo(() => tiles ? () => ({
    source: { type: "raster" as const, tiles: [tiles], ...options },
    layers: [{ id: layerId, type: "raster" as const, paint: { "raster-fade-duration": 0 } }],
  }) : null, [layerId, options, tiles]);
  useFadingLayers(make, opacity);
  return useTileErrors(layerId, tiles);
}

/** The newest image of a map service; `none` when the service answers but has nothing recent. */
function useWmsLayer(layerId: string, source: WmsLayer, refreshMs: number, opacity: number): { state: WeatherStatus["state"]; time?: number } {
  const load = useCallback(async (signal: AbortSignal) => ({ time: await fetchWmsTime(source, signal) }), [source]);
  const { data, state } = useCurrentData(load, refreshMs, (item, now) => item.time === null || now - item.time <= source.maxAgeSeconds);
  const time = data?.time ?? null;
  const dated = useMemo(() => time === null ? null : { time, tiles: wmsTiles(source, time) }, [source, time]);
  const options = useMemo<TileOptions>(() => ({ maxzoom: source.maxzoom, tileSize: 512, attribution: source.attribution }), [source]);
  const failed = useDatedTiles(layerId, dated, options, opacity);
  if (failed) return { state: "error" };
  if (time !== null) return { state: "ok", time };
  return { state: data ? "empty" : state === "error" ? "error" : "loading" };
}

function NorthAmericaRadar() {
  const { state, time } = useWmsLayer(LAYERS.weatherRadarNorthAmerica, NORTH_AMERICA_RADAR, refreshOf("radarNorthAmerica"), opacityOf("radarNorthAmerica"));
  useStatus("radarNorthAmerica", time ? { state, time, timeKind: "observed" } : { state });
  return null;
}

function Lightning() {
  const opacity = opacityOf("lightning");
  const refresh = refreshOf("lightning");
  const parts = [useWmsLayer(LAYERS.weatherLightningAmericas, AMERICAS_LIGHTNING, refresh, opacity), useWmsLayer(LAYERS.weatherLightningAtlantic, ATLANTIC_LIGHTNING, refresh, opacity)];
  const shown = parts.filter((part) => part.state === "ok");
  // Two networks, two times: the older one is given, so the layer never looks fresher than it is.
  useStatus("lightning", shown.length
    ? { state: "ok", time: Math.min(...shown.map((part) => part.time!)), timeKind: "observed", ...(parts.some((part) => part.state === "error" || part.state === "empty") ? { partial: true } : {}) }
    : { state: parts.find((part) => part.state === "loading")?.state ?? parts.find((part) => part.state === "error")?.state ?? "empty" });
  return null;
}

const RAINVIEWER_TILES: TileOptions = { maxzoom: RADAR_MAX_ZOOM, tileSize: 256, bounds: AUSTRALIA_BOUNDS, attribution: '<a href="https://www.rainviewer.com/">Weather data by RainViewer</a>' };
async function loadRadarFrame(signal: AbortSignal): Promise<{ frame: RadarFrame | null }> {
  const response = await fetch(RADAR_INDEX_URL, { signal });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return { frame: latestRadarFrame(await response.json(), Date.now() / 1000) };
}

function AustraliaRadar() {
  const worldRadar = useRadar().enabled;
  const { data, state } = useCurrentData(loadRadarFrame, refreshOf("radarAustralia"), ({ frame }, now) => !frame || now - frame.time <= RADAR_MAX_AGE_SECONDS);
  const frame = data?.frame ?? null;
  // The world radar already draws the same image.
  const failed = useDatedTiles(LAYERS.weatherRadarAustralia, worldRadar ? null : frame, RAINVIEWER_TILES, opacityOf("radarAustralia"));
  useStatus("radarAustralia", failed ? { state: "error" } : frame ? { state: "ok", time: frame.time, timeKind: "observed" } : { state: data ? "empty" : state === "error" ? "error" : "loading" });
  return null;
}

// Forecast grids -------------------------------------------------------------

const gridIsCurrent = (grid: WeatherGrid, now: number) => Math.abs(now - grid.validAt) <= FORECAST_MAX_DRIFT_SECONDS;
const gridStatus = (grid: WeatherGrid | null, state: WeatherStatus["state"]): WeatherStatus =>
  grid ? { state: "ok", time: grid.validAt, timeKind: "forecast", runAt: grid.runAt } : { state: state === "error" ? "error" : "loading" };
const GFS_ATTRIBUTION = '<a href="https://registry.opendata.aws/noaa-gfs-bdp-pds/">Forecast: NOAA GFS</a>';

function useGridImage(layerId: string, grid: WeatherGrid | null, kind: "wind" | "rate", stops: Parameters<typeof paintGrid>[2], opacity: number) {
  const make = useMemo(() => grid ? () => {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = GRID_IMAGE_SIZE;
    canvas.getContext("2d")?.putImageData(new ImageData(paintGrid(grid, kind, stops, GRID_IMAGE_SIZE), GRID_IMAGE_SIZE), 0, 0);
    return {
      // MapLibre accepts the element itself; the style type only knows its id.
      source: { type: "canvas", canvas, animate: false, coordinates: WORLD } as unknown as SourceSpecification,
      layers: [{ id: layerId, type: "raster" as const, paint: { "raster-fade-duration": 0 } }],
    };
  } : null, [layerId, grid, kind, stops]);
  useFadingLayers(make, opacity);
}

function Precipitation({ all, heavy }: { all: boolean; heavy: boolean }) {
  const { data, state } = useCurrentData(fetchPrecipitation, refreshOf("precipitation"), gridIsCurrent);
  const status = gridStatus(data, state);
  return (
    <>
      {all && <RainLayer id="precipitation" layerId={LAYERS.weatherPrecipitation} stops={RAIN_STOPS} grid={data} status={status} />}
      {heavy && <RainLayer id="heavyPrecipitation" layerId={LAYERS.weatherHeavyPrecipitation} stops={HEAVY_RAIN_STOPS} grid={data} status={status} />}
    </>
  );
}
function RainLayer({ id, layerId, stops, grid, status }: { id: WeatherLayerId; layerId: string; stops: Parameters<typeof paintGrid>[2]; grid: WeatherGrid | null; status: WeatherStatus }) {
  useGridImage(layerId, grid, "rate", stops, opacityOf(id));
  useStatus(id, status);
  return null;
}

function Wind({ level }: { level: WindLevel }) {
  const { windStyle } = useWeatherPreferences();
  const load = useCallback((signal: AbortSignal) => fetchWind(level, signal), [level]);
  const { data, state } = useCurrentData(load, refreshOf("wind"), gridIsCurrent);
  const opacity = opacityOf("wind");
  useGridImage(LAYERS.weatherWind, windStyle === "barbs" ? null : data, "wind", WIND_STOPS, opacity);
  useStatus("wind", gridStatus(data, state));
  return data && windStyle !== "gradient" ? <Barbs grid={data} opacity={Math.min(1, opacity + 0.3)} /> : null;
}

function Barbs({ grid, opacity }: { grid: WeatherGrid; opacity: number }) {
  const { map } = useMapHandle();
  const make = useMemo(() => () => ({
    source: { type: "geojson" as const, data: { type: "FeatureCollection" as const, features: [] }, attribution: GFS_ATTRIBUTION },
    layers: [{
      id: LAYERS.weatherBarbs, type: "symbol" as const,
      layout: { "icon-image": ["get", "icon"], "icon-rotate": ["get", "from"], "icon-rotation-alignment": "map", "icon-allow-overlap": true, "icon-ignore-placement": true, "icon-size": 0.8 },
    } satisfies FadingLayer],
  }), []);
  const drawn = useFadingLayers(make, opacity);
  useEffect(() => {
    const update = () => {
      const bounds = map.getBounds();
      drawn.current?.setData({
        type: "FeatureCollection",
        features: barbsInView(grid, { west: bounds.getWest(), east: bounds.getEast(), south: bounds.getSouth(), north: bounds.getNorth() }, map.getZoom()).map((barb) => ({
          type: "Feature", properties: { icon: barbIcon(map, barb.speed, barb.latitude < 0), from: barb.from }, geometry: { type: "Point", coordinates: [barb.longitude, barb.latitude] },
        })),
      });
    };
    update();
    map.on("moveend", update);
    return () => { map.off("moveend", update); };
  }, [map, grid, drawn]);
  return null;
}

// Areas and points -----------------------------------------------------------

/** Calls back with the drawn feature ids under a click, and shows that they can be clicked. */
function useFeatureClicks(drawn: { current: FadingLayers | null }, enabled: boolean, ignore: WeatherLayersProps["ignoreClick"], onIds: (ids: string[]) => void) {
  const { map } = useMapHandle();
  const latest = useRef({ ignore, onIds });
  latest.current = { ignore, onIds };
  useEffect(() => {
    if (!enabled) return;
    const handle = (event: MapMouseEvent) => {
      const layers = drawn.current?.layerIds.filter((id) => map.getLayer(id)) ?? [];
      if (!layers.length || latest.current.ignore?.(event)) return;
      const ids = map.queryRenderedFeatures(event.point, { layers }).map((feature) => String(feature.properties.id));
      latest.current.onIds([...new Set(ids)]);
    };
    map.on("click", handle);
    return () => { map.off("click", handle); };
  }, [map, drawn, enabled]);
}

/** A GeoJSON source whose content follows `data`, with clicks reported by feature id. */
function useFeatures(layers: readonly FadingLayer[], data: GeoJSON.FeatureCollection, attribution: string, opacity: number) {
  const make = useMemo(() => () => ({ source: { type: "geojson" as const, data: { type: "FeatureCollection" as const, features: [] }, attribution }, layers }), [attribution, layers]);
  const drawn = useFadingLayers(make, opacity);
  useEffect(() => { drawn.current?.setData(data); }, [data, drawn]);
  return drawn;
}

const AREA_SHAPES: readonly FadingLayer[] = [
  { id: LAYERS.weatherAreaFill, type: "fill", strength: 0.2, paint: { "fill-color": ["get", "color"] } },
  { id: LAYERS.weatherAreaLine, type: "line", paint: { "line-color": ["get", "color"], "line-width": 1.5 } },
];
const AWC_ATTRIBUTION = '<a href="https://aviationweather.gov/">NOAA Aviation Weather Center</a>';

function AreaLayer({ id, advisories }: { id: AreaLayerId; advisories: readonly WeatherAdvisory[] }) {
  const key = advisories.map((item) => item.id).join();
  // Rebuilt when the list changes, not when only the clock does.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const data = useMemo(() => areaFeatures(advisories), [key]);
  useFeatures(AREA_SHAPES, data, AWC_ATTRIBUTION, opacityOf(id));
  return null;
}

function AreaStatus({ id, status }: { id: WeatherLayerId; status: WeatherStatus }) {
  useStatus(id, status);
  return null;
}

/** Areas are never shown past their validity, so the list itself may be this old. */
const ADVISORY_LIST_MAX_AGE_SECONDS = 20 * 60;
const VOLCANO_REPORT_MAX_AGE_SECONDS = 14 * 86400;

/** Unix seconds, renewed every 30 seconds and with each new answer, so what expires leaves the map even when a refresh fails. */
function useHalfMinute(data: unknown): number {
  const [now, setNow] = useState(() => Date.now() / 1000);
  useEffect(() => {
    setNow(Date.now() / 1000);
    const timer = window.setInterval(() => setNow(Date.now() / 1000), 30_000);
    return () => window.clearInterval(timer);
  }, [data]);
  return now;
}

function Areas({ active, onSelect, onSelectVolcano, ignoreClick }: { active: readonly AreaLayerId[]; onSelect: WeatherLayersProps["onSelectAdvisories"]; onSelectVolcano: WeatherLayersProps["onSelectVolcano"]; ignoreClick: WeatherLayersProps["ignoreClick"] }) {
  const { map } = useMapHandle();
  const { data, state } = useCurrentData<AdvisoryResponse>(fetchAdvisories, refreshOf("sigmet"), (item, now) => now - item.checked_at <= ADVISORY_LIST_MAX_AGE_SECONDS);
  const now = useHalfMinute(data);
  const activeKey = active.join();
  const selection = useMemo(() => selectAreas(data?.advisories ?? [], activeKey.split(",") as AreaLayerId[], now), [data, activeKey, now]);
  const partial = Boolean(data?.unavailable.length);
  const statusOf = (id: AreaLayerId): WeatherStatus => {
    if (!data) return { state: state === "error" ? "error" : "loading" };
    const found = selection.count[id]! > 0;
    // With a source missing, finding nothing does not mean there is nothing.
    if (!found && partial) return { state: "error", partial };
    return { state: found ? "ok" : "empty", time: data.checked_at, timeKind: "checked", ...(partial ? { partial } : {}) };
  };

  const latest = useRef({ selection, onSelect, ignoreClick });
  latest.current = { selection, onSelect, ignoreClick };
  useEffect(() => {
    const handle = (event: MapMouseEvent) => {
      const { selection: { drawn }, onSelect: select, ignoreClick: ignore } = latest.current;
      if (!select || ignore?.(event)) return;
      const layers = map.getLayersOrder().filter((id) => id.startsWith(`${LAYERS.weatherAreaFill}~`));
      const points = map.getLayersOrder().filter((id) => [LAYERS.weatherVolcanoes, LAYERS.weatherStations].includes(id.split("~")[0] as never));
      if (points.length && map.queryRenderedFeatures(event.point, { layers: points }).length) return;
      const ids = layers.length ? new Set(map.queryRenderedFeatures(event.point, { layers }).map((feature) => String(feature.properties.id))) : new Set<string>();
      select(AREA_LAYERS.flatMap((layer) => drawn[layer] ?? []).filter((advisory) => ids.has(advisory.id)));
    };
    map.on("click", handle);
    return () => { map.off("click", handle); };
  }, [map]);

  return (
    <>
      {active.map((id) => <AreaLayer key={id} id={id} advisories={selection.drawn[id] ?? []} />)}
      {active.map((id) => id === "volcanic"
        ? <Volcanoes key={id} ash={statusOf(id)} onSelect={onSelectVolcano} ignoreClick={ignoreClick} />
        : <AreaStatus key={id} id={id} status={statusOf(id)} />)}
    </>
  );
}

const VOLCANO_SHAPES: readonly FadingLayer[] = [{ id: LAYERS.weatherVolcanoes, type: "symbol", layout: { "icon-image": "weather-volcano", "icon-allow-overlap": true } }];

/** Active volcanoes of the weekly report, next to the ash areas in force. */
function Volcanoes({ ash, onSelect, ignoreClick }: { ash: WeatherStatus; onSelect: WeatherLayersProps["onSelectVolcano"]; ignoreClick: WeatherLayersProps["ignoreClick"] }) {
  const { map } = useMapHandle();
  const { data, state } = useCurrentData<VolcanoResponse>(fetchVolcanoes, 6 * 3600_000, (item, now) => now - item.published_at <= VOLCANO_REPORT_MAX_AGE_SECONDS);
  useMemo(() => volcanoIcon(map), [map]);
  const features = useMemo<GeoJSON.FeatureCollection>(() => ({
    type: "FeatureCollection",
    features: (data?.volcanoes ?? []).map((volcano, index) => ({ type: "Feature", properties: { id: index }, geometry: { type: "Point", coordinates: [volcano.longitude, volcano.latitude] } })),
  }), [data]);
  const drawn = useFeatures(VOLCANO_SHAPES, features, '<a href="https://volcano.si.edu/">Global Volcanism Program, Smithsonian Institution</a>', opacityOf("volcanic"));
  useFeatureClicks(drawn, Boolean(onSelect), ignoreClick, ([id]) => { const volcano = data?.volcanoes[Number(id)]; if (volcano) onSelect?.(volcano); });

  // The two sources have different clocks: the ash list is the live one, so its time is given first.
  const ashKnown = ash.state === "ok" || ash.state === "empty";
  useStatus("volcanic", ashKnown
    ? { ...ash, state: ash.state === "ok" || data ? "ok" : state === "error" ? "error" : ash.state, ...(state === "error" ? { partial: true } : {}) }
    : data ? { state: "ok", time: data.published_at, timeKind: "published", ...(ash.state === "error" ? { partial: true } : {}) } : ash);
  return null;
}

// Under the tip of the airport pin, so the two read as one marker.
const STATION_SHAPES: readonly FadingLayer[] = [{
  id: LAYERS.weatherStations, type: "symbol",
  layout: { "icon-image": ["get", "icon"], "icon-anchor": "top", "icon-offset": [0, 2], "icon-size": ["interpolate", ["linear"], ["zoom"], 3, 0.6, 8, 0.9] },
}];

function Stations({ onSelect, ignoreClick }: { onSelect: WeatherLayersProps["onSelectStation"]; ignoreClick: WeatherLayersProps["ignoreClick"] }) {
  const { map } = useMapHandle();
  const { data, state } = useCurrentData<StationResponse>(fetchStations, refreshOf("airportWeather"), (item, now) => now - item.newest_at <= STATION_MAX_AGE_SECONDS);
  const now = useHalfMinute(data);
  const stations = useMemo(() => data ? readStations(data, now) : [], [data, now]);
  const features = useMemo<GeoJSON.FeatureCollection>(() => ({
    type: "FeatureCollection",
    features: stations.flatMap((station, index) => {
      const sky = skyKind(station.weather, station.cover, isNight(station.latitude, station.longitude, now * 1000));
      return sky ? [{ type: "Feature" as const, properties: { id: index, icon: skyIcon(map, sky) }, geometry: { type: "Point" as const, coordinates: [station.longitude, station.latitude] } }] : [];
    }),
  }), [map, now, stations]);
  const drawn = useFeatures(STATION_SHAPES, features, AWC_ATTRIBUTION, opacityOf("airportWeather"));
  useFeatureClicks(drawn, Boolean(onSelect), ignoreClick, ([id]) => { const station = stations[Number(id)]; if (station) onSelect?.(station); });
  useStatus("airportWeather", data ? { state: "ok", time: data.newest_at, timeKind: "observed" } : { state: state === "error" ? "error" : "loading" });
  return null;
}

// Layers drawn by the map itself ---------------------------------------------

/** Applies our opacity to layers another component draws and redraws. */
function useReusedOpacity(layerIds: readonly string[], opacity: number) {
  const { map } = useMapHandle();
  const key = layerIds.join();
  useEffect(() => {
    const apply = () => {
      for (const id of key.split(",")) if (map.getLayer(id) && map.getPaintProperty(id, "raster-opacity") !== opacity) map.setPaintProperty(id, "raster-opacity", opacity);
    };
    apply();
    map.on("styledata", apply);
    return () => { map.off("styledata", apply); };
  }, [map, key, opacity]);
}
function useWaitedTooLong(waiting: boolean): boolean {
  const [late, setLate] = useState(false);
  useEffect(() => {
    setLate(false);
    if (!waiting) return;
    const timer = window.setTimeout(() => setLate(true), REUSED_LAYER_TIMEOUT_MS);
    return () => window.clearTimeout(timer);
  }, [waiting]);
  return late;
}

function WorldRadar() {
  const { frameTime } = useRadar();
  const late = useWaitedTooLong(frameTime === null);
  useReusedOpacity([LAYERS.radar], opacityOf("radar"));
  useStatus("radar", frameTime !== null ? { state: "ok", time: frameTime, timeKind: "observed" } : { state: late ? "error" : "loading" });
  return null;
}
function Clouds() {
  const { meteosatTime } = useOverlayInfo();
  const late = useWaitedTooLong(meteosatTime === undefined);
  useReusedOpacity([LAYERS.cloudsWorld, LAYERS.clouds], opacityOf("clouds"));
  // Without a Meteosat image the world mosaic is still drawn, and it gives no time of its own.
  useStatus("clouds", meteosatTime ? { state: "ok", time: Date.parse(meteosatTime) / 1000, timeKind: "observed" } : meteosatTime === null || late ? { state: "ok", timeUnknown: true } : { state: "loading" });
  return null;
}

/** Every weather layer that is on. Mount once inside the map; a layer that is off loads nothing. */
export function WeatherLayers({ onSelectAdvisories, onSelectStation, onSelectVolcano, ignoreClick }: WeatherLayersProps) {
  const handle = useMapHandle();
  const enabled = useWeatherEnabled();
  const { windLevel } = useWeatherPreferences();
  const areas = AREA_LAYERS.filter(enabled);
  useOverlayToken(handle, "weather", (["airportWeather", "precipitation", "heavyPrecipitation", "radarNorthAmerica", "radarAustralia", "wind", "lightning"] as const).some(enabled) || areas.length > 0);
  return (
    <>
      {enabled("radar") && <WorldRadar />}
      {enabled("clouds") && <Clouds />}
      {enabled("wind") && <Wind level={windLevel} />}
      {(enabled("precipitation") || enabled("heavyPrecipitation")) && <Precipitation all={enabled("precipitation")} heavy={enabled("heavyPrecipitation")} />}
      {enabled("radarAustralia") && <AustraliaRadar />}
      {enabled("radarNorthAmerica") && <NorthAmericaRadar />}
      {enabled("lightning") && <Lightning />}
      {areas.length > 0 && <Areas active={areas} onSelect={onSelectAdvisories} onSelectVolcano={onSelectVolcano} ignoreClick={ignoreClick} />}
      {enabled("airportWeather") && <Stations onSelect={onSelectStation} ignoreClick={ignoreClick} />}
    </>
  );
}
