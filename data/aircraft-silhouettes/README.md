# Overhead aircraft drawings

The map draws 172 aircraft seen from above, from the Cessna 172 to the A380, and a neutral one.
`shapes.json` holds them as compact paths and maps 823 ICAO type codes to them, plus 2,049 rarer
types by class. The app loads it as one cached file.

## Source and licence

The drawings are the work of RexKramer1 and the BelugaProject:
<https://github.com/RexKramer1/AircraftShapesSVG>, revision
`0743718760c42a5e91801adc053b5b828a434a5e`, under the GPL-3.0 (`GPL-3.0.txt`).

`shapes.json` is a modified work under the same licence, separate from the MIT licence of the
SkyTrace code. Changes made for SkyTrace on 2026-12-30: outlines simplified and rounded, turned
to point east, placed in a square of 400 units, detail lines trimmed to the body, helicopter
blades redrawn as a separate rotor so that it can turn.

## Rebuild

`manifest.json` lists each source file with its SHA-256 and the type codes it stands for. The
manifest, the pinned source files and the generator
([scripts/build_aircraft_silhouettes.py](https://github.com/amassias/OpenSky-Flight-Tracking/blob/main/scripts/build_aircraft_silhouettes.py))
are the corresponding source of `shapes.json`.

```sh
python3 -m pip install -r scripts/requirements-aircraft-icons.txt
python3 scripts/build_aircraft_silhouettes.py
python3 scripts/build_aircraft_silhouettes.py --offline --check
```

Downloads go to `.cache/aircraft-shapes/`. A normal frontend build needs neither Python nor the
network.

## Matching

`types` are codes the drawing was made for. `families` borrow the closest drawing: an ATR 72-600
uses the ATR 72-500, an MD-82 uses the Boeing 717. In `shapes.json` a borrowed drawing is marked
with `~`. `classes` cover the other types by their
official description, such as `L2T` for a twin turboprop, and their wake category. The descriptions
come from the ICAO list kept by Mictronics (`descriptions` in the manifest). What is left falls back
to the emitter category, then to a neutral aircraft (`src/features/map/aircraftSilhouette.ts`).

`metres` is the real length or span of the drawn aircraft, whichever is larger; the manifest corrects
it for the few source files whose scale is wrong. The map uses it on
a compressed scale, so an A380 looks larger than an A320 and a Cessna stays legible.
