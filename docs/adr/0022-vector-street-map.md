# The street map is drawn from vector tiles

The street map used the OpenStreetMap raster images, desaturated and, in the dark theme, inverted. Every road, border and shop had the same weight, place names were blurred by the inversion, and nothing could be removed to let the aircraft stand out.

**Decision.** SkyTrace draws its own street map from the OpenFreeMap vector tiles, already used for taxiways and aprons (`src/features/map/basemap.ts`). It keeps water, woods, towns, main roads, borders, runways and place names, in two palettes. Names follow the language of the page. No account or key is needed.

**Fallback.** When the tile list cannot be read, when four tiles fail before one arrives, or when nothing has arrived after eight seconds, the OpenStreetMap images replace the vector map for the rest of the visit. The map is never left empty because one provider is down.

**Consequences.** The style is ours to maintain: a change in the OpenMapTiles schema would show as missing layers. Browser tests refuse the vector tiles and serve one image tile, so they exercise the fallback and never depend on the network; the vector layers themselves are checked by eye. Satellite stays optional, as before.
