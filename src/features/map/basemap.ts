import type { ExpressionSpecification, LayerSpecification, Map as GlMap, RasterLayerSpecification } from "maplibre-gl";
import type { MapTheme } from "../../shared/types";

/** The street map: vector tiles drawn by SkyTrace, with the OpenStreetMap images behind them (docs/adr/0022-vector-street-map.md). */
export const STREET_SOURCE = "street";
export const STREET_TILES = "https://tiles.openfreemap.org/planet";
export const STREET_GLYPHS = "https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf";
const STREET_ATTRIBUTION = '<a href="https://openfreemap.org">OpenFreeMap</a> &copy; <a href="https://www.openmaptiles.org/">OpenMapTiles</a>';
/** No tile after this long: the images take over. */
export const STREET_PATIENCE_MS = 8_000;
const RASTER = "basemap";
const REGULAR = ["Noto Sans Regular"];
const STRONG = ["Noto Sans Bold"];

/**
 * The OpenStreetMap raster tiles, restyled to the quiet grey of the chrome. MapLibre
 * has no CSS filter for one layer, so the dark map is the same tiles inverted:
 * brightness runs from the light end to the dark end, and the grey saturation drops out.
 */
export function basemapPaint(theme: MapTheme): NonNullable<RasterLayerSpecification["paint"]> {
  return theme === "dark"
    ? { "raster-saturation": -1, "raster-contrast": 0.08, "raster-brightness-min": 0.72, "raster-brightness-max": 0, "raster-fade-duration": 0 }
    : { "raster-saturation": -1, "raster-contrast": -0.08, "raster-brightness-min": 0, "raster-brightness-max": 1, "raster-fade-duration": 0 };
}

const INK = {
  dark: { land: "#17181b", wood: "#1b1e1f", town: "#1d1f22", water: "#0b1016", border: "#4d5159", region: "#303339", minor: "#24262a", major: "#2d3035", motorway: "#3b3f46", rail: "#292c30", name: "#b9bdc6", town_name: "#8b9099", sea: "#56677c", halo: "#17181b" },
  light: { land: "#f3f3f1", wood: "#e8ece5", town: "#ebebe8", water: "#d3dde5", border: "#a3a6ad", region: "#d2d3d6", minor: "#ffffff", major: "#ffffff", motorway: "#d9d9d7", rail: "#dedfe0", name: "#3d4047", town_name: "#6b6f77", sea: "#7a90a3", halo: "#f3f3f1" },
} satisfies Record<MapTheme, Record<string, string>>;

const grow = (...stops: number[]): ExpressionSpecification => ["interpolate", ["exponential", 1.4], ["zoom"], ...stops] as unknown as ExpressionSpecification;
/** Place names in the language of the page, then in Latin letters, then as written there. */
const nameIn = (language: string): ExpressionSpecification => ["coalesce", ["get", `name:${language}`], ["get", "name:latin"], ["get", "name"]];

/** Every layer of the street map, bottom to top. Ids start with `street-`. */
export function streetLayers(theme: MapTheme, language: string): LayerSpecification[] {
  const c = INK[theme];
  const source = STREET_SOURCE;
  const road = (id: string, classes: string[], minzoom: number, color: string, width: ExpressionSpecification): LayerSpecification => ({
    id: `street-${id}`, type: "line", source, "source-layer": "transportation", minzoom,
    filter: ["match", ["get", "class"], classes, true, false],
    layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": color, "line-width": width },
  });
  const label = (id: string, classes: string[], minzoom: number, maxzoom: number, size: ExpressionSpecification, color: string, font = REGULAR): LayerSpecification => ({
    id: `street-${id}`, type: "symbol", source, "source-layer": "place", minzoom, maxzoom,
    filter: ["match", ["get", "class"], classes, true, false],
    layout: { "text-field": nameIn(language), "text-font": font, "text-size": size, "text-max-width": 8, "text-padding": 6, "symbol-sort-key": ["coalesce", ["get", "rank"], 99] },
    paint: { "text-color": color, "text-halo-color": c.halo, "text-halo-width": 1.2 },
  });
  return [
    { id: "street-wood", type: "fill", source, "source-layer": "landcover", minzoom: 6, filter: ["match", ["get", "class"], ["wood", "grass"], true, false], paint: { "fill-color": c.wood, "fill-antialias": false } },
    { id: "street-town", type: "fill", source, "source-layer": "landuse", minzoom: 7, filter: ["match", ["get", "class"], ["residential", "suburb", "commercial", "industrial"], true, false], paint: { "fill-color": c.town, "fill-antialias": false } },
    { id: "street-water", type: "fill", source, "source-layer": "water", filter: ["!=", ["get", "brunnel"], "tunnel"], paint: { "fill-color": c.water } },
    { id: "street-river", type: "line", source, "source-layer": "waterway", minzoom: 8, filter: ["match", ["get", "class"], ["river", "canal"], true, false], paint: { "line-color": c.water, "line-width": grow(8, 0.8, 14, 3) } },
    { id: "street-building", type: "fill", source, "source-layer": "building", minzoom: 14, paint: { "fill-color": c.major, "fill-opacity": 0.6 } },
    road("rail", ["rail"], 11, c.rail, grow(11, 0.6, 16, 1.6)),
    road("minor", ["minor", "service", "tertiary"], 12, c.minor, grow(12, 0.6, 16, 6)),
    road("major", ["trunk", "primary", "secondary"], 7, c.major, grow(7, 0.5, 12, 2, 16, 9)),
    road("motorway", ["motorway"], 5, c.motorway, grow(5, 0.5, 9, 1.4, 12, 3, 16, 12)),
    { id: "street-runway", type: "line", source, "source-layer": "aeroway", minzoom: 10, filter: ["all", ["==", ["get", "class"], "runway"], ["==", ["geometry-type"], "LineString"]], paint: { "line-color": c.border, "line-width": grow(10, 1, 13, 4, 16, 24) } },
    { id: "street-region", type: "line", source, "source-layer": "boundary", minzoom: 5, filter: ["all", ["==", ["get", "admin_level"], 4], ["!=", ["get", "maritime"], 1]], paint: { "line-color": c.region, "line-width": 0.8, "line-dasharray": [3, 2] } },
    { id: "street-border", type: "line", source, "source-layer": "boundary", filter: ["all", ["==", ["get", "admin_level"], 2], ["!=", ["get", "maritime"], 1]], paint: { "line-color": c.border, "line-width": grow(2, 0.6, 8, 1.4) } },
    { id: "street-sea-name", type: "symbol", source, "source-layer": "water_name", minzoom: 2, filter: ["match", ["get", "class"], ["ocean", "sea", "bay"], true, false], layout: { "text-field": nameIn(language), "text-font": ["Noto Sans Italic"], "text-size": 12, "text-max-width": 7, "symbol-placement": "point" }, paint: { "text-color": c.sea, "text-halo-color": c.water, "text-halo-width": 1 } },
    label("village-name", ["village", "suburb"], 11, 24, grow(11, 11, 15, 14), c.town_name),
    label("town-name", ["town"], 7.5, 24, grow(7, 11, 13, 16), c.town_name),
    label("city-name", ["city"], 4, 24, grow(4, 11, 8, 15, 12, 20), c.name),
    label("country-name", ["country"], 1, 7, grow(1, 10, 5, 15), c.name, STRONG),
  ];
}

