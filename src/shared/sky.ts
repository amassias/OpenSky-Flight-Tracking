export type SkyKind = "clear" | "night" | "partly" | "cloudy" | "fog" | "rain" | "snow" | "storm";

/** What the sky looks like, from a METAR's weather group and its thickest cloud layer. Null when the report gives neither. */
export function skyKind(weather: string | null | undefined, cover: string | null | undefined, night = false): SkyKind | null {
  const group = (weather ?? "").toUpperCase();
  if (group.includes("TS")) return "storm";
  if (/SN|SG|PL|GS|IC/.test(group)) return "snow";
  if (/RA|DZ|SH|GR|UP/.test(group)) return "rain";
  if (/FG|BR|HZ/.test(group)) return "fog";
  if (/OV[CX]|BKN/.test(cover ?? "")) return "cloudy";
  if (/SCT|FEW/.test(cover ?? "")) return "partly";
  if (/CAVOK|CLR|SKC|NSC|NCD/.test(cover ?? "")) return night ? "night" : "clear";
  return null;
}

/** Whether the sun is below the horizon, to within a few minutes. */
export function isNight(latitude: number, longitude: number, at = Date.now()): boolean {
  const RAD = Math.PI / 180;
  const days = at / 86_400_000;
  // 1970 began on a 1 January; the southern solstice falls about ten days before it.
  const declination = -23.44 * RAD * Math.cos((2 * Math.PI * ((days + 10) % 365.2422)) / 365.2422);
  const hourAngle = ((days % 1) * 360 + longitude - 180) * RAD;
  return Math.sin(latitude * RAD) * Math.sin(declination) + Math.cos(latitude * RAD) * Math.cos(declination) * Math.cos(hourAngle) < Math.sin(-0.833 * RAD);
}

export interface SkyShape { d: string; color: string; /** Drawn as a line of this width instead of filled. */ line?: number }

const SUN = "#ffcc00", CLOUD = "#d1d1d6", WATER = "#64b5ff", MOON = "#e5e5ea";
const cloud = (y: number): SkyShape => ({ color: CLOUD, d: `M7 ${18 + y}a4 4 0 0 1-.4-7.98A5.6 5.6 0 0 1 17.4 ${9.2 + y}A4.5 4.5 0 0 1 17 ${18 + y}Z` });
const drops = (color: string, d: string): SkyShape => ({ color, line: 1.8, d });

/** Shapes in a 24 by 24 box, drawn in order. Used by the panels and by the map. */
export const SKY_SHAPES: Record<SkyKind, readonly SkyShape[]> = {
  clear: [{ color: SUN, d: "M12 7a5 5 0 1 0 0 10 5 5 0 0 0 0-10Z" }, { color: SUN, line: 1.8, d: "M12 2v2M12 20v2M2 12h2M20 12h2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" }],
  night: [{ color: MOON, d: "M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5Z" }],
  partly: [{ color: SUN, d: "M8.5 4a4.5 4.5 0 1 0 0 9 4.5 4.5 0 0 0 0-9Z" }, cloud(1.5)],
  cloudy: [cloud(0)],
  fog: [cloud(-4), drops(CLOUD, "M5 17.5h14M7 21h10")],
  rain: [cloud(-4), drops(WATER, "M8.5 17l-1.2 3.4M12.6 17l-1.2 3.4M16.7 17l-1.2 3.4")],
  snow: [cloud(-4), drops("#ffffff", "M8 17.6v.01M12 20.6v.01M16 17.6v.01M8 21v.01M16 21v.01")],
  storm: [cloud(-4), { color: SUN, d: "M12.8 14.5 8.8 19h2.6l-1 3.5 4.3-4.8h-2.6l1.1-3.2Z" }],
};
