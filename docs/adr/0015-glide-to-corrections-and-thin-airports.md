# 0015. Glide to corrections, thin airports out, colour aircraft yellow

Status: accepted

## Context

Aircraft moved by dead reckoning between fixes, then jumped or turned sharply when a fix disagreed with the estimate. Airport clusters showed numbers that competed with the traffic, and white or black aircraft were hard to tell from map labels.

## Decision

Keep dead reckoning (ADR 0007) and spread each correction over the following seconds. A position correction changes the projected ground speed by at most half. During a turn the marker follows an arc and points along it. Once the turn ends, the remaining position correction fades into the new projected track. The marker is placed directly when the aircraft was unseen for 20 seconds, when the correction is too large to be drift, or when the visitor asks for reduced motion. A correction stops when the estimate reaches its 150-second limit. The same glide feeds the DOM markers and the WebGL layer.

Airports are control-tower pins in three sizes. Small ones go first as the map zooms out, and none is left at a continental view. Where two would overlap, the larger stays. The open airport keeps its pin.

Aircraft are solid yellow with a dark edge, one shape per class when the type has no drawing ([0026](0026-existing-aircraft-drawings.md)).

## Consequences

The displayed position can differ from the latest fix for the length of a correction. The aircraft is always drawn as an estimate between fixes, and the panel still gives the age of late data. A visitor zoomed out to a continent has to search for an airport or zoom in.
