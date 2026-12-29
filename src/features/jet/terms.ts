export const termSources = {
  navigation: ["FAA", "https://www.faa.gov/air_traffic/publications/atpubs/aim_html/chap1_section_1.html"],
  area: ["FAA", "https://www.faa.gov/air_traffic/publications/atpubs/aim_html/chap1_section_2.html"],
  surveillance: ["FAA", "https://www.faa.gov/about/office_org/headquarters_offices/avs/offices/afx/afs/afs400/afs410/ads-b"],
  traffic: ["FAA", "https://www.faa.gov/documentlibrary/media/advisory_circular/ac_20-151b.pdf"],
  messages: ["FAA", "https://www.faa.gov/sites/faa.gov/files/2021-11/A056_Application_Guide.pdf#page=37"],
  codes: ["FAA", "https://www.faa.gov/air_traffic/publications/atpubs/aim_html/chap4_section_1.html"],
  altimetry: ["FAA", "https://www.faa.gov/documentLibrary/media/Advisory_Circular/AC%2091-70A.pdf#page=31"],
} as const;

const terms: Record<string, [keyof typeof termSources, string, string, string]> = {
  ILS: [
    "navigation",
    "Instrument Landing System",
    "Il guide l’avion latéralement et verticalement pendant l’approche finale.",
    "It provides lateral and vertical guidance on final approach.",
  ],
  DME: [
    "navigation",
    "Distance Measuring Equipment",
    "Il mesure la distance en ligne droite entre l’avion et une station au sol, altitude comprise.",
    "It measures slant distance from the aircraft to a ground station.",
  ],
  VOR: [
    "navigation",
    "VHF Omnidirectional Range",
    "Cette balise radio permet de connaître la direction de l’avion vue depuis la station.",
    "This radio beacon lets the aircraft determine its bearing from the station.",
  ],
  GPS: [
    "navigation",
    "Global Positioning System",
    "Le récepteur calcule sa position grâce aux signaux de plusieurs satellites.",
    "A receiver calculates its position from signals sent by several satellites.",
  ],
  RNAV: [
    "area",
    "Area Navigation",
    "La navigation de surface permet de suivre une trajectoire entre des points sans devoir survoler chaque balise.",
    "Area navigation allows a route between waypoints without flying over each ground beacon.",
  ],
  "ADS-B": [
    "surveillance",
    "Automatic Dependent Surveillance–Broadcast",
    "L’avion diffuse notamment sa position et sa vitesse pour le suivi du trafic.",
    "Aircraft broadcast data including position and velocity for traffic surveillance.",
  ],
  TCAS: [
    "traffic",
    "Traffic Alert and Collision Avoidance System",
    "Il avertit l’équipage des risques de collision avec d’autres aéronefs équipés de transpondeurs compatibles.",
    "It alerts the crew to potential collisions with aircraft carrying compatible transponders.",
  ],
  ACARS: [
    "messages",
    "Aircraft Communications Addressing and Reporting System",
    "Il permet d’échanger de courts messages entre l’avion et le sol.",
    "It carries short messages between aircraft and ground stations.",
  ],
};

const CODES: Record<string, [fr: string, en: string]> = {
  7500: ["7500 signale un acte illicite à bord, comme un détournement.", "7500 signals unlawful interference on board, such as a hijacking."],
  7600: ["7600 signale une panne de radio.", "7600 signals a radio failure."],
  7700: ["7700 signale une urgence générale. Le code n’en donne pas la cause : panne, passager malade ou autre problème.", "7700 signals a general emergency. The code does not say why: a technical fault, a sick passenger or something else."],
};

