import { OPERATORS } from "./criteria";
import { altimetry, definition, termSources } from "./terms";
import type { Flight } from "../../shared/types";
import { positionAge } from "../flights/flightTelemetry";
import { normalize } from "./places";

/** `asOf`: judged at the time of a reading rather than now. */
export function recentPosition(flight: Flight, asOf = Date.now() / 1000) {
  const age = positionAge(flight, asOf);
  return age !== null && age <= 60 && Number.isFinite(flight.latitude) && Number.isFinite(flight.longitude);
}

export const references = {
  ...termSources,
  nas: ["FAA NAS", "https://nasstatus.faa.gov/"],
  operatorIndex: ["SkyTrace", "https://github.com/amassias/OpenSky-Flight-Tracking/blob/fff1ad7/src/features/jet/operators.json"],
  lift: ["NASA", "https://www.nasa.gov/aeronautics/aeronautics-stem/bga/equal-transit-theory-interactive/"],
  airspeed: ["FAA", "https://www.faa.gov/Air_Traffic/publications/media/AIM_Basic_w_Chg_1_dtd_8-7-25.pdf#page=760"],
  wake: ["FAA", "https://www.faa.gov/air_traffic/publications/aim_html/chap7_section_4.html"],
  flaps: ["NASA", "https://www.grc.nasa.gov/www/k-12/airplane/aflap.html"],
  roc: ["Stratolaunch", "https://www.stratolaunch.com/vehicles/roc/"],
  nasa: ["NASA", "https://www.nasa.gov/aeronautics/aeronautics-stem/bga/winglets/"],
  faa: ["FAA", "https://www.faa.gov/contrails"],
  airbus: ["Airbus", "https://www.airbus.com/en/products-services/commercial-aircraft/passenger-aircraft/a320-family"],
  awc: ["Aviation Weather Center", "https://aviationweather.gov/help/data/"],
  accidents: ["IATA", "https://www.iata.org/en/pressroom/2025-releases/2025-02-26-01/"],
  techo: ["OCIC", "https://www.ocic.com.kh/projects/techo-international-airport"],
} as const;

