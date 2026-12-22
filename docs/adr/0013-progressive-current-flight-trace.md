# 0013. Show the current flight trace as soon as history is available

Status: accepted

## Context

The flight dock already shows the callsign and position from the map on
selection. Track, route, photo and flight-detail lookups can start together.
A cold current-track request can still wait several seconds for external
sources before reaching the published history.

## Decision

Keep the recorded-track source order from ADR 0012. When a current-flight
request is still waiting for its first usable trace after 250 ms, the browser
also asks the same endpoint for `source=history`. If the recorded request
finishes without enough positions to draw a line, the browser starts the
history lookup immediately. This lookup reads only the published fixes and
applies the same flight, time and leg checks.

The validated history can draw the chart and the map line while the recorded
request continues. The map shows the partial line without waiting for its
reveal animation. The existing partial-trace label stays visible until a
matching recorded result replaces it. That replacement leaves the map line
visible. When neither request has a
usable trace, the browser's own observations remain available.

## Consequences

The extra request is limited to slow or unusable results for a selected current
flight. Fast usable results, scheduled flights and historical track requests skip it.
The history request uses the existing published files and server cache.
No provider credentials or extra polling job are needed.
