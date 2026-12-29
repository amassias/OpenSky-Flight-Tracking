import type { RasterSourceSpecification } from "maplibre-gl";

// The unsuffixed EOX layer is the 2016 CC BY mosaic. Newer vintages have different terms.
// https://cloudless.eox.at/license-non-commercial
export const SATELLITE_SOURCE = {
  type: "raster", tileSize: 256, maxzoom: 14,
  tiles: ["https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless_3857/default/g/{z}/{y}/{x}.jpg"],
  attribution: '<a href="https://cloudless.eox.at/">EOxCloudless</a> by <a href="https://maps.eox.at/">EOX IT Services GmbH</a> (Contains modified Copernicus Sentinel data 2016 &amp; 2017) · <a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>',
} satisfies RasterSourceSpecification;

// Outside the orthophoto footprint, reveal the street map before the mosaic becomes pixelated.
export const SATELLITE_FADE_END = 15;
export const ORTHO_SOURCE = {
  type: "raster", tileSize: 256, minzoom: 13, maxzoom: 19,
  bounds: [-5.3, 41.3, 9.7, 51.2],
  tiles: ["https://data.geopf.fr/wmts?SERVICE=WMTS&REQUEST=GetTile&VERSION=1.0.0&LAYER=ORTHOIMAGERY.ORTHOPHOTOS&STYLE=normal&TILEMATRIXSET=PM&FORMAT=image/jpeg&TILEMATRIX={z}&TILEROW={y}&TILECOL={x}"],
  attribution: '<a href="https://www.geoportail.gouv.fr/donnees/photographies-aeriennes">Orthophotos © IGN</a>',
} satisfies RasterSourceSpecification;
