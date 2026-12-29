import type { buildContext } from "./context";
import type { Turn } from "./history";

type Side = { requested: string; unavailable?: unknown; code?: string; weather?: Partial<NonNullable<NonNullable<ReturnType<typeof buildContext>["airport"]>["weather"]>> };

/** Two airports side by side, only with what their own reports say. Undefined: fewer than two reports. */
export function comparisonTable(sides: readonly Side[] | undefined, fr: boolean): Turn["table"] {
  if (sides?.length !== 2 || sides.some((side) => !side.weather)) return;
  const reports = sides.map((side) => side.weather!);
  const row = (label: string, read: (report: (typeof reports)[0]) => string | null | undefined) => {
    const values = reports.map((report) => read(report) || "—");
    return values.some((value) => value !== "—") ? [{ label, values }] : [];
  };
  const km = (metres: number) => (metres / 1000).toLocaleString(fr ? "fr-FR" : "en-US", { maximumFractionDigits: 1 });
  const rows = [
    ...row(fr ? "Température" : "Temperature", (r) => r.temperatureC == null ? null : `${r.temperatureC} °C`),
    ...row(fr ? "Vent" : "Wind", (r) => r.windKt == null ? null : `${r.variableWind ? "VRB " : r.windDeg != null ? `${r.windDeg}° ` : ""}${r.windKt} kt`),
    ...row(fr ? "Rafales" : "Gusts", (r) => r.gustKt == null ? null : `${r.gustKt} kt`),
    ...row(fr ? "Visibilité" : "Visibility", (r) => r.visibilityM == null ? null : `${r.visibilityAtLeast ? "≥ " : ""}${km(r.visibilityM)} km`),
    ...row("QNH", (r) => r.qnhHpa == null ? null : `${r.qnhHpa} hPa`),
    ...row(fr ? "Relevé" : "Observed", (r) => r.observedUnix ? `${new Date(r.observedUnix * 1000).toISOString().slice(11, 16)} UTC` : null),
  ];
  return rows.length ? { columns: sides.map((side) => side.code ?? side.requested), rows } : undefined;
}
