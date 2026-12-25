import type { Airport, Flight, TrackPoint } from "../../shared/types";
import { callsignsForFlightNumber, formatDuration } from "../../shared/utils";
import { positionObservation } from "../flights/flightTelemetry";
import { routeConfirmed } from "./flightCard";
import { airportLabel, normalize } from "./places";

export type Result = {
  text?: string;
  /** Free text for the map filter. */
  query?: string;
  /** ICAO type codes for the map filter. */
  type?: string;
  military?: boolean;
  ground?: boolean;
  reset?: boolean;
  /** An airport to look up, by name or code. */
  place?: string;
  /** The place is only a guess: when nothing matches, the question goes to the model. */
  soft?: boolean;
  flight?: Flight;
  menu?: "Weather" | "Filters" | "Widgets" | "Settings";
};

/** What Jet can read off the screen. */
export interface Screen {
  flight: Flight | null;
  traffic: readonly Flight[];
  fr: boolean;
  path?: readonly TrackPoint[];
  etaSeconds?: number | null;
  airports?: ReadonlyMap<string, Airport>;
}

// Cities whose arrivals can be checked against the visible routes.
const inboundCodes: Record<string, string[]> = {
  paris: ["CDG", "LFPG", "ORY", "LFPO"],
  londres: ["LHR", "EGLL", "LGW", "EGKK"],
  london: ["LHR", "EGLL", "LGW", "EGKK"],
  heathrow: ["LHR", "EGLL"],
  orly: ["ORY", "LFPO"],
  dubai: ["DXB", "OMDB"],
  tokyo: ["HND", "RJTT", "NRT", "RJAA"],
  singapour: ["SIN", "WSSS"],
  singapore: ["SIN", "WSSS"],
};
// The ICAO type codes, or their common start, each family is filed under.
const families: Record<string, string> = {
  a220: "BCS",
  a319: "A319, A19N",
  a320: "A320, A20N",
  a321: "A321, A21N",
  a330: "A33",
  a340: "A34",
  a350: "A35",
  a380: "A388",
  b737: "B73, B37M, B38M, B39M",
  b747: "B74",
  b757: "B75",
  b767: "B76",
  b777: "B77",
  b787: "B78",
};

