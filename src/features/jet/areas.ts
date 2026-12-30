import { normalize } from "./places";
import { countryCode } from "./airportSearch";

/*
 * What an aircraft is over: a country, a continent or a sea. Borders come from Natural Earth (public domain,
 * scripts/build_borders.py) and are loaded only for such a question.
 */
export interface Area {
  label: (fr: boolean) => string;
  contains: (latitude: number, longitude: number) => boolean;
}

type Ring = [number, number][];
interface Country { continent: string; rings: { box: [number, number, number, number]; points: Ring }[] }
let borders: Promise<Map<string, Country>> | undefined;

function load() {
  borders ??= import("./borders.json").then(({ default: data }) => new Map(Object.entries(data as unknown as Record<string, [string, number[][]]>).map(([code, [continent, rings]]) => [code, {
    continent,
    rings: rings.map((flat) => {
      const points: Ring = [];
      let x = 0, y = 0;
      for (let i = 0; i < flat.length; i += 2) points.push([(x += flat[i]) / 10, (y += flat[i + 1]) / 10]);
      const xs = points.map(([lon]) => lon), ys = points.map(([, lat]) => lat);
      return { points, box: [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)] as [number, number, number, number] };
    }),
  }])));
  // A chunk that failed to load is asked for again next time.
  borders.catch(() => { borders = undefined; });
  return borders;
}

function inside(points: Ring, latitude: number, longitude: number) {
  let within = false;
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
    const [xi, yi] = points[i], [xj, yj] = points[j];
    if (yi > latitude !== yj > latitude && longitude < ((xj - xi) * (latitude - yi)) / (yj - yi) + xi) within = !within;
  }
  return within;
}
const over = (country: Country, latitude: number, longitude: number) =>
  country.rings.some(({ box, points }) => longitude >= box[0] && longitude <= box[2] && latitude >= box[1] && latitude <= box[3] && inside(points, latitude, longitude));

