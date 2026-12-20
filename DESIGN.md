---
name: SkyTrace
description: A sober, map-first flight tracker. Flat graphite or paper panels dock at the edges of a full-bleed grayscale map; one blue marks every action and the selected aircraft.
colors:
  bg: "#0b0b0c"
  panel: "#1c1c1e"
  panel-solid: "#1c1c1e"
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
  accent-soft: "rgba(41, 151, 255, 0.16)"
  ok: "#30d158"
  warn: "#ffd60a"
  danger: "#ff453a"
  aircraft: "#f5f5f7"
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
  light-aircraft: "#1d1d1f"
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
  sm: "6px"
  md: "8px"
  lg: "10px"
  xl: "14px"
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

SkyTrace is an operate-mode instrument: a visitor explores live traffic, picks an aircraft and reads its story without losing the map. The visual world is deliberately quiet. Chrome is graphite (dark) or paper (light): flat, opaque panels with hairline borders, no blur and no decorative copy. Panels are named after what they do ("In view", "Airport", "Filters"), not introduced with slogans. The map is rendered in grayscale so the only colour on it is data: neutral aircraft glyphs, the selected aircraft in blue, and an altitude-graded track.

## Colors

- **One accent.** `accent` (#2997ff on dark, #0066cc on light) marks every action: primary button, focus ring, links, the selected aircraft and the route end. There is no second brand colour.
- **Status is semantic, not decorative.** `ok` marks positive states such as an airborne aircraft or an on-time flight. `warn` marks degraded feeds and airport board warnings such as delays. `danger` marks errors and emergencies. Aircraft on the ground are grey, never orange.
- **Aircraft ink.** Every marker uses `aircraft` ink (white on dark, near-black on light), including the dense WebGL silhouettes of the MapLibre aircraft layer, so zooming never changes an aircraft's colour.
- Known ICAO types use model-specific overhead silhouettes from a shared SVG sprite. Their outlines and proportions distinguish aircraft while retaining the same ink, heading and state colours. Unmapped types use the existing category symbols; a family match is representative, not an exact airframe-variant claim.
- **Altitude ramp.** A cool, ordered ramp (cyan to blue, indigo, purple, pink) colours the selected track and its legend only.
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

The CSS tokens (`--r-*`) and this scale are the same: `xs` 2 px (progress tracks, badges), `sm` 6 px, `md` 8 px, `lg` 10 px, `xl` 14 px (tour and shortcut cards) and `pill` 980 px. Small tiles use `sm` and panels use `lg`. Map filter fields use a single underline. In-view and airport rows sit flush with hairline separators.

## Motion

Motion is quiet, eased with `cubic-bezier(0.22, 1, 0.36, 1)`, and always respects `prefers-reduced-motion` (CSS media query plus Motion's `MotionConfig reducedMotion="user"`).

- **Motion (motion.dev)** springs the flight drawer and toast in and out (`AnimatePresence`) and slides the segmented-control thumb (`layoutId`).
- **View Transitions API:** switching theme reveals the new theme as a circle expanding from the toggle button.
- CSS handles the small things: a subtle list cascade on first render, the live-dot ping, button press `scale(0.95)`, and marker heading rotation.

## Do's and Don'ts

- Do keep one blue for actions and selection; add emphasis with weight and size, not new hues.
- Do keep the map grayscale; colour on the map must mean data.
- Don't use glows, gradients, coloured left borders or uppercase monospace labels.
- Don't use orange for normal states; `warn` is for degraded feeds only.
- Don't animate on a loop except the single live-status ping.

## Layout (desktop)

The map fills the window under a 48 px bar. Everything else docks to its edges:

- **Top bar:** brand, one search field for aircraft in view, registrations and airports (⌘K or `/`), feed status, UTC clock, theme.
- **Left dock (392 px):** appears only when an aircraft is selected, and keeps the same instance when another aircraft is picked, so the content cross-fades instead of the panel re-entering. The callsign and ticket flight number lead the dock, followed by airline, type and registration. The route and live figures come next, with a source note that shows age when the fix is late. Cabin leads the reference sections, followed by the photo and additional flight details.
- **Right panel (352 px):** tabs for **In view** (live board, follows the map) and **Airport** (departures and arrivals for a UTC date). Collapsible to a single "Traffic" button.
- **Map toolbar (top-left of the free map):** Filters, Display and Layers open a 300 px panel below the toolbar, with an accent underline under the active control. **Map controls (bottom-right of the free map):** zoom, locate, pause, full map, follow and show route.
- Every overlay anchors to the part of the map the docks do not cover through the `--inset-left` and `--inset-right` custom properties, and the camera uses the same insets so an aircraft is framed in the visible area rather than under a panel.

## Motion

- Selecting an aircraft makes at most one camera move: none when it is comfortably on screen, a short pan near an edge or a panel, one eased flight when it is out of reach. The trace is then revealed from its start to the aircraft without moving the camera again. "Show route" (R) is the explicit way to frame the whole trace.
- Aircraft glide between feed refreshes by dead reckoning along their reported track and ground speed; markers ease to each new position over the one-second tick, and a fresh fix absorbs the difference instead of snapping.
- Panels spring in from their own edge, the selection pops, and the traffic panel tab thumb slides. All motion respects reduced-motion settings.

## Airport board

Departures, Arrivals and History use underlined text controls. History retains its UTC date and movement filters. Scheduled and observed flights use hairline tables with plain status text in the semantic colours.

## Tracking clarity

Panel typography uses rem units: 22 px dock identity, 16 px readout values, 14 px in-view callsigns, and 12 px secondary labels. Route and live measurements precede photographs and reference history. On phones, a selected flight replaces the traffic sheet and offers an explicit return. Routine panel transitions last 150–250 ms; reduced motion removes spatial travel while retaining state feedback.

Observation time is visible beside selected-flight information. Altitude graphs use UTC time axes and a native point inspector; missing values remain gaps. Phone reading mode expands the existing sheet, retains the flight identity and return controls, and prevents interaction with the covered map.

Altitude profile uses one accent line and a light area fill, a zero baseline (negative observations remain visible), compact unit-aware grid labels, three UTC time labels and a persistent inspection readout. The native range control retains keyboard and touch access to every observation; missing altitudes remain gaps. Inspired by the inspection and time-axis patterns in FlightAware and Flightradar24, without adding unsupported speed observations.

The Cabin section is a single link to the published seat map, with one line when the visitor has to pick the version. No seat counts and no drawn seats.
