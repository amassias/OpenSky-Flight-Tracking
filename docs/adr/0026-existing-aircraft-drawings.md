# 0026. Draw aircraft from an existing set of plans, everywhere

Status: accepted (2026-12-30). Supersedes [0004](0004-aircraft-model-silhouettes.md) and the shapes of [0005](0005-stable-silhouettes-across-zoom.md).

## Context

The 39 silhouettes projected from 3D models had jagged edges at map size, and every other type used
a shape drawn by hand for its class, which looked odd. On wide views it was worse: the Global
snapshot had no aircraft type, so all 3,000 aircraft over Europe were the same drawing.

## Decision

- Use the drawings of [AircraftShapesSVG](https://github.com/RexKramer1/AircraftShapesSVG), made by
  hand for ADS-B viewers from real three-view plans. The 172 kept drawings cover 823 type codes, 99.5% of the typed
  aircraft in the snapshot of 2026-12-30. tar1090 has 92 shapes, one for all small jets for example, so it was
  not enough on its own.
- `scripts/build_aircraft_silhouettes.py` turns the pinned files into one `shapes.json`, 119 kB
  (48 kB compressed). It is its own chunk: it stays cached across releases, and the HTML page loses
  the 53 kB sprite that was sent again at every visit.
- 2,049 rarer types borrow a drawing from their ICAO Doc 8643 description (helicopter, or number and
  kind of engines) and wake category: a twin turboprop never appears as a jet.
- `aircraftSilhouette()` alone decides what to draw: type, close relative, class, neutral aircraft.
  The hand-drawn shapes and their size table are gone, except a ground vehicle and a small drone,
  which the set lacks.
- The Global snapshot gives each aircraft its type from `data/type-index.json.gz`. The app asks for
  it as columns (`?layout=columns`): with the types added, 234 kB compressed instead of 284 kB.
  Without the parameter the answer keeps one row per aircraft, for open pages of the previous version.

## Consequences

The drawings are under the GPL-3.0, like the previous ones were under the GPL-2.0: they stay a
separate work with their own notice, and the code stays under the MIT licence. An airframe missing
from the type index, 14% of the world, is drawn as a neutral aircraft on wide views until a closer
view gives its type.