const CONTINENTS: [names: string, continent: string, fr: string, en: string][] = [
  ["europe", "Europe", "l’Europe", "Europe"],
  ["africa|afrique", "Africa", "l’Afrique", "Africa"],
  ["asia|asie", "Asia", "l’Asie", "Asia"],
  ["north america|amerique du nord", "North America", "l’Amérique du Nord", "North America"],
  ["south america|amerique du sud", "South America", "l’Amérique du Sud", "South America"],
  ["oceania|oceanie", "Oceania", "l’Océanie", "Oceania"],
  ["antarctica|antarctique", "Antarctica", "l’Antarctique", "Antarctica"],
];
/** Rough outlines, longitude first. What is over land inside them is left out. */
const SEAS: [names: string, fr: string, en: string, outlines: Ring[]][] = [
  ["mediterranean(?: sea)?|(?:mer )?mediterranee", "la Méditerranée", "the Mediterranean", [[[-5.6, 35], [-5.6, 37], [3, 44], [13, 46], [20, 42], [23, 41], [27, 40.5], [28, 37], [36.5, 37], [36.5, 31], [10, 30]]]],
  ["(?:the )?(?:english )?channel|manche", "la Manche", "the English Channel", [[[-6, 48.3], [-6, 50.2], [1.6, 51.2], [1.9, 50.8], [0, 49], [-1.5, 48.5]]]],
  ["north sea|mer du nord", "la mer du Nord", "the North Sea", [[[1.6, 51.2], [-2, 56], [-3, 58.6], [0, 61], [5, 61], [8.5, 57.5], [9, 53.3], [4, 51.2]]]],
  ["black sea|mer noire", "la mer Noire", "the Black Sea", [[[27, 41], [28, 47], [39, 47.5], [42, 42], [41, 40.8], [32, 41]]]],
  ["baltic(?: sea)?|(?:mer )?baltique", "la mer Baltique", "the Baltic Sea", [[[10, 54], [10, 56], [13, 56], [16, 58], [17, 62], [21, 66], [26, 66], [30, 60], [21, 54]]]],
  ["caribbean(?: sea)?|(?:mer des )?(?:caraibes|antilles)", "la mer des Caraïbes", "the Caribbean Sea", [[[-88, 21.5], [-60, 18.5], [-60, 10], [-83, 8.5], [-88, 15.5]]]],
  ["gulf of mexico|golfe du mexique", "le golfe du Mexique", "the Gulf of Mexico", [[[-98, 18], [-98, 30.5], [-81, 30.5], [-80.5, 23], [-87, 21.5]]]],
  ["red sea|mer rouge", "la mer Rouge", "the Red Sea", [[[32, 30], [35.2, 30], [43.5, 13], [42, 12.5]]]],
  ["north atlantic(?: ocean)?|atlantique nord", "l’Atlantique Nord", "the North Atlantic", [[[-81, 0], [-98, 18], [-98, 30.5], [-60, 68], [-20, 68], [5, 61], [-5.6, 48], [-5.6, 36], [-15, 0]]]],
  ["south atlantic(?: ocean)?|atlantique sud", "l’Atlantique Sud", "the South Atlantic", [[[-55, 0], [-40, -15], [-68, -55], [20, -55], [20, -34], [10, 0]]]],
  ["(?:the )?atlantic(?: ocean)?|(?:ocean )?atlantique", "l’Atlantique", "the Atlantic", [[[-81, 9], [-98, 18], [-98, 30.5], [-60, 68], [-20, 68], [5, 61], [-5.6, 48], [-5.6, 36], [-15, 12], [13, 4], [14, -15], [20, -34], [20, -55], [-68, -55], [-40, -15], [-50, 0]]]],
  ["(?:the )?pacific(?: ocean)?|(?:ocean )?pacifique", "le Pacifique", "the Pacific", [
    [[-180, -60], [-180, 66], [-160, 62], [-130, 60], [-115, 30], [-95, 15], [-78, 8], [-80, -5], [-70, -20], [-72, -60]],
    [[180, -60], [180, 66], [160, 60], [135, 45], [121, 31], [118, 22], [125, 5], [150, -10], [150, -40], [148, -60]],
  ]],
  ["(?:the )?indian ocean|ocean indien", "l’océan Indien", "the Indian Ocean", [[[20, -34], [40, -15], [51, 12], [60, 25], [73, 20], [77, 8], [80, 13], [90, 22], [98, 10], [105, -6], [115, -20], [115, -55], [20, -55]]]],
  ["(?:the )?arctic(?: ocean)?|(?:ocean )?arctique|north pole|pole nord", "l’Arctique", "the Arctic", [[[-180, 70], [-180, 90], [180, 90], [180, 70]]]],
];

/** The area a name stands for. Undefined: not one of these, a city perhaps. */
export async function areaOf(place: string): Promise<Area | undefined> {
  const name = normalize(place).replace(/[-']/g, " ").replace(/^(?:(?:l|la|le|les|the|du|de|des|d) )+/, "").trim();
  const sea = SEAS.find(([names]) => new RegExp(`^(?:${names})$`).test(name));
  if (sea) {
    const countries = [...(await load()).values()];
    return { label: (fr) => sea[fr ? 1 : 2], contains: (lat, lon) => sea[3].some((outline) => inside(outline, lat, lon)) && !countries.some((country) => over(country, lat, lon)) };
  }
  const continent = CONTINENTS.find(([names]) => names.split("|").includes(name));
  if (continent) {
    const countries = [...(await load()).values()].filter((country) => country.continent === continent[1]);
    // Russia is filed under Europe as a whole; it reaches the Pacific.
    const russia = (await load()).get("RU")!;
    const east = (lat: number, lon: number) => (lon > 60 || lon < -160) && over(russia, lat, lon);
    return { label: (fr) => continent[fr ? 2 : 3], contains: (lat, lon) => name === "europe" ? !east(lat, lon) && countries.some((country) => over(country, lat, lon))
      : countries.some((country) => over(country, lat, lon)) || (continent[1] === "Asia" && east(lat, lon)) };
  }
  const code = countryCode(name);
  const country = code && (await load()).get(code);
  if (!country) return;
  return { label: (fr) => new Intl.DisplayNames([fr ? "fr" : "en"], { type: "region" }).of(code)!, contains: (lat, lon) => over(country, lat, lon) };
}
