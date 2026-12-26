import type { Flight } from "../../shared/types";
import { positionAge } from "../flights/flightTelemetry";
import { normalize } from "./places";

export function recentPosition(flight: Flight) {
  const age = positionAge(flight, Date.now() / 1000);
  return age !== null && age <= 60 && Number.isFinite(flight.latitude) && Number.isFinite(flight.longitude);
}

export const references = {
  nasa: ["NASA", "https://www.nasa.gov/aeronautics/aeronautics-stem/bga/winglets/"],
  faa: ["FAA", "https://www.faa.gov/contrails"],
  awc: ["Aviation Weather Center", "https://aviationweather.gov/help/data/"],
  techo: ["OCIC", "https://www.ocic.com.kh/projects/techo-international-airport"],
} as const;

export function explanation(question: string, fr: boolean) {
  const q = normalize(question);
  if (/\bwinglets?\b/.test(q) && /\b(what|why|explain|pourquoi|quoi|sert|servent|explique)\b/.test(q)) {
    return {
      source: "nasa" as const,
      answer: fr ? "Un winglet est une petite surface en bout d’aile, souvent relevée. Il modifie l’écoulement de l’air pour réduire la traînée induite par la portance, ce qui peut diminuer la consommation."
        : "A winglet is a small surface at the wingtip, often angled upwards. It changes the airflow to reduce lift-induced drag, which can save fuel.",
    };
  }
  if (/\b(passagers?|passengers?|people)\b/.test(q) && /\b(a bord|on board|aboard|onboard)\b/.test(q)) {
    return { answer: fr ? "Je n’ai pas accès au nombre réel de passagers à bord." : "I don’t have the actual passenger count on board." };
  }
  if (/\b(contrails?|trainees? (blanches?|de condensation)|condensation trails?)\b/.test(q)) {
    return {
      source: "faa" as const,
      answer: fr
        ? "En altitude, la vapeur d’eau des gaz d’échappement se condense puis gèle dans l’air froid. Les cristaux de glace forment une traînée blanche qui persiste si l’air est assez humide."
        : "Water vapour in engine exhaust condenses and freezes in cold air at altitude. The ice crystals form a white trail that can persist in humid air.",
    };
  }
  if (/\bmetar\b/.test(q) && /\btaf\b/.test(q) && /difference|distingu|versus|\bvs\b/.test(q)) {
    return {
      source: "awc" as const,
      answer: fr ? "Le METAR décrit les conditions observées à l’aérodrome à une heure donnée. Le TAF prévoit leur évolution sur une période précisée."
        : "A METAR reports observed conditions at an airfield at a specific time. A TAF forecasts conditions over a stated period.",
    };
  }
}
