// Glyphs drawn for SkyTrace where Font Awesome Free has no fitting shape (or
// none worth a dependency on a full download). Same createIcon contract as
// the generated icons.tsx, which scripts/build-icons.mjs overwrites.
import { createIcon } from "./Icon";

/** A question mark in a disc. */
export const CircleHelp = createIcon("CircleHelp", "0 0 512 512", [
  "M256 512a256 256 0 1 0 0-512 256 256 0 1 0 0 512zM169.8 165.3c7.9-22.3 29.1-37.3 52.8-37.3l58.3 0c34.9 0 63.1 28.3 63.1 63.1 0 22.6-12.1 43.5-31.7 54.8L280 264.4c-.2 13-10.9 23.6-24 23.6-13.3 0-24-10.7-24-24l0-13.5c0-8.6 4.6-16.5 12.1-20.8l44.3-25.4c4.7-2.7 7.6-7.7 7.6-13.1 0-8.4-6.8-15.1-15.1-15.1l-58.3 0c-3.4 0-6.4 2.1-7.5 5.3l-.4 1.2c-4.4 12.5-18.2 19-30.6 14.6s-19-18.2-14.6-30.6l.4-1.2zM224 352a32 32 0 1 1 64 0 32 32 0 1 1-64 0z",
]);
export const Plus = createIcon("Plus", "0 0 448 512", ["M256 80c0-17.7-14.3-32-32-32s-32 14.3-32 32l0 144L48 224c-17.7 0-32 14.3-32 32s14.3 32 32 32l144 0 0 144c0 17.7 14.3 32 32 32s32-14.3 32-32l0-144 144 0c17.7 0 32-14.3 32-32s-14.3-32-32-32l-144 0 0-144z"]);
export const Minus = createIcon("Minus", "0 0 448 512", ["M432 256c0 17.7-14.3 32-32 32L48 288c-17.7 0-32-14.3-32-32s14.3-32 32-32l352 0c17.7 0 32 14.3 32 32z"]);
/** Two stops joined by a winding path. */
export const Route = createIcon("Route", "0 0 512 512", [
  "M96 336a56 56 0 1 1 0 112 56 56 0 1 1 0-112z",
  "M416 64a56 56 0 1 1 0 112 56 56 0 1 1 0-112z",
  "M152 376h128a40 40 0 0 0 0-80h-48a88 88 0 0 1 0-176h96v48h-96a40 40 0 0 0 0 80h48a88 88 0 0 1 0 176H152z",
]);
export const Sliders = createIcon("Sliders", "0 0 512 512", [
  "M32 80h128v48H32zM224 56a48 48 0 1 0 0 96 48 48 0 1 0 0-96zM272 80h208v48H272z",
  "M32 232h240v48H32zM320 208a48 48 0 1 0 0 96 48 48 0 1 0 0-96zM368 232h112v48H368z",
  "M32 384h80v48H32zM160 360a48 48 0 1 0 0 96 48 48 0 1 0 0-96zM208 384h272v48H208z",
]);
export const List = createIcon("List", "0 0 512 512", [
  "M32 88a40 40 0 1 1 80 0 40 40 0 1 1-80 0zM160 64h320v48H160zM32 256a40 40 0 1 1 80 0 40 40 0 1 1-80 0zM160 232h320v48H160zM32 424a40 40 0 1 1 80 0 40 40 0 1 1-80 0zM160 400h320v48H160z",
]);
/** Points down (towards the south): rotated by the METAR wind direction it shows where the wind blows. */
export const WindArrow = createIcon("WindArrow", "0 0 384 512", [
  "M192 480 32 304h112V32h96v272h112z",
]);
/** A runway seen from above, threshold bars at each end. */
export const RunwayIcon = createIcon("RunwayIcon", "0 0 512 512", [
  "M200 16h112l40 480H160zM240 64v48h32V64zm0 112v64h32v-64zm0 128v64h32v-64zm0 128v32h32v-32z",
]);
/** A keyboard with a space bar, for the shortcuts sheet. */
export const KeyboardIcon = createIcon("KeyboardIcon", "0 0 576 512", [
  "M64 64C28.7 64 0 92.7 0 128L0 384c0 35.3 28.7 64 64 64l448 0c35.3 0 64-28.7 64-64l0-256c0-35.3-28.7-64-64-64L64 64zm16 64l32 0c8.8 0 16 7.2 16 16l0 32c0 8.8-7.2 16-16 16l-32 0c-8.8 0-16-7.2-16-16l0-32c0-8.8 7.2-16 16-16zm96 0l32 0c8.8 0 16 7.2 16 16l0 32c0 8.8-7.2 16-16 16l-32 0c-8.8 0-16-7.2-16-16l0-32c0-8.8 7.2-16 16-16zm96 0l32 0c8.8 0 16 7.2 16 16l0 32c0 8.8-7.2 16-16 16l-32 0c-8.8 0-16-7.2-16-16l0-32c0-8.8 7.2-16 16-16zm96 0l32 0c8.8 0 16 7.2 16 16l0 32c0 8.8-7.2 16-16 16l-32 0c-8.8 0-16-7.2-16-16l0-32c0-8.8 7.2-16 16-16zm96 0l32 0c8.8 0 16 7.2 16 16l0 32c0 8.8-7.2 16-16 16l-32 0c-8.8 0-16-7.2-16-16l0-32c0-8.8 7.2-16 16-16zM64 240c0-8.8 7.2-16 16-16l32 0c8.8 0 16 7.2 16 16l0 32c0 8.8-7.2 16-16 16l-32 0c-8.8 0-16-7.2-16-16l0-32zm384-16l32 0c8.8 0 16 7.2 16 16l0 32c0 8.8-7.2 16-16 16l-32 0c-8.8 0-16-7.2-16-16l0-32c0-8.8 7.2-16 16-16zM160 336c0-8.8 7.2-16 16-16l224 0c8.8 0 16 7.2 16 16l0 32c0 8.8-7.2 16-16 16l-224 0c-8.8 0-16-7.2-16-16l0-32zm16-112l32 0c8.8 0 16 7.2 16 16l0 32c0 8.8-7.2 16-16 16l-32 0c-8.8 0-16-7.2-16-16l0-32c0-8.8 7.2-16 16-16zm96 0l32 0c8.8 0 16 7.2 16 16l0 32c0 8.8-7.2 16-16 16l-32 0c-8.8 0-16-7.2-16-16l0-32c0-8.8 7.2-16 16-16zm96 0l32 0c8.8 0 16 7.2 16 16l0 32c0 8.8-7.2 16-16 16l-32 0c-8.8 0-16-7.2-16-16l0-32c0-8.8 7.2-16 16-16z",
]);
/** A ribbon bookmark: keeps an aircraft on the watchlist. */
export const Bookmark = createIcon("Bookmark", "0 0 384 512", ["M0 48L0 487.7C0 501.1 10.9 512 24.3 512c5 0 9.9-1.5 14-4.4L192 400 345.7 507.6c4.1 2.9 9 4.4 14 4.4 13.4 0 24.3-10.9 24.3-24.3L384 48c0-26.5-21.5-48-48-48L48 0C21.5 0 0 21.5 0 48z"]);
/** A cloud with rain below it. */
export const CloudRain = createIcon("CloudRain", "0 0 512 512", [
  "M128 320a112 112 0 0 1-11-223A144 144 0 0 1 390 129a96 96 0 0 1-6 191z",
  "M150 360h44l-36 120h-44zM250 360h44l-36 120h-44zM350 360h44l-36 120h-44z",
]);
/** Cards of different heights. */
export const WidgetsIcon = createIcon("WidgetsIcon", "0 0 512 512", [
  "M72 40h136a32 32 0 0 1 32 32v200a32 32 0 0 1-32 32H72a32 32 0 0 1-32-32V72a32 32 0 0 1 32-32z",
  "M304 40h136a32 32 0 0 1 32 32v72a32 32 0 0 1-32 32H304a32 32 0 0 1-32-32V72a32 32 0 0 1 32-32z",
  "M304 208h136a32 32 0 0 1 32 32v200a32 32 0 0 1-32 32H304a32 32 0 0 1-32-32V240a32 32 0 0 1 32-32z",
  "M72 336h136a32 32 0 0 1 32 32v72a32 32 0 0 1-32 32H72a32 32 0 0 1-32-32v-72a32 32 0 0 1 32-32z",
]);
