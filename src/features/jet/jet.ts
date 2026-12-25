import type { Airport, Flight, TrackPoint } from "../../shared/types";
import { callsignsForFlightNumber, formatDuration } from "../../shared/utils";
import { positionObservation } from "../flights/flightTelemetry";

export type Result = {
  text?: string;
  query?: string;
  ground?: boolean;
  reset?: boolean;
  airport?: string;
  /** A place to look up by name, when it is neither a known city nor a code. */
  airportName?: string;
  flight?: Flight;
  menu?: "Weather" | "Filters" | "Widgets" | "Settings";
};
const cities: Record<string, string> = {
  paris: "CDG",
  londres: "LHR",
  london: "LHR",
  heathrow: "LHR",
  orly: "ORY",
  dubai: "DXB",
  tokyo: "HND",
  singapour: "SIN",
  singapore: "SIN",
};
const airportIcao: Record<string, string> = {
  CDG: "LFPG",
  LHR: "EGLL",
  ORY: "LFPO",
  DXB: "OMDB",
  HND: "RJTT",
  SIN: "WSSS",
};
// Prefixes of the ICAO type codes each family is filed under.
const families: Record<string, string> = {
  a330: "A33",
  a340: "A34",
  a350: "A35",
  a380: "A388",
  b737: "B73",
  b747: "B74",
  b757: "B75",
  b767: "B76",
  b777: "B77",
  b787: "B78",
};

