---
name: SkyTrace
description: A sober, map-first flight tracker. Black or paper cards with round corners float over a full-bleed grayscale map; aircraft are yellow, and one blue marks every action and the selected aircraft.
colors:
  bg: "#000000"
  panel: "#121214"
  panel-solid: "#121214"
  panel-raised: "#2c2c2e"
  fill: "rgba(255, 255, 255, 0.06)"
  fill-strong: "rgba(255, 255, 255, 0.1)"
  line: "rgba(255, 255, 255, 0.08)"
  line-strong: "rgba(255, 255, 255, 0.16)"
  text: "#f5f5f7"
  muted: "#a1a1a6"
  quiet: "#98989d"
  accent: "#2997ff"
  accent-press: "#0a84ff"
  accent-fill: "#0071e3"
  accent-soft: "rgba(41, 151, 255, 0.16)"
  ok: "#30d158"
  warn: "#ffd60a"
  danger: "#ff453a"
  aircraft: "#ffd21f"
  halo: "#0b0b0c"
  aircraft-ground: "#8e8e93"
  light-bg: "#f5f5f7"
  light-panel: "#ffffff"
  light-panel-solid: "#ffffff"
  light-text: "#1d1d1f"
  light-muted: "#515154"
  light-quiet: "#68686d"
  light-accent: "#0066cc"
  light-ok: "#248a3d"
  light-aircraft: "#ffc400"
  light-halo: "#ffffff"
  light-aircraft-ground: "#86868b"
  light-danger: "#d70015"
  light-warn: "#b25000"
  shade-soft: "rgba(0, 0, 0, 0.18)"
  shade: "rgba(0, 0, 0, 0.4)"
  shade-strong: "rgba(0, 0, 0, 0.55)"
  altitude-low: "#64d2ff"
  altitude-climb: "#0a84ff"
  altitude-cruise: "#5e5ce6"
  altitude-high: "#bf5af2"
  altitude-extreme: "#ff375f"
  altitude-unknown: "#8e8e93"
typography:
  display:
    fontFamily: "-apple-system, BlinkMacSystemFont, SF Pro Display, Inter, Segoe UI, system-ui, sans-serif"
    fontSize: "28px"
    fontWeight: 600
    lineHeight: 1.08
    letterSpacing: "-0.03em"
  headline:
    fontFamily: "-apple-system, BlinkMacSystemFont, SF Pro Display, Inter, Segoe UI, system-ui, sans-serif"
    fontSize: "22px"
    fontWeight: 600
    lineHeight: 1.1
    letterSpacing: "-0.025em"
  title:
    fontFamily: "-apple-system, BlinkMacSystemFont, SF Pro Display, Inter, Segoe UI, system-ui, sans-serif"
    fontSize: "17px"
    fontWeight: 600
    lineHeight: 1.15
    letterSpacing: "-0.02em"
  body-strong:
    fontFamily: "-apple-system, BlinkMacSystemFont, SF Pro Text, Inter, Segoe UI, system-ui, sans-serif"
    fontSize: "16px"
    fontWeight: 600
    lineHeight: 1.3
    letterSpacing: "-0.01em"
  body:
    fontFamily: "-apple-system, BlinkMacSystemFont, SF Pro Text, Inter, Segoe UI, system-ui, sans-serif"
    fontSize: "14px"
    fontWeight: 400
    lineHeight: 1.45
    letterSpacing: "-0.01em"
  lead:
    fontFamily: "-apple-system, BlinkMacSystemFont, SF Pro Text, Inter, Segoe UI, system-ui, sans-serif"
    fontSize: "15px"
    fontWeight: 600
    lineHeight: 1.3
    letterSpacing: "-0.01em"
  caption:
    fontFamily: "-apple-system, BlinkMacSystemFont, SF Pro Text, Inter, Segoe UI, system-ui, sans-serif"
    fontSize: "13px"
    fontWeight: 400
    lineHeight: 1.35
    letterSpacing: "0"
  label:
    fontFamily: "-apple-system, BlinkMacSystemFont, SF Pro Text, Inter, Segoe UI, system-ui, sans-serif"
    fontSize: "12px"
    fontWeight: 600
    lineHeight: 1.3
    letterSpacing: "0"
  readout:
    fontFamily: "-apple-system, BlinkMacSystemFont, SF Pro Text, Inter, Segoe UI, system-ui, sans-serif"
    fontSize: "20px"
    fontWeight: 600
    lineHeight: 1.1
    letterSpacing: "-0.01em"
  numeral:
    fontFamily: "-apple-system, BlinkMacSystemFont, SF Pro Text, Inter, Segoe UI, system-ui, sans-serif"
    fontSize: "30px"
    fontWeight: 650
    lineHeight: 1.05
    letterSpacing: "-0.03em"
