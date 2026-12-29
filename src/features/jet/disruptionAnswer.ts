import type { DisruptionReport } from "../../shared/types";
import { normalize } from "./places";
import { faaRows } from "../widgets/disruptionData";

// Empty string requests the whole feed. Undefined leaves unrelated questions alone.
export function disruptionQuery(question: string) {
  const text = normalize(question).replace(/[?.!]+$/, "").trim();
  const match = text.match(/^(?:(?:show|list|what are|montre|affiche|quelles sont) (?:me |moi )?(?:les |the )?)?(?:(?:airport |us airport )?disruptions?|perturbations?(?: aeroportuaires)?|alertes faa|faa alerts?)(?: (?:at |in |a |de |pour |for )?(.+))?$/);
  if (!match) return undefined;
  const scope = (match[1] ?? "")
    .replace(/^(?:at|in|a|de|pour|for)\s+/, "")
    .replace(/^(?:the |l'|la |le )?(?:airport |aeroport )/, "")
    .replace(/^(?:at|in|a|de|pour|for)\s+/, "")
    .replace(/\s+(?:airport|aeroport)$/, "")
    .replace(/\s+(?:today|now|aujourd'hui)$/, "").trim();
  return /^(?:today|now|aujourd'hui|us|the us|usa|united states|etats-unis|aux etats-unis)$/.test(scope) ? "" : scope;
}

export function disruptionAnswer(report: DisruptionReport | undefined, place: string, fr: boolean, now = Date.now()) {
  const stamp = Date.parse(report?.updated ?? "");
  if (!report?.available || !Array.isArray(report.items) || !Number.isFinite(stamp))
    return fr ? "Bulletin FAA indisponible ou non daté." : "FAA report unavailable or undated.";
  const title = (fr ? "FAA · États-Unis" : "FAA · US") + " · " + new Date(stamp).toISOString().slice(0, 16).replace("T", " ") + " UTC";
  if (now - stamp > 900000 || stamp - now > 120000)
    return title + (fr ? ". Date du bulletin hors de la période de validité." : ". The report is out of date or its timestamp is invalid.");
  const rows = report.items.filter(({ code, airport }) => !place ||
    [code, airport?.icao, airport?.iata, airport?.city, airport?.name].some(value => value && normalize(value) === place));
  if (place && !rows.length) return title + (fr
    ? ". Aucune correspondance vérifiée pour ce lieu. La couverture du bulletin se limite aux alertes FAA aux États-Unis."
    : ". No verified match for this location. This report covers US FAA alerts only.");
  if (!rows.length) return title + (fr
    ? ". Aucune alerte correspondante dans ce bulletin. Les autres régions et les retards individuels ne sont pas couverts."
    : ". No matching alert in this report. Other regions and individual delays are not covered.");
  const codes = new Set(rows.slice(0, 5).map(row => row.code));
  const list = faaRows({ ...report, items: rows }, fr)
    .filter(row => codes.has(row.code)).slice(0, 5).map(row => row.code + " · " + row.detail);
  return [title, ...list, ...(rows.length > 5 ? [fr ? `5 aéroports sur ${rows.length}` : `5 of ${rows.length} airports`] : [])].join("\n");
}