// A question is only answered from the card when the whole sentence asks about the open flight.
const it = "(?:it|this (?:plane|flight)|the (?:plane|flight))";
const lands = "(?:arrive|atterrit)";
const asks = {
  from: new RegExp(
    `^(?:d'ou (?:(?:il )?vient(?:-t)?(?:[ -]il| cet avion| ce vol| l'avion)?|est[- ]il parti)|il vient (?:d'ou|de quelle ville)|(?:quelle est son )?origine|where(?:'s| is) ${it} (?:coming )?from|where (?:does ${it} come from|did ${it} (?:depart|take off)(?: from)?))$`,
  ),
  to: new RegExp(
    `^(?:il va (?:ou|dans quelle ville)|ou (?:(?:il )?va(?:-t)?(?:[ -]il| cet avion| ce vol| l'avion)?|atterrit[- ]il)|(?:quelle est sa )?destination|where(?:'s| is) ${it} (?:going|headed|flying)|where (?:to|does ${it} (?:go|land)))$`,
  ),
  eta: new RegExp(
    `^(?:il ${lands} (?:quand|a quelle heure|dans combien de temps)|(?:quand|a quelle heure|dans combien de temps) (?:(?:est[- ]ce qu')?il ${lands}|${lands}[- ](?:t[- ])?il)|combien de temps (?:il )?reste(?:[- ]t[- ]il)?|(?:when|what time) (?:does|will) ${it} (?:land|arrive)|how long (?:until|before) (?:${it} lands|landing))$`,
  ),
  speed:
    /^(?:(?:quelle est )?(?:sa |la )?vitesse(?: actuelle| du vol| de l'avion)?(?: en km\/h)?|(?:il va )?(?:a )?quelle vitesse(?: (?:vole|va)[- ]t[- ]il)?|how fast(?: is (?:it|this plane|this flight)(?: going| flying)?)?|(?:what(?:'s| is) )?(?:its |the )?speed(?: in km\/h)?|km\/h)$/,
  altitude:
    /^(?:(?:il est )?(?:a )?quelle (?:est (?:son |l')?)?altitude(?: (?:vole|est)[- ]t?[- ]?il)?|(?:son |l')?altitude|how high(?: is (?:it|this plane|this flight))?|(?:what(?:'s| is) )?(?:its |the )?altitude)$/,
};
const rank =
  /^(?:(?:quel (?:est )?(?:l'|le )?(?:avion|vol)(?: est| va| vole)?(?: actuellement)?|which (?:plane|aircraft|flight) is(?: flying)?|what(?:'s| is)) (?:le |the )?(?:plus (?:rapide|vite|haut)|fastest|highest)(?: (?:plane|aircraft|flight))?(?: (?:ici|here|now|right now|en ce moment|dans cette vue|in view|sur la carte|on the map))?|(?:ouvre|affiche|montre|trouve|cherche|show|open|find)(?:-moi| me)? (?:l'avion |le vol |the )?(?:le plus (?:rapide|haut)|fastest|highest)(?: (?:plane|aircraft|flight))?)$/;

// "va a" and "take me to" always name a place; the others may name a flight, a type or an airline.
const GO = "va (?:a|sur|vers)|aller (?:a|sur|vers)|emmene[- ]moi (?:a|vers)|je veux (?:voir|aller a)|go to|take me to|fly to";
const OPEN = "ouvre|ouvrir|centre|centrer|zoome?|open|focus";
const SHOW = "affiche|afficher|montre|montrer|cherche|chercher|trouve|trouver|filtre|filtrer|show|find|search|filter";
const verb = new RegExp(`^(${GO}|${OPEN}|${SHOW})(?:[- ]moi| me)?(?: (?:sur|on))? `);
const goes = new RegExp(`^(?:${GO})$`);
const opens = new RegExp(`^(?:${GO}|${OPEN})$`);
/** Words that make a sentence a question or name a part of the screen, not something to filter on. */
const NOT_A_FILTER =
  /\b(?:how|why|what|which|comment|pourquoi|quel(?:le)?s?|combien|infos?|informations?|places?|sieges?|seats?|sa|son|ses|its|trajectoires?|traces?|routes?|alertes?|alerts?|graphique|courbe|chart|photos?|blague|joke|meteo|weather|au sol|on the ground)\b/;

// Evenly sample the displayed altitude profile. Do not send the map centre or coordinates.
export function profile(path: readonly TrackPoint[] = []) {
  const valid = path.filter((point) => point[3] != null);
  const size = Math.min(valid.length, 12);
  return Array.from({ length: size }, (_, i) => {
    const point = valid[Math.round((i * (valid.length - 1)) / Math.max(1, size - 1))];
    return [point[0], point[3]!] as const;
  });
}

const named = (item: Flight, airline: string) => normalize(item.airline_name ?? "").includes(airline);
const flies = (traffic: readonly Flight[], airline: string) => traffic.some((item) => named(item, airline));

/** One to three plain words may be a city typed on its own. */
const aPlace = (q: string): Result | null =>
  /^[a-z]{3,}(?:[ '-][a-z]+){0,2}$/.test(q) && !NOT_A_FILTER.test(q) ? { place: q, soft: true } : null;

export function local(input: string, { flight: f, traffic, fr, path, etaSeconds, airports }: Screen): Result | null {
  const q = normalize(input)
    .replace(/[?.!]+$/, "")
    .trim()
    .replace(/^(?:jet[, ]+)?(?:(?:est[- ]ce que )?(?:tu peux|peux[- ]tu|pourrais[- ]tu|can you|could you|please)(?: me | m'| )|s'il te plait,? )?/, "")
    .replace(/,? (?:stp|svp|s'il (?:te|vous) plait|please)$/, "");
  const say = (a: string, b: string) => ({ text: fr ? a : b });
  const number = (n: number) => Math.round(n).toLocaleString(fr ? "fr-FR" : "en-US");
  const said = q.match(verb)?.[1];
  if (/^(?:bonjour|salut|coucou|bonsoir|hello|hi|hey)(?: jet)?$/.test(q))
    return say("Salut ! Demande-moi un vol, un aéroport ou une question d’aviation.", "Hi! Ask me for a flight, an airport or anything about aviation.");
  if (/^(?:merci|thanks|thank you|super|top|parfait|great)(?: (?:beaucoup|jet|a lot))?$/.test(q)) return say("Avec plaisir !", "Any time!");
  if (/^(?:aide|aide[- ]moi|help|tu sais faire quoi|que sais[- ]tu faire|(?:qu'est[- ]ce que )?tu peux faire(?: quoi)?|faire quoi|what can you do|do)$/.test(q))
    return say(
      "Je filtre la carte, j’ouvre un vol ou un aéroport et je réponds sur l’aviation. Essaie « Montre les A380 », « Ouvre Nice » ou « Quel temps fait-il à Lyon ? ».",
      "I filter the map, open a flight or an airport and answer aviation questions. Try “Show A380s”, “Open Nice” or “What’s the weather in Lyon?”.",
    );
  if (
    /^(?:reset(?: filters)?|(?:clear|remove) (?:the )?filters|(?:reinitialise|efface|enleve|retire|supprime) (?:les |tous les )?filtres|tout afficher|show all|(?:affiche|montre|show)(?:[- ]moi| me)? (?:tous les |all (?:the )?)(?:avions|vols|planes|aircraft|flights))$/.test(q)
  )
    return { reset: true };
  if (
    /^(masque|cache|hide|affiche|show)(-moi| me)? (les |the )?((avions|aircraft|planes) (au sol|on the ground)|ground (aircraft|planes|traffic))$/.test(
      q,
    )
  )
    return { ground: /^(masque|cache|hide)/.test(q) };
  if (said) {
    if (/\b(meteo|weather|radar)\b/.test(q)) return { menu: "Weather" };
    if (/\b(filtres|filters)\b/.test(q)) return { menu: "Filters" };
    if (/\bwidgets\b/.test(q)) return { menu: "Widgets" };
    if (/\b(reglages|parametres|settings)\b/.test(q)) return { menu: "Settings" };
    if (/ (?:les |the )?(?:(?:avions |vols )?militaires?|military(?: aircraft| planes| flights)?)$/.test(q)) return { military: true };
  }
  const conversion = q
    .replace(/(\d)[ ,\u00a0\u202f](?=\d{3}\b)/g, "$1")
    .replace("œ", "oe")
    .match(
      /^(?:(?:convertis|convert|combien font|how much is|what is|what's) )?(\d{1,5})\s*(ft|pieds|feet|kt|knots|noeuds|nm)(?: (?:en|in|to) (?:m|metres|meters|km|km\/h))?$/,
    );
  if (conversion) {
    const [, value, unit] = conversion;
    const metric = /ft|pieds|feet/.test(unit)
      ? number(+value * 0.3048) + " m"
      : number(+value * 1.852) + (unit === "nm" ? " km" : " km/h");
    return { text: value + " " + unit + " ≈ " + metric };
  }
  if (rank.test(q)) {
    const high = /haut|highest/.test(q);
    const field = high ? "baro_altitude" : "velocity";
    const best = traffic.reduce<Flight | null>(
      (a, b) => ((b[field] ?? -Infinity) > (a?.[field] ?? -Infinity) ? b : a),
      null,
    );
    if (!best) return say("Je n’ai pas assez de mesures dans cette zone.", "No measurements in this view yet.");
    if (said) return { flight: best };
    const value = number(best[field]! * (high ? 3.28084 : 1.94384)) + (high ? " ft" : " kt");
    return say(
      (best.callsign || best.icao24) + " arrive en tête avec " + value + ".",
      (best.callsign || best.icao24) + " leads at " + value + ".",
    );
  }
  if (/^(?:zoome? (?:in|out|avant|arriere)|dezoome)/.test(q)) return null;
  if ((said && !NOT_A_FILTER.test(q)) || /^[a-z]{1,3}\d{1,4}[a-z]?$/.test(q)) {
    const term = q
      .replace(verb, "")
      .replace(/^(?:tous |all )?(?:les |le |la |l'|the |une? |an? )?(?:vols? |flights? |avions? |planes? |aircraft |sur )*(?:de la |d'|de |des |over |above |au-dessus de )?/, "")
      .replace(/(?:^| )(?:flights?|planes?|aircraft|vols?|avions?)$/, "")
      .trim();
    // "Un vol pour Rome": the airport's own board answers that.
    const bound = term.match(/^(?:vers|pour|to|towards) (.+)$/)?.[1];
    if (bound) return { place: bound };
    const airport = term.match(/^(?:l')?aeroport (?:de |d')?(.+)$|^airport (?:of )?(.+)$|^(.+) airport$/);
    if (airport) return { place: airport[1] ?? airport[2] ?? airport[3] };
    const [subject, around] = term.split(/ (?:pres de|autour de|au-dessus de|a|near|around|at|over) /);
    const code = term.match(/\b(?:([ab]\d{3})|(7[0-8]7)|(b7\d[a-z]|a35k|a[12]\dn|b3[789]m))s?\b/);
    if (code) {
      const name = code[1] ?? (code[2] ? "b" + code[2] : code[3]);
      const type = families[name] ?? name.toUpperCase();
      const inbound = term.match(/(?:arrive(?:nt)? a|arriving (?:at|in)|landing at|to|vers) ([a-z ]+)$/)?.[1];
      if (inbound) {
        const ends = inboundCodes[inbound] ?? [inbound.toUpperCase()];
        const match = traffic.find(
          (item) =>
            type.split(", ").some((start) => item.aircraft_type?.toUpperCase().startsWith(start)) &&
            item.arrival_airport &&
            ends.includes(item.arrival_airport) &&
            routeConfirmed(item) &&
            !item.on_ground,
        );
        if (match) return { flight: match };
        return say(
          "Je ne peux pas confirmer cette arrivée avec les vols visibles. Essaie le tableau des arrivées de l’aéroport.",
          "I can’t confirm that arrival from the visible flights. Try the airport arrivals board.",
        );
      }
      const airline = subject.replace(code[0], "").replace(/^(?:de |d')|\s+$/g, "").trim();
      return {
        type,
        ...(airline && flies(traffic, airline) ? { query: airline } : {}),
        ...(around ? { place: around } : {}),
      };
    }
    if (goes.test(said ?? "")) return term ? { place: term } : null;
    if (around) return subject ? { query: subject, place: around } : { place: around };
    if (/(?:^| )(?:over|above|au-dessus de) /.test(q)) return { place: term };
    const ids = [term, ...callsignsForFlightNumber(term)];
    const flight = traffic.find((item) =>
      [item.callsign, item.registration, item.icao24].some((x) => x && ids.includes(normalize(x))),
    );
    if (flight) return { flight };
    if (said && /^[a-z0-9' -]{2,32}$/.test(term)) {
      // "Ouvre Lyon" means a place; "cherche Air France" means a filter.
      if (opens.test(said) && !/\d/.test(term))
        return / (the|la|le|les|ma|mon|my|une?|a) /.test(q) ? null : { place: term };
      return { query: term };
    }
  }
  if (
    /^(?:(?:c'est quoi|ca veut dire quoi|que veut dire|qu'est[- ]ce que(?: le| la)?|explique(?:-moi)?|explain|what (?:is|are|does|do)) )?(?:(?:le|la|les) )?(?:mvfr|vfr|ifr|lifr)(?:(?:[ ,/]+| et | and )(?:mvfr|vfr|ifr|lifr))*(?: mean| veut dire)?$/.test(
      q,
    )
  )
    return say(
      "Ces codes résument la visibilité et la hauteur du plafond nuageux. De la meilleure visibilité aux conditions les plus limitées, on passe de VFR à MVFR, puis IFR et LIFR.",
      "These codes describe visibility and cloud ceiling. From least to most restrictive they go VFR, MVFR, IFR and LIFR.",
    );
  if (/^(?:(?:c'est quoi|qu'est[- ]ce qu'|explique(?:[- ]moi)?|what is|what's|explain) ?)?(?:un |une |le |la |a |the )?(?:codes? )?(?:squawk|transpondeur|transponder)$/.test(q))
    return say(
      "Le transpondeur transmet un code à quatre chiffres. Les contrôleurs s’en servent pour identifier l’avion sur leur écran.",
      "The transponder sends a four-digit code that helps controllers identify the aircraft.",
    );
  if (/\b(?:position|signal)\b.*\b(?:differee?|ancienne?|vieille|old|stale|delayed)\b|\b(?:stale|delayed) position\b/.test(q))
    return say(
      "La position affichée date du dernier signal reçu. Ça ne veut pas dire que le vol est en retard.",
      "The last position is old. That doesn’t mean the flight is late.",
    );
  if (/^(?:revoir|rejouer|replay)$|^(?:affiche|montre|show|see|voir)(?:[- ]moi| me)? (?:la |sa |le |son |its |the )?(?:trajectoire|trace|track|path|trajet)$|\b(?:revoir|revois|rejouer|replay)\b.*\b(?:vol|trajet|trajectoire|avion|flight|track|path)\b/.test(q))
    return say(
      "Sélectionne un avion. Si sa trajectoire est disponible, lance la lecture avec le triangle sur sa fiche.",
      "Select a flight and press play on its card if a track is available.",
    );
  if (said && /\b(?:alertes?|alerts?)$/.test(q))
    return say(
      "L’onglet Alertes, à côté de la liste des avions, montre les codes 7500, 7600 et 7700 du monde entier.",
      "The Alerts tab, next to the aircraft list, shows 7500, 7600 and 7700 codes worldwide.",
    );
  if (/^(?:ou (?:pleut[- ]il|(?:est[- ]ce qu')?il pleut)|il pleut ou|(?:le )?radar(?: de)? pluie|where is it raining|rain radar)$/.test(q))
    return say(
      "Dans Météo, ouvre Radar mondial pour voir où il pleut.",
      "Open Weather and choose the global radar to see rainfall.",
    );
  const count = q.match(
    /^(?:il y a |y a[- ]t[- ]il )?(?:combien (?:il y a )?d'avions|how many (?:planes|aircraft)(?: are)?(?: there)?)(?: (?:il )?y a[- ]t[- ]il)?(?: (?:de |d')?(.+?))??(?: (?:ici|here|visibles?|en vue|in view|dans (?:cette|la) vue|sur la carte|on the map))?$/,
  );
  if (count) {
    const airline = count[1];
    const seen = airline ? traffic.filter((item) => named(item, airline)) : traffic;
    // An airline nobody here flies for is a question about its fleet.
    if (seen.length || !airline)
      return say("J’en compte " + seen.length + " dans cette vue.", "I count " + seen.length + " in this view.");
  }
  if (/anecdote|fun fact|le savais.tu/.test(q))
    return say(
      "Un nœud correspond à un mille marin par heure. À 500 nœuds, un avion parcourt 926 km en une heure.",
      "One knot is one nautical mile per hour. At 500 knots an aircraft covers 926 km in an hour.",
    );
  const alone = said || input.includes("?") ? null : aPlace(q);
  if (!f) return alone;
  if (
    /graphique|courbe|chart|altitude profile|profil d.altitude/.test(q) &&
    /explique|explain|\blis\b|\bread\b|courbe|graphique|profil/.test(q) &&
    !/pourquoi|why/.test(q)
  ) {
    const samples = profile(path);
    if (samples.length < 2)
      return say(
        "Il manque des points pour lire le profil. La courbe donne l’altitude au fil du temps.",
        "There aren’t enough fixes yet. The chart plots altitude over time.",
      );
    const start = samples[0],
      end = samples[samples.length - 1];
    const a = number(start[1]),
      b = number(end[1]),
      minutes = number((end[0] - start[0]) / 60);
    return say(
      "La courbe se lit de gauche à droite. Sur environ " +
        minutes +
        " min, l’altitude passe de " +
        a +
        " à " +
        b +
        " m. Les creux indiquent les passages plus bas.",
      "Read left to right. Over about " +
        minutes +
        " min, altitude goes from " +
        a +
        " to " +
        b +
        " m. Dips mark lower altitudes.",
    );
  }
  const late =
    f.latitude != null && positionObservation(f, Date.now() / 1000)?.state === "delayed"
      ? fr
        ? "Dernière position connue : "
        : "Last known position: "
      : "";
  const known = f.departure_airport || f.arrival_airport;
  const caveat = known && f.route_source !== undefined && !routeConfirmed(f) ? (fr ? ", trajet non confirmé." : ", unconfirmed route.") : ".";
  if (asks.from.test(q)) {
    const from = airportLabel(f.departure_airport, f.departure_airport_name, airports) ?? f.departure_airport_name;
    return from
      ? say("Départ : " + from + caveat, "Origin: " + from + caveat)
      : say("Je n’ai pas son aéroport de départ.", "The departure airport is unknown.");
  }
  if (asks.to.test(q)) {
    const to = airportLabel(f.arrival_airport, f.arrival_airport_name, airports) ?? f.arrival_airport_name;
    if (!to) return say("Sa destination est inconnue.", "Its destination is unknown.");
    return say("Il va à " + to + caveat, "It is going to " + to + caveat);
  }
  if (asks.eta.test(q)) {
    const left = formatDuration(etaSeconds);
    return left
      ? say("Dans environ " + left + ", à la vitesse actuelle.", "In about " + left + " at the current speed.")
      : say("Je ne peux pas l’estimer avec ces données.", "I can’t estimate that from this data.");
  }
  if (asks.speed.test(q))
    return f.velocity == null
      ? say("La fiche ne donne pas sa vitesse.", "Speed is unavailable.")
      : { text: late + number(f.velocity * 1.94384) + " kt ≈ " + number(f.velocity * 3.6) + " km/h" };
  if (asks.altitude.test(q))
    return f.baro_altitude == null
      ? say("La fiche ne donne pas son altitude.", "Altitude is unavailable.")
      : { text: late + number(f.baro_altitude * 3.28084) + " ft ≈ " + number(f.baro_altitude) + " m" };
  if (/explique.moi ca|explain this|monte ou descend|climbing or descending/.test(q)) {
    const rate = f.vertical_rate;
    if (rate == null)
      return say(
        "Je ne vois pas de vitesse verticale sur cette fiche. Regarde si la courbe d’altitude monte ou descend.",
        "No vertical speed here. Check whether the altitude line rises or falls.",
      );
    const trend = Math.abs(rate) < 0.5 ? 0 : Math.sign(rate);
    return say(
      "Au dernier relevé, l’avion " +
        (trend === 0 ? "volait en palier" : trend > 0 ? "montait" : "descendait") +
        ".",
      "At last contact, it was " + (trend === 0 ? "level" : trend > 0 ? "climbing" : "descending") + ".",
    );
  }
  return alone;
}