rounded:
  xs: "2px"
  sm: "8px"
  md: "12px"
  lg: "20px"
  xl: "24px"
  pill: "980px"
spacing:
  xs: "4px"
  sm: "8px"
  md: "12px"
  lg: "16px"
  xl: "20px"
  2xl: "24px"
components:
  button-primary:
    backgroundColor: "{colors.accent}"
    textColor: "#ffffff"
    typography: "{typography.body}"
    rounded: "{rounded.pill}"
    height: "44px"
  button-secondary:
    backgroundColor: "transparent"
    textColor: "{colors.accent}"
    rounded: "{rounded.pill}"
    padding: "7px 16px"
  icon-button:
    backgroundColor: "transparent"
    textColor: "{colors.muted}"
    rounded: "{rounded.pill}"
    size: "34px"
  floating-panel:
    backgroundColor: "{colors.panel}"
    textColor: "{colors.text}"
    rounded: "{rounded.lg}"
    padding: "20px"
  command-search:
    backgroundColor: "{colors.fill}"
    textColor: "{colors.text}"
    rounded: "{rounded.pill}"
    height: "34px"
  segmented-control:
    backgroundColor: "{colors.fill-strong}"
    textColor: "{colors.muted}"
    rounded: "{rounded.pill}"
    height: "36px"
  text-tab:
    backgroundColor: "transparent"
    textColor: "{colors.muted}"
    selectedTextColor: "{colors.text}"
    selectedUnderline: "2px solid {colors.accent}"
  map-menu:
    backgroundColor: "{colors.panel-solid}"
    rounded: "{rounded.lg}"
    border: "1px solid {colors.line}"
    width: "300px"
  flight-row:
    backgroundColor: "transparent"
    textColor: "{colors.text}"
    border: "1px solid {colors.line}"
    selectedBackgroundColor: "14% of {colors.accent}"
  inset-card:
    backgroundColor: "{colors.fill}"
    textColor: "{colors.text}"
    rounded: "{rounded.md}"
    padding: "14px"
  status-pill:
    backgroundColor: "{colors.fill-strong}"
    textColor: "{colors.muted}"
    rounded: "{rounded.pill}"
    height: "24px"
---

## Overview

SkyTrace is an operate-mode instrument: a visitor explores live traffic, picks an aircraft and reads its story without losing the map. The visual world is deliberately quiet. Chrome is graphite (dark) or paper (light): flat, opaque panels with hairline borders, no blur and no decorative copy. Panels are named after what they do ("In view", "Airport", "Filters"), not introduced with slogans. The map is rendered in grayscale so the only colour on it is data: yellow aircraft, blue airport pins, the selected aircraft in blue, and an altitude-graded track.

## Colors

