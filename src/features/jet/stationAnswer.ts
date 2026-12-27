import type { buildContext } from "./context";
import { normalize } from "./places";

type Station = NonNullable<ReturnType<typeof buildContext>["airport"]>;
type Data = {
  code?: string;
  runwayDetails?: { ends: (string | undefined | null)[]; lengthFt?: number | null }[];
  weather?: Partial<NonNullable<Station["weather"]>>;
};

/** Report only the fields available in the same station record supplied to the model. */
export function stationAnswer(question: string, fr: boolean, airport: Data) {
  const q = normalize(question);
  if (/\b(?:runways?|pistes?)\b/.test(q)) {
    if (!/\b(?:length|longueur|how long)\b/.test(q)) return;
    const lengths = airport.runwayDetails?.filter((r) => r.lengthFt && r.ends.length).map((r) => r.ends.join("/") + " " + r.lengthFt + " ft");
    if (lengths?.length) return [airport.code, ...lengths, "OurAirports"].filter(Boolean).join(", ");
    return;
  }
  const w = airport.weather;
  if (!w) return;
  const station = w.station || airport.code;
  const time = w.observedUnix ? new Date(w.observedUnix * 1000).toISOString().slice(0, 16).replace("T", " ") + " UTC" : undefined;
  const source = [station, time, w.source].filter(Boolean).join(", ");
  if (/\b(?:taf|forecast|previsions?|demain|tomorrow)\b/.test(q)) {
    return w.rawTaf ? [station, w.rawTaf, w.source].filter(Boolean).join("\n") : undefined;
  }
  if (/\b(?:why|pourquoi|delay|retard|will|could|safe|danger|cause)\w*/.test(q)) return;
  const facts: string[] = [];
  if (/how old|quel age|depuis combien/.test(q) && w.minutesAgo != null) facts.push(w.minutesAgo + " min");
  if (w.temperatureC != null) facts.push(w.temperatureC + " °C");
  if (w.windKt != null) {
    const direction = w.variableWind ? "VRB " : w.windDeg != null ? w.windDeg + "° " : "";
    facts.push((fr ? "Vent " : "Wind ") + direction + w.windKt + " kt");
  }
  if (w.gustKt != null) facts.push((fr ? "Rafales " : "Gusts ") + w.gustKt + " kt");
  else if (/rafale|gust/.test(q)) facts.push(fr ? "Rafales non renseignées" : "Gusts not reported");
  if (w.visibilityM != null) facts.push((fr ? "Visibilité " : "Visibility ") + (w.visibilityAtLeast ? "≥ " : "") + w.visibilityM + " m");
  if (w.qnhHpa != null) {
    const inches = /inches|inhg|pouces/.test(q);
    facts.push("QNH " + (inches ? (w.qnhHpa / 33.8638866667).toFixed(2) + " inHg" : w.qnhHpa + " hPa"));
  }
  if (w.sky) facts.push(w.sky);
  if (w.rawMetar) facts.push(w.rawMetar);
  if (!facts.length) return;
  return [source, ...facts].filter(Boolean).join("\n");
}