// A question is only answered from the card when the whole sentence asks about the open flight.
const it = "(?:it|this (?:plane|flight)|the (?:plane|flight))";
const asks = {
  from: new RegExp(
    `^(?:d'ou (?:vient(?:-t)?(?:[ -]il| cet avion| ce vol| l'avion)?|est[- ]il parti)|il vient d'ou|(?:quelle est son )?origine|where (?:is ${it} (?:coming )?from|does ${it} come from|did ${it} (?:depart|take off)(?: from)?))$`,
  ),
  to: new RegExp(
    `^(?:il va ou|ou (?:va(?:-t)?(?:[ -]il| cet avion| ce vol| l'avion)?|atterrit[- ]il)|(?:quelle est sa )?destination|where is ${it} (?:going|headed|flying)|where (?:to|does ${it} (?:go|land)))$`,
  ),
  eta: new RegExp(
    `^(?:il atterrit quand|quand (?:atterrit[- ]il|est[- ]ce qu'il atterrit|arrive[- ]t[- ]il)|when (?:does|will) ${it} (?:land|arrive))$`,
  ),
  speed:
    /^(?:(?:quelle est )?(?:sa |la )?vitesse(?: actuelle| du vol| de l'avion)?(?: en km\/h)?|(?:il va )?(?:a )?quelle vitesse(?: (?:vole|va)[- ]t[- ]il)?|how fast(?: is (?:it|this plane|this flight)(?: going| flying)?)?|(?:what(?:'s| is) )?(?:its |the )?speed(?: in km\/h)?|km\/h)$/,
  altitude:
    /^(?:(?:il est )?(?:a )?quelle (?:est (?:son |l')?)?altitude(?: (?:vole|est)[- ]t?[- ]?il)?|(?:son |l')?altitude|how high(?: is (?:it|this plane|this flight))?|(?:what(?:'s| is) )?(?:its |the )?altitude)$/,
};
const rank =
  /^(?:(?:quel(?:le)?(?: est)?(?: l'| le )?\s*(?:avion|vol)?|which (?:plane|aircraft|flight) is(?: the)?|what(?:'s| is) the)\b.*(?:plus (?:rapide|vite|haut)|fastest|highest)(?: (?:plane|aircraft|flight|ici|here|right now))?|(?:ouvre|affiche|montre|trouve|cherche|show|open|find)(?:-moi| me)? (?:l'avion |le vol |the )?(?:le plus (?:rapide|haut)|fastest|highest)(?: (?:plane|aircraft|flight))?)$/;

const normalize = (s: string) =>
  s
    .toLowerCase()
    .replace(/’/g, "'")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim();

/** The exact code, else the biggest airport with that name or city. */
export function pickAirport(hits: readonly Airport[], wanted: string): Airport | undefined {
  const q = normalize(wanted);
  const exact = hits.find((a) => normalize(a.iata) === q || normalize(a.icao) === q);
  if (exact) return exact;
  const size = (a: Airport) => ["large_airport", "medium_airport"].indexOf(a.airport_type ?? "");
  const rank = (a: Airport) => (size(a) < 0 ? 2 : size(a)) + (a.iata ? 0 : 3);
  return hits
    .filter((a) => [a.city, a.name, a.display_name].some((text) => text && normalize(text).includes(q)))
    .sort((a, b) => rank(a) - rank(b))[0];
}

// Evenly sample the displayed altitude profile. Do not send the map centre or coordinates.
export function profile(path: readonly TrackPoint[] = []) {
  const valid = path.filter((point) => point[3] != null);
  const size = Math.min(valid.length, 12);
  return Array.from({ length: size }, (_, i) => {
    const point = valid[Math.round((i * (valid.length - 1)) / Math.max(1, size - 1))];
    return [point[0], point[3]!] as const;
  });
}

export function local(
  input: string,
  f: Flight | null,
  traffic: readonly Flight[],
  fr: boolean,
  path?: readonly TrackPoint[],
  etaSeconds?: number | null,
): Result | null {
  const q = normalize(input)
    .replace(/[?.!]+$/, "")
    .trim();
  const say = (a: string, b: string) => ({ text: fr ? a : b });
  const number = (n: number) => Math.round(n).toLocaleString(fr ? "fr-FR" : "en-US");
  const command =
    /^(?:jet[, ]+)?(?:ouvre|affiche|montre|cherche|trouve|centre|filtre|zoom|open|show|find|search|filter|focus|go to)\b/.test(
      q,
    );
  if (
    /^(reset filters|clear filters|remove filters|reinitialise les filtres|efface les filtres|enleve les filtres|tout afficher|show all)$/.test(
      q,
    )
  )
    return { reset: true };
  if (
    /^(masque|cache|hide|affiche|show)(-moi| me)? (les |the )?((avions|aircraft|planes) (au sol|on the ground)|ground (aircraft|planes|traffic))$/.test(
      q,
    )
  )
    return { ground: /^(masque|cache|hide)/.test(q) };
  if (command) {
    if (/\b(meteo|weather|radar)\b/.test(q)) return { menu: "Weather" };
    if (/\b(filtres|filters)\b/.test(q)) return { menu: "Filters" };
    if (/\bwidgets\b/.test(q)) return { menu: "Widgets" };
    if (/\b(reglages|settings)\b/.test(q)) return { menu: "Settings" };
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
    if (command) return { flight: best };
    const value = number(best[field]! * (high ? 3.28084 : 1.94384)) + (high ? " ft" : " kt");
    return say(
      (best.callsign || best.icao24) + " arrive en tête avec " + value + ".",
      (best.callsign || best.icao24) + " leads at " + value + ".",
    );
  }
  if (/^(zoom (in|out|avant|arriere)|dezoom)/.test(q)) return null;
  if (command || /^[a-z]{1,3}\d{1,4}[a-z]?$|^[a-z]{3,4}$/.test(q)) {
    const term = q
      .replace(
        /^(jet[, ]+)?(ouvre|affiche|montre|cherche|trouve|centre|filtre|zoom|open|show|find|search|filter|focus|go to)(-moi| me)?\s+/,
        "",
      )
      .replace(/^(tous |all )?(les |le |the )?(vols? |flights? |avions |aircraft |sur )?/, "");
    const named = term.match(/^(?:l')?aeroport (?:de |d')?(.+)$|^airport (?:of )?(.+)$|^(.+) airport$/);
    const parts = term.split(/ (?:pres de|autour de|a|near|around|at|over) /);
    const place = named ? (named[1] ?? named[2] ?? named[3]) : parts.at(-1)!;
    const airport = cities[place] ?? (/^[a-z]{3}$/.test(place) && command ? place.toUpperCase() : undefined);
    const type = term.match(/\b([ab]\d{3}|b7\d[a-z]|a35k)s?\b/)?.[1];
    if (type) {
      const query = families[type] ?? type.toUpperCase();
      const inbound = term.match(/(?:arrive(?:nt)? a|arriving (?:at|in)|landing at|to|vers) ([a-z ]+)$/)?.[1];
      if (inbound) {
        const code = cities[inbound] ?? inbound.toUpperCase();
        const match = traffic.find(
          (item) =>
            item.aircraft_type?.toUpperCase().startsWith(query) &&
            item.arrival_airport &&
            (item.arrival_airport === code || item.arrival_airport === airportIcao[code]) &&
            (item.route_source === "flightaware" || item.route_source === "opensky") &&
            !item.on_ground,
        );
        if (match) return { flight: match };
        return say(
          "Je ne peux pas confirmer cette arrivée avec les vols visibles. Essaie le tableau des arrivées de l’aéroport.",
          "I can’t confirm that arrival from the visible flights. Try the airport arrivals board.",
        );
      }
      return { query, airport };
    }
    if (named) return airport ? { airport } : { airportName: place };
    const subject = parts.length > 1 ? parts[0] : "";
    if (airport && subject && !/^(vols?|flights?|avions?|aircraft|planes?|trafic|traffic)$/.test(subject))
      return { query: subject, airport };
    if (airport) return { airport };
    const ids = [term, ...callsignsForFlightNumber(term)];
    const flight = traffic.find((item) =>
      [item.callsign, item.registration, item.icao24].some((x) => x && ids.includes(normalize(x))),
    );
    if (flight) return { flight };
    const opens = /^(jet[, ]+)?(ouvre|open|go to|centre|focus|zoom)\b/.test(q);
    if (command && /^[a-z0-9' -]{2,32}$/.test(term) && !/[?]/.test(input)) {
      if (/^(how|why|what|comment|pourquoi|moi)\b|\b(au sol|on the ground)\b/.test(term)) return null;
      // "Ouvre Lyon" means a place; "cherche Air France" means a filter.
      if (opens && !/\d/.test(term))
        return / (the|la|le|les|ma|mon|my|une?|a) /.test(q) ? null : { airportName: term };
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
  if (/squawk|transponde/.test(q) && !/[0-9]/.test(q))
    return say(
      "Le transpondeur transmet un code à quatre chiffres. Les contrôleurs s’en servent pour identifier l’avion sur leur écran.",
      "The transponder sends a four-digit code that helps controllers identify the aircraft.",
    );
  if (/differe|stale|delayed position/.test(q))
    return say(
      "La position affichée date du dernier signal reçu. Ça ne veut pas dire que le vol est en retard.",
      "The last position is old. That doesn’t mean the flight is late.",
    );
  if (/revoir|replay/.test(q))
    return say(
      "Sélectionne un avion. Si sa trajectoire est disponible, lance la lecture avec le triangle sur sa fiche.",
      "Select a flight and press play on its card if a track is available.",
    );
  if (/pluie|rain radar/.test(q))
    return say(
      "Dans Météo, ouvre Radar mondial pour voir où il pleut.",
      "Open Weather and choose the global radar to see rainfall.",
    );
  if (/combien d.avions|how many (planes|aircraft)/.test(q))
    return say(
      "J’en compte " + traffic.length + " dans cette vue.",
      "I count " + traffic.length + " in this view.",
    );
  if (/anecdote|fun fact|le savais.tu/.test(q))
    return say(
      "Un nœud correspond à un mille marin par heure. À 500 nœuds, un avion parcourt 926 km en une heure.",
      "One knot is one nautical mile per hour. At 500 knots an aircraft covers 926 km in an hour.",
    );
  if (!f) return null;
  if (
    /graphique|courbe|chart|profile|profil d.altitude/.test(q) &&
    /explique|explain|lis|read|courbe|graphique|profile/.test(q) &&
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
  const unsure = f.route_source !== undefined && !["flightaware", "opensky"].includes(f.route_source);
  const caveat = unsure ? (fr ? ", trajet non confirmé." : ", unconfirmed route.") : ".";
  if (asks.from.test(q)) {
    const from = f.departure_airport_name || f.departure_airport;
    return from
      ? say("Départ : " + from + caveat, "Origin: " + from + caveat)
      : say("Je n’ai pas son aéroport de départ.", "The departure airport is unknown.");
  }
  if (asks.to.test(q)) {
    const to = f.arrival_airport_name || f.arrival_airport;
    if (!to) return say("Sa destination est inconnue.", "Its destination is unknown.");
    return { text: to + caveat };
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
  return null;
}

/** The model is asked to be brief and does not always listen: keep two sentences unless detail was asked. */
export function brief(answer: string, question: string) {
  if (/detail|développe|en savoir plus|longuement|more about|in depth/i.test(normalize(question))) return answer;
  const sentences = answer.trim().split(/(?<=[.!?])\s+(?=[\p{Lu}\d])/u);
  const two = sentences.slice(0, 2).join(" ");
  return two.split(/\s+/).length <= 40 ? two : sentences[0];
}

let resumeAt = 0;
export function paused() {
  return Date.now() < resumeAt;
}
export async function askModel(
  question: string,
  context: object,
  history: string[],
  signal: AbortSignal,
): Promise<string | null> {
  if (paused()) return null;
  try {
    const response = await fetch("https://skytrace-jet.arthur-massias.workers.dev/ask", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "omit",
      referrerPolicy: "no-referrer",
      body: JSON.stringify({ question, context, history: history.slice(-4).map((s) => s.slice(0, 320)) }),
      signal: AbortSignal.any([signal, AbortSignal.timeout(18000)]),
    });
    const data = await response.json();
    if (response.ok && typeof data.answer === "string") return brief(data.answer, question);
    if (response.status === 429 && data.reason === "quota") {
      resumeAt = (Math.floor(Date.now() / 86400000) + 1) * 86400000;
      return null;
    }
  } catch {
    if (signal.aborted) return null;
  }
  resumeAt = Date.now() + 60000;
  return null;
}
