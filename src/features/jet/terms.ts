export const termSources = {
  navigation: ["FAA", "https://www.faa.gov/air_traffic/publications/atpubs/aim_html/chap1_section_1.html"],
  area: ["FAA", "https://www.faa.gov/air_traffic/publications/atpubs/aim_html/chap1_section_2.html"],
  surveillance: ["FAA", "https://www.faa.gov/about/office_org/headquarters_offices/avs/offices/afx/afs/afs400/afs410/ads-b"],
  traffic: ["FAA", "https://www.faa.gov/documentlibrary/media/advisory_circular/ac_20-151b.pdf"],
  messages: ["FAA", "https://www.faa.gov/sites/faa.gov/files/2021-11/A056_Application_Guide.pdf#page=37"],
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

export function definition(q: string, fr: boolean) {
  const match = q.match(
    /^(?:what does|what is|what's|explain|define|a quoi sert|que signifie|explique|c'est quoi|qu'est-ce que) (?:le |la |l'|the )?([a-z-]+)(?: stand for)?(?: in aviation| dans un avion| en aviation| a un debutant| in simple terms)?(?: et cite une source| and cite a source)?$/,
  );
  const term = match?.[1].toUpperCase();
  if (!term || !Object.hasOwn(terms, term)) return;
  const [source, name, french, english] = terms[term];
  return { source, answer: `${term} (${name}). ${fr ? french : english}` };
}
