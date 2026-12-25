import type { Flight, TrackPoint } from "../../shared/types";
import { callsignsForFlightNumber } from "../../shared/utils";

export type Result = {
  text?: string;
  query?: string;
  ground?: boolean;
  reset?: boolean;
  airport?: string;
  flight?: Flight;
  menu?: "Weather" | "Filters" | "Widgets";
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
const normalize = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim();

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
  if (/^(masque|cache|hide|affiche|show).*\b(sol|ground)\b/.test(q))
    return { ground: /^(masque|cache|hide)/.test(q) };
  if (command) {
    if (/\b(meteo|weather|radar)\b/.test(q)) return { menu: "Weather" };
    if (/\b(filtres|filters)\b/.test(q)) return { menu: "Filters" };
    if (/\bwidgets\b/.test(q)) return { menu: "Widgets" };
  }
  const conversion = q
    .replace(/(\d)[ ,\u00a0\u202f](?=\d{3}\b)/g, "$1")
    .replace("œ", "oe")
    .match(/\b(\d{1,5})\s*(ft|pieds|feet|kt|knots|noeuds|nm)\b/);
  if (conversion) {
    const [, value, unit] = conversion;
    const metric = /ft|pieds|feet/.test(unit)
      ? number(+value * 0.3048) + " m"
      : number(+value * 1.852) + (unit === "nm" ? " km" : " km/h");
    return { text: value + " " + unit + " ≈ " + metric };
  }
  if (/plus rapide|plus haut|fastest|highest|plus vite/.test(q)) {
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
  if (command || /^[a-z]{1,3}\d{1,4}[a-z]?$|^[a-z]{3,4}$/.test(q)) {
    const term = q
      .replace(
        /^(jet[, ]+)?(ouvre|affiche|montre|cherche|trouve|centre|filtre|zoom|open|show|find|search|filter|focus|go to)(-moi| me)?\s+/,
        "",
      )
      .replace(
        /^(tous |all )?(les |le |the )?(vols? |flights? |avions |aircraft |(?:l[’'])?aeroport (?:de )?|airport |sur )?/,
        "",
      );
    const place = term.split(/ (?:pres de|autour de|a|near|around|at|over) /).at(-1)!;
    const airport = cities[place] ?? (/^[a-z]{3,4}$/.test(place) && command ? place.toUpperCase() : undefined);
    const type = term.match(/\b([ab]\d{3}|b7\d[a-z]|a35k)s?\b/)?.[1];
    if (type) {
      const query = type === "a380" ? "A388" : type.toUpperCase();
      const inbound = term.match(/(?:arrive(?:nt)? a|arriving (?:at|in)|landing at|to|vers) ([a-z ]+)$/)?.[1];
      if (inbound) {
        const code = cities[inbound] ?? inbound.toUpperCase();
        const match = traffic.find(
          (item) =>
            item.aircraft_type?.toUpperCase() === query &&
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
    if (airport) return { airport };
    const ids = [term, ...callsignsForFlightNumber(term)];
    const flight = traffic.find((item) =>
      [item.callsign, item.registration, item.icao24].some((x) => x && ids.includes(normalize(x))),
    );
    if (flight) return { flight };
    if (command && /^[a-z0-9 -]{2,32}$/.test(term) && !/[?]/.test(input)) return { query: term };
  }
  if (/\b(mvfr|vfr|ifr|lifr)\b/.test(q))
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
  if (/^(d.ou vient|il vient|origine|where .*from|where did .*depart)/.test(q)) {
    const from = f.departure_airport_name || f.departure_airport;
    return from
      ? say("Départ indiqué sur la fiche : " + from + ".", "The card lists " + from + " as the origin.")
      : say("Je n’ai pas son aéroport de départ.", "The departure airport is unknown.");
  }
  if (/^(il va ou|ou va|destination|where is .*going|where to|where does .*land)/.test(q)) {
    const to = f.arrival_airport_name || f.arrival_airport;
    if (!to) return say("Sa destination est inconnue.", "Its destination is unknown.");
    return say(
      to + (f.route_source === "callsign" ? ", trajet habituel non confirmé." : "."),
      to + (f.route_source === "callsign" ? ", usual route, unconfirmed." : "."),
    );
  }
  if (/^(vitesse|a quelle vitesse|speed|how fast|km\/h)/.test(q))
    return f.velocity == null
      ? say("La fiche ne donne pas sa vitesse.", "Speed is unavailable.")
      : { text: number(f.velocity * 1.94384) + " kt ≈ " + number(f.velocity * 3.6) + " km/h" };
  if (/^(altitude|quelle altitude|a quelle altitude|how high)/.test(q))
    return f.baro_altitude == null
      ? say("La fiche ne donne pas son altitude.", "Altitude is unavailable.")
      : { text: number(f.baro_altitude * 3.28084) + " ft ≈ " + number(f.baro_altitude) + " m" };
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
    if (response.ok && typeof data.answer === "string") return data.answer;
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
