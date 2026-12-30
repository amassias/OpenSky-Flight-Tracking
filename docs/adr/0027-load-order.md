# 0027. What the page loads first

Status: accepted (2026-12-30).

## Context

On a slow phone (4G at 1.6 Mbit/s, processor slowed four times), the page painted after 3.1 s and drew its first
aircraft after 13.3 s. Three causes, found in the request timeline:

- The style sheet of the map library was filed in the library's chunk, so the entry imported 256 kB
  of map code before the first paint, against the intent of [0010](0010-maplibre-gl-map.md).
- The Global snapshot was asked for once the map stood, so it shared the connection with map tiles and
  fonts and took 7.5 s.
- The page then waited for a 55 kB airline catalogue that added no name: the server names operators from the
  same catalogue.

## Decision

1. The first paint needs the entry, the vendor chunk and one style sheet. The map library is preloaded
   beside them at low priority.
2. `openTraffic()` asks for the Global snapshot as the page opens, when the opening view is wider than
   the Local feed covers and live traffic is not paused. The map takes that answer when it is ready,
   within 30 seconds.
3. The airline catalogue is downloaded only for a snapshot without a name table.

## Consequences

Same phone, same data, median of three loads: first paint 2.5 s, first aircraft 6.0 s, 770 kB in total instead of
1,088 kB. Map smoothness is unchanged (60 frames per second on a computer and 57 on the slowed phone with 10,000 aircraft).
An opening view close to the limit between the two feeds can ask for a snapshot it does not use.
