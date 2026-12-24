import type { Map as GlMap } from "maplibre-gl";
import { SKY_SHAPES, type SkyKind } from "../../shared/sky";
import { barbParts } from "./weatherData";

const RATIO = 2;

function addIcon(map: GlMap, name: string, size: number, draw: (context: CanvasRenderingContext2D) => void) {
  if (map.hasImage(name)) return;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size * RATIO;
  const context = canvas.getContext("2d");
  if (!context) return;
  context.scale(RATIO, RATIO);
  context.lineCap = context.lineJoin = "round";
  draw(context);
  map.addImage(name, context.getImageData(0, 0, canvas.width, canvas.height), { pixelRatio: RATIO });
}

/** Light strokes with a dark edge, readable on the light and the dark map. */
function outlined(context: CanvasRenderingContext2D, path: Path2D, fill: string | null) {
  context.strokeStyle = "rgba(11, 11, 12, 0.85)";
  context.lineWidth = 3.6;
  context.stroke(path);
  if (fill) { context.fillStyle = fill; context.fill(path); }
  context.strokeStyle = "#f5f5f7";
  context.lineWidth = 1.5;
  context.stroke(path);
}

/** Image of a barb for wind from the north, turned by the layer. Feathers change side south of the equator. */
export function barbIcon(map: GlMap, speed: number, south: boolean): string {
  const { knots, pennants, full, half } = barbParts(speed);
  const name = `weather-barb-${knots}${south && knots >= 5 ? "-s" : ""}`;
  addIcon(map, name, 64, (context) => {
    context.translate(32, 32);
    if (south) context.scale(-1, 1);
    const lines = new Path2D(), flags = new Path2D();
    if (knots < 5) { lines.arc(0, 0, 4, 0, 2 * Math.PI); outlined(context, lines, null); return; }
    lines.moveTo(0, 0);
    lines.lineTo(0, -28);
    let y = -28;
    for (let index = 0; index < pennants; index += 1, y += 7) { flags.moveTo(0, y); flags.lineTo(11, y); flags.lineTo(0, y + 6); flags.closePath(); }
    for (let index = 0; index < full; index += 1, y += 4) { lines.moveTo(0, y); lines.lineTo(11, y - 4); }
    if (half) {
      // A lone half barb sits below the end of the shaft, so it is not taken for a full one.
      if (!pennants && !full) y += 4;
      lines.moveTo(0, y); lines.lineTo(6, y - 2.2);
    }
    outlined(context, lines, null);
    if (pennants) outlined(context, flags, "#f5f5f7");
  });
  return name;
}

export function volcanoIcon(map: GlMap): string {
  addIcon(map, "weather-volcano", 24, (context) => {
    const cone = new Path2D("M4 20 L9.5 9 H14.5 L20 20 Z");
    outlined(context, cone, "#bf5af2");
    outlined(context, new Path2D("M12 6 V3 M8.5 6.5 L7 4 M15.5 6.5 L17 4"), null);
  });
  return "weather-volcano";
}

export function skyIcon(map: GlMap, kind: SkyKind): string {
  const name = `weather-sky-${kind}`;
  addIcon(map, name, 28, (context) => {
    context.translate(2, 2);
    const shapes = SKY_SHAPES[kind].map((shape) => ({ ...shape, path: new Path2D(shape.d) }));
    // One dark edge around the whole symbol, under every colour.
    context.strokeStyle = "rgba(11, 11, 12, 0.8)";
    for (const { path, line = 0 } of shapes) { context.lineWidth = line + 2.6; context.stroke(path); }
    for (const { path, color, line } of shapes) {
      if (line) { context.strokeStyle = color; context.lineWidth = line; context.stroke(path); } else { context.fillStyle = color; context.fill(path); }
    }
  });
  return name;
}