- **One accent.** `accent` (#2997ff on dark, #0066cc on light) marks every action: primary button, focus ring, links, the selected aircraft and the route end. There is no second brand colour.
- **Status is semantic, not decorative.** `ok` marks positive states such as an airborne aircraft or an on-time flight. `warn` marks degraded feeds and airport board warnings such as delays. `danger` marks errors and emergencies. Aircraft on the ground are grey, never orange.
- **Aircraft ink.** Every marker is solid `aircraft` yellow with a thin `--aircraft-edge` outline that keeps it readable on the light map, including the dense WebGL silhouettes of the MapLibre aircraft layer, so zooming never changes an aircraft's colour.
- Known ICAO types use a drawing of that aircraft seen from above, with thin darker lines for the fuselage, engines and fin. All keep the same ink, heading and state colours, and their size follows the real aircraft on a compressed scale. A type without a drawing uses a close relative, then its class (`aircraftSilhouette.ts`); a borrowed drawing is representative, not a claim about the variant.
- **Altitude ramp.** A cool, ordered ramp (cyan to blue, indigo, purple, pink) colours the selected track only. The map carries no legend for it: the altitude profile in the flight panel gives the figures.
- **One source for map colours.** Map layers (paths and silhouettes drawn by MapLibre GL) cannot use CSS variables, so `mapColors(theme)` in `mapColors.ts` reads `--aircraft`, `--aircraft-ground`, `--accent`, `--halo` and `--danger` from the theme once per theme. The stylesheet is the only place those values are written.
- **Shades.** Marker drop shadows and photo chips use `--shade-soft`, `--shade` and `--shade-strong`; they are black in both themes.

## Typography

System type only: `-apple-system`/SF on Apple platforms, then `Inter`, `Segoe UI` and `system-ui` where the device already has them. No web font is loaded (the Google Fonts request was removed in issue #18), so Inter is used only when installed. The size ladder is 12 / 13 / 14 / 15 / 16 / 17 / 20 / 22 / 28 / 30 px (`label`, `caption`, `body`, `lead`, `body-strong`, `title`, `readout`, `headline`, `display`, `numeral`). The weight ladder is 400 / 500 / 600 (650 for the route `numeral`), with headlines at 600 and tight negative tracking. Numbers use `font-variant-numeric: tabular-nums` instead of a monospace face, and uppercase tracked labels are not used. The UI floor is 12px.

## Layout

The map fills the workspace beneath the top bar. The desktop flight dock opens on the left, and the traffic/airport panel occupies the right. At 900 px and below, selected-flight details replace the traffic bottom sheet and can expand into reading mode. See the desktop layout below for panel dimensions and anchoring.

**Hit area.** `--hit-min` (44 px, in `styles.css`) is the one minimum size of a touch target. At 900 px and below, or on a coarse pointer, every icon button, tab, segmented control, secondary and clear button gets `min-width` and `min-height` of `var(--hit-min)`; panels that sit beside a close button reserve it in their padding. Desktop pointers keep the compact 32 px controls.

## Elevation & Depth

Panels use opaque graphite or paper surfaces and a hairline border. `--material` is `none`: chrome does not use frosted blur. Popovers and overlays use the shared `--shadow-float` token, with a 4 px downward offset and an 18 px soft blur.

## Shapes

The CSS tokens (`--r-*`) and this scale are the same: `xs` 2 px (progress tracks, badges), `sm` 8 px, `md` 12 px, `lg` 20 px (panels, dock and widgets), `xl` 24 px (tour, shortcuts and the phone sheet) and `pill` 980 px. Small tiles use `sm` and panels use `lg`. Map filter fields use a single underline. In-view and airport rows sit flush with hairline separators.

## Motion

Motion is quiet, eased with `cubic-bezier(0.22, 1, 0.36, 1)`, and always respects `prefers-reduced-motion` (CSS media query plus Motion's `MotionConfig reducedMotion="user"`).

- **Motion (motion.dev)** springs panels, popovers, widgets and the toast in and out (`AnimatePresence`) and slides the thumb of the dock and segmented controls (`layoutId`). The springs live in `src/shared/springs.ts`; use one of them and do not write a new one.
- On a phone the flight sheet follows a flick on its handle: up expands it, down collapses then closes it.
- **View Transitions API:** switching theme reveals the new theme as a circle expanding from the toggle button.
- CSS handles the small things: button press `scale(0.95)`, marker heading rotation, and the one-shot movements of `src/app/motion.css`.
- **Lists** (`useListMotion`): when the order changes, the visible rows slide to their new place. Another list arrives as a short cascade. Rows do not flash when only their figures change.
- **Live figures** (`LiveValue`): only the characters that changed move, upwards when the value rises and downwards when it falls. Never count through intermediate numbers: a value that was not observed is not shown, even for a moment.
- **Home title:** `BlurText` from React Bits, kept in `src/vendor/react-bits` with its licence. It plays once.
- **Dock:** icons grow as the mouse comes near. Touch and keyboard keep them still.
- **Dock panels** grow out of the icon that opened them and go back to it.
- **Long lists** fade out at the edge where they continue, and only there. The fade follows the scroll position.
- **Altitude profile:** the line draws itself once when the panel opens; a refresh extends it without replaying.

## Do's and Don'ts

- Do keep one blue for actions and selection; add emphasis with weight and size, not new hues.
- Do keep the map grayscale; colour on the map must mean data. The street map has its own two palettes in `src/features/map/basemap.ts`.
- Outside Jet's drawing (docs/adr/0017-jet-scenes.md), don't use glows, gradients, coloured left borders or uppercase monospace labels.
- Don't use orange for normal states; `warn` is for degraded feeds only.
- Don't animate on a loop, apart from an emergency ring, a helicopter rotor and Jet (docs/adr/0017-jet-scenes.md).
- Don't add a status dot beside a word that already gives the status.

## Home page

The first visit to the bare address opens on one tall card (a sheet on a phone) over the live map, with the rest of the interface hidden. It holds one sentence, two buttons and three ways to start, each of which leads into the real interface. On the way in, the card leaves and every panel arrives from its own edge. Links to a place, a flight, an airport or an embed skip it, and the logo brings it back. Its title is the only text above the type ladder (40 to 60 px). `accent-fill` is the background of its main button, because white text on `accent` is too faint in the dark theme.

## Layout (desktop)

The map fills the window under a 48 px bar. Everything else docks to its edges:

- **Top bar:** brand, one search field for aircraft in view, registrations and airports (⌘K or `/`), feed status, UTC clock, theme.
- **Left dock (392 px):** appears only when an aircraft is selected, and keeps the same instance when another aircraft is picked, so the content cross-fades instead of the panel re-entering. The callsign and ticket flight number lead the dock, followed by airline, type and registration. The photo comes next (after the route on a phone), then the route, the live figures, playback and the altitude profile. Everything else is folded: aircraft and cabin, weather, operations, history. A late fix says so under the live figures; the source of the position is named at the foot of the panel.
- **Right panel (352 px):** tabs for **In view** (live board, follows the map) and **Airport** (departures and arrivals for a UTC date). Collapsible to a single "Traffic" button.
- **Dock (bottom centre of the free map):** Settings, Weather, Filters and Widgets open a panel above the bar, one at a time. Playback appears when the selected flight has a trace. On a phone the dock is a bar along the bottom edge.
- **Widgets (left, 272 px):** emergencies and airport weather, plus bookmarks once there is one. Traffic figures are off by default: the panel on the right already gives them. The flight dock takes their place when an aircraft is selected. **Map controls (bottom-right of the free map):** zoom, locate, pause, full map, follow and show route.
- Every overlay anchors to the part of the map the docks do not cover through the `--inset-left` and `--inset-right` custom properties, and the camera uses the same insets so an aircraft is framed in the visible area rather than under a panel.

## Motion

- Selecting an aircraft makes at most one camera move: none when it is comfortably on screen, a short pan near an edge or a panel, one eased flight when it is out of reach. The trace is then revealed from its start to the aircraft without moving the camera again. "Show route" (R) is the explicit way to frame the whole trace.
- Aircraft glide between feed refreshes by dead reckoning along their reported track and ground speed; markers ease to each new position over the one-second tick, and a fresh fix is absorbed over the next seconds ([ADR 0015](docs/adr/0015-glide-to-corrections-and-thin-airports.md)).
- Panels spring in from their own edge, the selection pops, and the traffic panel tab thumb slides. All motion respects reduced-motion settings.

## Airport board

The header gives the local time and three figures: sky, temperature and wind. Departures, Arrivals, History and Info use underlined text controls. Info holds the full report, runways, frequencies and links, so the board stays a list of flights. History retains its UTC date and movement filters. Scheduled and observed flights use hairline tables with plain status text in the semantic colours.

## Tracking clarity

Panel typography uses rem units: 22 px dock identity, 16 px readout values, 14 px in-view callsigns, and 12 px secondary labels. Route and live measurements precede reference history. On phones, a selected flight replaces the traffic sheet and offers an explicit return. Routine panel transitions last 150–250 ms; reduced motion removes spatial travel while retaining state feedback.

A late observation shows its age beside the live figures. Altitude graphs use UTC time axes and a native point inspector; missing values remain gaps. Phone reading mode expands the existing sheet, retains the flight identity and return controls, and prevents interaction with the covered map.

Altitude profile uses one accent line, a zero baseline (negative observations remain visible), compact unit-aware grid labels, three UTC time labels and a persistent inspection readout. Pointer and touch read the curve itself; a visually hidden range control gives the keyboard every observation; missing altitudes remain gaps. Inspired by the inspection and time-axis patterns in FlightAware and Flightradar24, without adding unsupported speed observations.

The cabin is a link to each published seat map, inside the folded Aircraft section. No explanatory text and no drawn seats.

## Controls and hints

- **Sliders.** `Slider` and `RangeSlider` (`src/shared/components/Slider.tsx`) are the only sliders: a thin track filled in the accent and a round white handle. Do not style a bare `input[type=range]`.
- **Weather rows.** Each layer is a row with a real capture of that layer, an On/Off band and one sentence. Its options and its time appear only once it is on. The captures are in `public/weather/`.
- **Settings.** Four switches, the base map, units and language are visible; the rest is under More map options. A switch whose effect is not obvious has one short line under it.
- **Airline logos.** A label shows the airline's real logo or none. Never draw initials or a made-up mark in its place.
- **Airport weather.** With the layer on, a sky symbol sits under the airport pin. No coloured dots.