/** "c'est quoi un squawk 7700", "what does 7600 mean". */
function transponderCode(q: string, fr: boolean) {
  if (!/\b(?:c'est quoi|qu'est|veut dire|signifie|what is|what's|what does|mean|explique|explain)\b/.test(q)) return;
  // "flight AF 7700" is a flight.
  if (/\b(?:vol|flight)\b/.test(q)) return;
  const codes = Object.keys(CODES).filter((code) => new RegExp(`\\b${code}\\b`).test(q));
  if (codes.length) return { source: "codes" as const, answer: codes.map((code) => CODES[code][fr ? 0 : 1]).join(" ") };
}

export function definition(q: string, fr: boolean) {
  const code = transponderCode(q, fr);
  if (code) return code;
  const match = q.match(
    /^(?:what does|what is|what's|explain|define|a quoi sert|que signifie|explique|c'est quoi|qu'est-ce que) (?:le |la |l'|the )?([a-z-]+)(?: stand for)?(?: in aviation| dans un avion| en aviation| a un debutant| in simple terms)?(?: et cite une source| and cite a source)?$/,
  );
  const term = match?.[1].toUpperCase();
  if (!term || !Object.hasOwn(terms, term)) return;
  const [source, name, french, english] = terms[term];
  return { source, answer: `${term} (${name}). ${fr ? french : english}` };
}

/* Altimeter settings are where a model most often invents: these are written from the reference. */
const ALTIMETRY: Record<string, [fr: string, en: string]> = {
  qnh: [
    "QNH : réglage altimétrique local ramené au niveau de la mer. L’altimètre affiche alors l’altitude au-dessus du niveau moyen de la mer, donc l’élévation du terrain quand l’avion est au sol, aux écarts près dus aux conditions atmosphériques.",
    "QNH is the local altimeter setting corrected to sea level. The altimeter then reads altitude above mean sea level, so on the ground it shows the airfield elevation, within the errors caused by atmospheric conditions.",
  ],
  qfe: [
    "QFE : pression à l’altitude de l’aérodrome ou au seuil de piste. L’altimètre affiche alors la hauteur au-dessus de cette référence, et zéro au sol sur ce terrain.",
    "QFE is the pressure at aerodrome elevation or at the runway threshold. The altimeter then reads height above that reference, and zero on the ground at that airfield.",
  ],
  qne: [
    "QNE désigne le calage standard, 1013,25 hPa (29,92 inHg). Il sert à exprimer les niveaux de vol au-dessus de l’altitude de transition.",
    "QNE refers to the standard setting, 1013.25 hPa (29.92 inHg). It is used for flight levels above the transition altitude.",
  ],
  fl: [
    "Un niveau de vol est une altitude lue avec le calage standard de 1013,25 hPa, en centaines de pieds : FL350 correspond à 35 000 ft indiqués. Ce n’est pas une mesure exacte de l’altitude réelle.",
    "A flight level is an altitude read with the standard 1013.25 hPa setting, in hundreds of feet: FL350 is 35,000 ft indicated. It is not an exact measure of true altitude.",
  ],
};
const ALTIMETRY_ASKED = /^(?:what does|what is|what's|explain|define|que signifie|explique(?:-moi)?|c'est quoi|qu'est-ce que(?: c'est que)?|ca veut dire quoi) (?:le |la |l'|the |un |une |a |an )?(qnh|qfe|qne|niveau de vol|flight level)(?: stand for| mean| simplement| in simple terms| en aviation| in aviation| alors)?(?: et cite une source| and cite a source)?$/;

export function altimetry(q: string, fr: boolean) {
  const say = (text: string) => ({ source: "altimetry" as const, answer: text });
  const pick = (key: string) => ALTIMETRY[key][fr ? 0 : 1];
  const both = /\bqnh\b/.test(q) && /\bqfe\b/.test(q);
  if (both && /\b(?:difference|differences|versus|vs)\b/.test(q)) return say(`${pick("qnh")} ${pick("qfe")}`);
  // A wrong premise is corrected, not agreed with.
  if (/\bqnh\b/.test(q) && !both && /\b(?:hauteur[^?]*\bsol|height above (?:the )?ground)\b/.test(q))
    return say(`${fr ? "Non." : "No."} ${pick("qnh")} ${fr ? "La hauteur au-dessus du terrain correspond au QFE." : "Height above the airfield is what QFE gives."}`);
  const term = q.match(ALTIMETRY_ASKED)?.[1];
  if (term) return say(pick(term === "niveau de vol" || term === "flight level" ? "fl" : term));
}
