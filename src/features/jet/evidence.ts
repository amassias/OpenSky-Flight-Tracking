import type { Flight } from "../../shared/types";
import { positionAge } from "../flights/flightTelemetry";
import { normalize } from "./places";

export function recentPosition(flight: Flight) {
  const age = positionAge(flight, Date.now() / 1000);
  return age !== null && age <= 60 && Number.isFinite(flight.latitude) && Number.isFinite(flight.longitude);
}

export const references = {
  lift: ["NASA", "https://www.nasa.gov/aeronautics/aeronautics-stem/bga/equal-transit-theory-interactive/"],
  airspeed: ["FAA", "https://www.faa.gov/Air_Traffic/publications/media/AIM_Basic_w_Chg_1_dtd_8-7-25.pdf#page=760"],
  wake: ["FAA", "https://www.faa.gov/air_traffic/publications/aim_html/chap7_section_4.html"],
  flaps: ["NASA", "https://www.grc.nasa.gov/www/k-12/airplane/aflap.html"],
  roc: ["Stratolaunch", "https://www.stratolaunch.com/vehicles/roc/"],
  nasa: ["NASA", "https://www.nasa.gov/aeronautics/aeronautics-stem/bga/winglets/"],
  faa: ["FAA", "https://www.faa.gov/contrails"],
  awc: ["Aviation Weather Center", "https://aviationweather.gov/help/data/"],
  techo: ["OCIC", "https://www.ocic.com.kh/projects/techo-international-airport"],
} as const;

export function explanation(question: string, fr: boolean) {
  const q = normalize(question).replace(/[?.!]+$/, "").trim();
  if (/^(?:is every (?:airplane|plane|aircraft) worldwide on this map|est-ce que tous les avions du monde sont sur (?:cette|la) carte|combien d'avions exactement sur terre)\b/.test(q)) {
    return { answer: fr ? "SkyTrace affiche des observations issues des flux de suivi disponibles. La couverture varie selon le lieu et l’heure. Ces données ne permettent pas de compter tous les avions dans le monde."
      : "SkyTrace displays observations from the available tracking feeds. Coverage varies with location and time, so those feeds cannot count every aircraft worldwide." };
  }
  if (/^(?:ne (?:passe|mets|change|active|affiche|masque|desactive|ouvre|filtre)\b.+\bpas\b|(?:do not|don't) (?:switch|turn|use|enable|disable|open|filter|show|hide)\b)/.test(q)) {
    return { answer: fr ? "D’accord, je garde l’affichage actuel." : "Okay, I’ll keep the current view." };
  }
  if (/^(?:comment (?:activer|mettre|passer en)|how (?:do i|to) (?:enable|turn on|switch to))\b.*\b(?:mode sombre|theme sombre|dark mode|dark theme)\b/.test(q)) {
    return { answer: fr ? "Dans la barre du haut, clique sur l’icône de lune pour passer à la carte sombre. Le raccourci T bascule aussi le thème."
      : "Click the moon icon in the top bar to switch to the dark map. The T shortcut also toggles the theme." };
  }
  if (/^(?:quel est le plus (?:gros|grand) avion (?:du|dans le) monde|what is the (?:biggest|largest) (?:plane|aircraft) in the world)[?.!]*$/.test(q)) {
    return {
      source: "roc" as const,
      answer: fr ? "Par envergure, le plus grand avion à voilure fixe est le Stratolaunch Roc, avec environ 117 mètres. Un classement par masse, longueur ou capacité donnerait un autre résultat."
        : "By wingspan, the largest fixed-wing aircraft is Stratolaunch Roc, at 385 feet (about 117 metres). Rankings depend on whether you measure wingspan, weight, length or capacity.",
    };
  }
  if (/^(?:comment une aile produit-elle de la portance|how (?:does|do) (?:a wing|wings) (?:produce|generate|create) lift)\b/.test(q)) {
    return {
      source: "lift" as const,
      answer: fr ? "La forme et l’incidence de l’aile dévient l’air vers le bas. La répartition des pressions sur l’aile produit une force vers le haut. Les écoulements au-dessus et au-dessous de l’aile peuvent atteindre le bord de fuite à des instants différents."
        : "The wing’s shape and angle of attack deflect air downwards. The pressure distribution over the wing produces an upward force. Air travelling above and below the wing can reach the trailing edge at different times.",
    };
  }
  if (/\bias\b/.test(q) && /\b(?:ground speed|groundspeed|vitesse sol)\b/.test(q) && /\b(?:difference|distingu|versus|vs)\b/.test(q)) {
    return {
      source: "airspeed" as const,
      answer: fr ? "L’IAS est la vitesse indiquée par l’instrument à partir des pressions mesurées. La vitesse vraie, ou TAS, décrit le déplacement par rapport à l’air. En tenant compte du vent, on obtient la vitesse de déplacement par rapport au sol."
        : "IAS is the speed shown by the airspeed indicator from measured pressures. True airspeed (TAS) is speed relative to the air. Ground speed is speed relative to the ground and depends on both true airspeed and wind.",
    };
  }
  if (/^(?:what is wake turbulence|qu'est-ce que la turbulence de sillage|c'est quoi la turbulence de sillage)\b/.test(q)) {
    return {
      source: "wake" as const,
      answer: fr ? "La turbulence de sillage est le mouvement d’air laissé derrière un avion qui produit de la portance. Elle comprend deux tourbillons qui tournent en sens opposés."
        : "Wake turbulence is air disturbed by an aircraft generating lift. Two counter-rotating vortices trail behind the aircraft.",
    };
  }
  if (/^(?:a quoi servent les volets|what (?:are|do) (?:wing )?flaps)\b/.test(q)) {
    return {
      source: "flaps" as const,
      answer: fr ? "Les volets modifient la forme de l’aile pour augmenter la portance à faible vitesse. Ils augmentent aussi la traînée, ce qui aide à contrôler la vitesse en approche."
        : "Flaps change the wing shape to increase lift at low speed. They also add drag, which helps control speed on approach.",
    };
  }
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

export function weatherMeasurement(question: string) {
  const q = normalize(question);
  if (/^(?:quel(?:le)? est (?:le|la)|what(?:'s| is) the) (?:point de rosee|dew point)\b/.test(q)) return "dewpointC";
  if (/^(?:quel(?:le)? est (?:le|la)|what(?:'s| is) the) (?:pression|qnh|pressure)\b/.test(q)) return "qnhHpa";
}