export interface MapSourceError { sourceId?: string; error?: { url?: string } }
/** A failed list of tiles carries no source id, only its address; a failed font or tile has another one. */
export const tileListFailed = ({ sourceId, error }: MapSourceError, source: string) => (!sourceId || sourceId === source) && error?.url === STREET_TILES;

const layerAt = (map: GlMap) => map.getLayersOrder().find((id) => !id.startsWith("street-") && id !== "land");

function showImages(map: GlMap, theme: MapTheme) {
  if (map.getLayer(RASTER)) return;
  map.addSource("osm", { type: "raster", tiles: ["https://tile.openstreetmap.org/{z}/{x}/{y}.png"], tileSize: 256, maxzoom: 19 });
  map.addLayer({ id: RASTER, type: "raster", source: "osm", paint: basemapPaint(theme) }, layerAt(map));
}

/** Repaints the street map in place; the camera, the aircraft and the trace do not move. */
export function repaintBasemap(map: GlMap, theme: MapTheme, language: string) {
  map.setPaintProperty("land", "background-color", INK[theme].land);
  if (map.getLayer(RASTER)) for (const [name, value] of Object.entries(basemapPaint(theme))) map.setPaintProperty(RASTER, name, value);
  for (const layer of streetLayers(theme, language)) {
    if (!map.getLayer(layer.id)) continue;
    for (const [name, value] of Object.entries(layer.paint ?? {})) map.setPaintProperty(layer.id, name, value);
    if (layer.type === "symbol") map.setLayoutProperty(layer.id, "text-field", layer.layout!["text-field"]);
  }
}

export const landLayer = (theme: MapTheme): LayerSpecification => ({ id: "land", type: "background", paint: { "background-color": INK[theme].land } });

/**
 * Draws the street map under everything else. When the vector tiles cannot be read at all,
 * the OpenStreetMap images replace them, and stay for this visit. Returns a clean-up.
 */
export function drawBasemap(map: GlMap, current: () => { theme: MapTheme; language: string }): () => void {
  const { theme, language } = current();
  map.addSource(STREET_SOURCE, { type: "vector", url: STREET_TILES, attribution: STREET_ATTRIBUTION });
  const before = layerAt(map);
  for (const layer of streetLayers(theme, language)) map.addLayer(layer, before);
  let settled = false;
  let failures = 0;
  const finish = () => {
    settled = true;
    window.clearTimeout(timer);
    map.off("error", onError);
    map.off("sourcedata", onData);
  };
  const fallBack = () => {
    if (settled) return;
    finish();
    for (const layer of streetLayers(theme, language)) if (map.getLayer(layer.id)) map.removeLayer(layer.id);
    if (map.getSource(STREET_SOURCE)) map.removeSource(STREET_SOURCE);
    showImages(map, current().theme);
  };
  const onError = (event: MapSourceError) => {
    // Without the tile list nothing can load; one missing tile is only a hole.
    if (tileListFailed(event, STREET_SOURCE) || (event.sourceId === STREET_SOURCE && ++failures >= 4)) fallBack();
  };
  const onData = (event: { sourceId?: string; tile?: { buckets?: object } }) => {
    // A missing or empty tile also counts as loaded, but draws nothing.
    if (event.sourceId === STREET_SOURCE && Object.keys(event.tile?.buckets ?? {}).length) finish();
  };
  const timer = window.setTimeout(fallBack, STREET_PATIENCE_MS);
  map.on("error", onError as never);
  map.on("sourcedata", onData as never);
  return finish;
}
