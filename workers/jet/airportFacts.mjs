// Resolve explicit airport code questions against the same catalogue used by the map.
import countries from "./countryNames.mjs";

const plain = (value) => String(value).toLowerCase().normalize("NFD")
  .replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, " ").trim();
const aliases = { "coree du sud": "KR", "south korea": "KR", "royaume uni": "GB", "united kingdom": "GB", "etats unis": "US", "united states": "US", "cambodia": "KH", "cambodge": "KH" };
const countryCode = (name) => aliases[name.replace(/^the /, "")] ?? countries.get(name.replace(/^the /, ""));
/** Cities served by airports whose own name does not say the city. */
const METRO = { tokyo: "Haneda (HND, JP) / Narita (NRT, JP)" };
function subject(value) {
  let place = value.replace(/^(?:(?:de la|de l|de|du|d|of the|of|for the|for|the|le|l) )+/, "")
    .replace(/^(?:(?:international|intl|aeroport|airport|aerodrome|airfield|de|d) )+/, "")
    .replace(/(?: (?:international|intl|aeroport|airport|aerodrome|airfield))+$/, "").trim();
  let country;
  for (const match of place.matchAll(/ (?:au|en|aux|in|dans) /g)) {
    const code = countryCode(place.slice(match.index + match[0].length));
    if (code) { country = code; place = place.slice(0, match.index); break; }
  }
  place = place.replace(/(?: (?:international|intl|aeroport|airport|aerodrome|airfield))+$/, "").trim();
  return { place, country };
}

/** Only explicit code requests are handled here. General aviation and flight queries stay with Jet. */
export function airportCodeQuestion(question) {
  const q = plain(question).replace(/ (?:please|svp|s il te plait)$/, "");
  const kind = /\b(code (?:iata|icao|oaci)|(?:iata|icao|oaci) code)\b/.exec(q);
  if (!kind) return;
  const before = q.slice(0, kind.index).trim(), after = q.slice(kind.index + kind[0].length).trim();
  let value;
  if (/^(?:|le|the|quel est le|quelle est le|c est quoi le|donne moi le|what is the|what s the|give me the|tell me the)$/.test(before) && after) value = after;
  else if (!after && before) value = before;
  else return;
  const { place, country } = subject(value);
  if (!place || place.length > 100 || /\b(?:difference|between|every|all|tous|chaque|between|airport codes|aeroport a)\b/.test(place)) return;
  const fr = /\b(?:quel|quelle|aeroport|code (?:iata|oaci|icao)|donne moi|au|aux|en)\b/.test(q) && !/\b(?:what|give|tell|for|of)\b/.test(q);
  return { kind: /iata/.test(kind[0]) ? "iata" : "icao", place, country, fr };
}

/** Return catalogue evidence or an explicit failure, never an inferred airport code. */
export async function airportCodeReply(query, fetchCatalogue = fetch) {
  const unavailable = query.fr ? "Je ne peux pas vérifier cet aéroport dans le catalogue SkyTrace." : "I cannot verify that airport in the SkyTrace catalogue.";
  const which = query.fr ? "Quel aéroport veux-tu ? " : "Which airport do you mean? ";
  if (!query.country && Object.hasOwn(METRO, query.place)) return which + METRO[query.place];
  const url = new URL("https://opensky-flight-tracking.vercel.app/api/search-airports");
  url.searchParams.set("q", query.place);
  url.searchParams.set("limit", "20");
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 4000);
  try {
    const response = await fetchCatalogue(url.href, { signal: controller.signal, redirect: "manual" });
    if (!response.ok) return unavailable;
    const data = await response.json();
    if (!Array.isArray(data)) return unavailable;
    const exactCode = /^[a-z]{3,4}$/.test(query.place);
    const matches = data.filter((hit) => {
      if (!hit || typeof hit.name !== "string" || !/^[A-Z]{4}$/.test(hit.icao ?? "") ||
          !/^[A-Z]{2}$/.test(hit.country ?? "") || (query.country && hit.country !== query.country)) return false;
      if (exactCode && (hit.iata === query.place.toUpperCase() || hit.icao === query.place.toUpperCase())) return true;
      if (hit.match !== "name") return false;
      const fields = [hit.name, hit.city ?? "", hit.region ?? ""].map((name) => ` ${plain(name)} `);
      // "Tokyo Haneda" is spread over two fields: every word must be in one of them.
      const words = query.place.split(" ");
      return fields.some((field) => field.includes(` ${query.place} `)) ||
        (words.length > 1 && words.every((word) => fields.some((field) => field.includes(` ${word} `))));
    });
    const unique = [...new Map(matches.map((hit) => [hit.icao, hit])).values()];
    if (!unique.length) return unavailable;
    const label4 = (hit) => `${hit.name} (${hit.iata || hit.icao}, ${hit.country})`;
    // One large airport is the city's airport. A code somebody typed keeps every candidate.
    const main = unique.filter((hit) => hit.airport_type === "large_airport" && hit.scheduled_service);
    const byCode = unique.some((hit) => hit.iata === query.place.toUpperCase() || hit.icao === query.place.toUpperCase());
    if (unique.length > 1 && (byCode || main.length !== 1)) return which + unique.slice(0, 4).map(label4).join(" / ");
    const hit = unique.length > 1 ? main[0] : unique[0];
    const others = unique.filter((other) => other !== hit).slice(0, 3).map(label4).join(", ");
    const iata = /^[A-Z]{3}$/.test(hit.iata ?? "") ? hit.iata : null;
    const code = query.kind === "iata" ? iata : hit.icao;
    const label = query.kind === "iata" ? "IATA" : query.fr ? "OACI" : "ICAO";
    const result = code ? `${label} ${code}` : query.fr ? "aucun code IATA indiqué" : "no IATA code listed";
    const other = query.kind === "iata" ? `${query.fr ? "OACI" : "ICAO"} ${hit.icao}` : iata ? `IATA ${iata}` : "";
    return `${hit.name}${hit.city ? `, ${hit.city}` : ""} (${hit.country}) · ${[result, other].filter(Boolean).join(" · ")}. ${others ? (query.fr ? "Autres : " : "Others: ") + others + ". " : ""}Source : ${url.href}`;
  } catch {
    return unavailable;
  } finally {
    clearTimeout(timer);
  }
}