export function explanation(question: string, fr: boolean) {
  const q = normalize(question).replace(/[?.!]+$/, "").trim();
  if (/\b(?:sauf|hormis|exclure|except|excluding|exclude)\b/.test(q) && /\b(?:montre|trouve|affiche|filtre|avions?|vols?|departs?|flights?|show|find|filter|exclude)\b/.test(q)) {
    return {answer:fr ? "Je ne peux pas garantir cette exclusion. Je garde les filtres actuels." : "I can’t verify this exclusion. I’ll keep the current filters."};
  }
  const company = q.match(/^(?:what is the icao (?:designator|code) (?:of|for)|origine de la compagnie|c'est quelle compagnie|quelle compagnie utilise le code|which airline uses|what airline uses the code|which country is|code oaci de la compagnie) (.+?)(?: based in)?$/)?.[1];
  if (company) {
    const matches = Object.entries(OPERATORS).filter(([id,[,name]]) => id.toLowerCase()===company || normalize(name)===company);
    if (matches.length===1) {
      const [id,[country,name]] = matches[0];
      const region = new Intl.DisplayNames([fr?"fr":"en"],{type:"region"}).of(country);
      return {source:"operatorIndex" as const, answer:`${name}, ${region}. ${fr?"OACI":"ICAO"} ${id}.`};
    }
  }
  const term = definition(q,fr) ?? altimetry(q,fr);
  if (term) return term;
  if (/\b(?:vols?|avions?|appareils?|flights?|planes?|aircraft|freighters?)\b/.test(q)
      && /\bcrossing (?:the )?(?:atlantic|pacific)\b|\b(?:survol\w*|au[- ]dessus (?:de |du |des |d')|(?:crossing|over|above) )(?!(?:fl|niveau|flight level|niveau de vol) ?\d|(?:me|moi|my|ma|the|un|une|an?)\b)[a-z]/.test(q)
      && !/\b(?:pourquoi|why|how|explain|comment|winds?|meteo|weather)\b/.test(q)) {
    return {answer:fr ? "Je ne peux pas confirmer un survol de cette zone avec les positions disponibles. Je peux rechercher un départ ou une arrivée si tu précises un aéroport."
      : "I can’t verify an overflight of that area from the available positions. I can check departures or arrivals for a specific airport."};
  }
  if (/^(?:is every (?:airplane|plane|aircraft) worldwide on this map|est-ce que tous les avions du monde sont sur (?:cette|la) carte|combien d'avions exactement sur terre)\b/.test(q)) {
    return { answer: fr ? "SkyTrace affiche des observations issues des flux de suivi disponibles. La couverture varie selon le lieu et l’heure. Ces données ne permettent pas de compter tous les avions dans le monde."
      : "SkyTrace displays observations from the available tracking feeds. Coverage varies with location and time, so those feeds cannot count every aircraft worldwide." };
  }
  if (/^(?:ne (?:deplace|centre|zoome|passe|mets|change|active|affiche|masque|desactive|ouvre|filtre)\b.+\bpas\b|(?:do not|don't) (?:move|zoom|center|switch|turn|use|enable|disable|open|filter|show|hide)\b)/.test(q)) {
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
  if (/\b(?:how (?:does|do|can) (?:an? |the )?(?:aircraft|airplane|plane|airplanes|planes)s? (?:fly|stay (?:in the air|up|airborne))|comment (?:un avion|les avions|l'avion)(?: fait-il| font-ils)? (?:vole|volent|tient|tiennent|reste|restent|pour voler)|pourquoi (?:un avion|les avions) (?:vole|volent|ne tombe))/.test(q)) {
    return {
      source: "lift" as const,
      answer: fr ? "Les moteurs poussent l’avion vers l’avant. À cette vitesse, les ailes dévient l’air vers le bas et l’air les pousse vers le haut : c’est la portance. En croisière, elle équilibre le poids de l’avion, et la poussée équilibre la traînée."
        : "The engines push the aircraft forward. At that speed the wings deflect air downwards, and the air pushes them up: this is lift. In cruise, lift balances the aircraft’s weight and thrust balances drag.",
    };
  }
  if (/\b(?:cabin|cabine|avions?|planes?|aircraft|flights?|vols?)\b/.test(q) && /\b(?:air|humidite|humidity)\b/.test(q) && /\b(?:dry|sec|seche|humidity|humidite)\b/.test(q) && /\b(?:why|pourquoi|how|comment|explain|explique)\b/.test(q)) {
    return { answer: fr ? "L’air de la cabine vient en grande partie de l’extérieur. En altitude, cet air est très froid et ne contient presque pas de vapeur d’eau. Une fois réchauffé, il devient très sec. Les passagers n’y ajoutent qu’un peu d’humidité."
      : "Much of the cabin air comes from outside. At cruise altitude that air is very cold and holds almost no water vapour, so it is very dry once warmed. Passengers add only a little moisture." };
  }
  if (/^(?:is (?:flying|air travel|it) safe(?: to fly)?|how safe is (?:flying|air travel|it to fly)|(?:est-ce que )?(?:prendre l'avion|l'avion|voler)(?: est)?(?:[- ]ce| est-ce| est-il)? (?:est )?(?:dangereux|sur|risque)|est-ce (?:dangereux|risque|sur) de (?:voler|prendre l'avion))$/.test(q)) {
    return {
      source: "accidents" as const,
      answer: fr ? "L’avion est un moyen de transport très sûr. L’IATA a compté en 2024 un accident pour 880 000 vols, tous types d’accidents confondus."
        : "Flying is a very safe way to travel. IATA counted one accident per 880,000 flights in 2024, across all kinds of accidents.",
    };
  }
  if (/\ba ?320\b/.test(q) && /\ba ?321\b/.test(q) && /\b(?:difference|distingu\w*|versus|vs|compare\w*)\b/.test(q)) {
    return { source: "airbus" as const, answer: fr ? "Ils appartiennent à la même famille et ont le même cockpit. L’A321 a un fuselage plus long, 44,5 m contre 37,6 m pour l’A320, et emporte donc plus de passagers."
      : "They belong to the same family and share a cockpit. The A321 has a longer fuselage, 44.5 m against 37.6 m for the A320, so it carries more passengers." };
  }
  if (/\bwinglets?\b/.test(q) && /\b(what|why|explain|pourquoi|quoi|sert|servent|explique)\b/.test(q)) {
    return {
      source: "nasa" as const,
      answer: fr ? "Un winglet est une petite surface en bout d’aile, souvent relevée. Il modifie l’écoulement de l’air pour réduire la traînée induite par la portance, ce qui peut diminuer la consommation."
        : "A winglet is a small surface at the wingtip, often angled upwards. It changes the airflow to reduce lift-induced drag, which can save fuel.",
    };
  }
  if (/\b(?:pilote|pilot|captain|commandant)\b/.test(q) && /\b(?:qui est|who is|who's|nom|name)\b/.test(q)) {
    return { answer: fr ? "Je n’ai pas accès au nom de l’équipage : les données de suivi ne le donnent pas." : "I don’t have the crew’s names: tracking data does not carry them." };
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
  if (/^(?:(?:quel(?:le)? est |what(?:'s| is) )?(?:(?:le|la|the) )?)(?:point de rosee|dew ?point)\b/.test(q)) return "dewpointC";
  if (/^(?:quel(?:le)? est (?:le|la)|what(?:'s| is) the) (?:pression|qnh|pressure)\b/.test(q)) return "qnhHpa";
}
