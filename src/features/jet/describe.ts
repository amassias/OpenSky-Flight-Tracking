import type { Criteria } from "./criteria";
import { families } from "./actions";

/** Feminine plurals, to go with "compagnies". */
const FRENCH: Record<string, string> = {
  FR: "françaises", DE: "allemandes", GB: "britanniques", ES: "espagnoles", IT: "italiennes", PT: "portugaises", CH: "suisses", BE: "belges", NL: "néerlandaises",
  US: "américaines", CA: "canadiennes", IE: "irlandaises", TR: "turques", GR: "grecques", PL: "polonaises", NO: "norvégiennes", SE: "suédoises", CN: "chinoises", JP: "japonaises", MA: "marocaines",
};
const ENGLISH: Record<string, string> = {
  FR: "French", DE: "German", GB: "British", ES: "Spanish", IT: "Italian", PT: "Portuguese", CH: "Swiss", BE: "Belgian", NL: "Dutch",
  US: "American", CA: "Canadian", IE: "Irish", TR: "Turkish", GR: "Greek", PL: "Polish", NO: "Norwegian", SE: "Swedish", CN: "Chinese", JP: "Japanese", MA: "Moroccan",
};
const FAMILY = new Map(Object.entries(families).map(([name, codes]) => [codes, name.toUpperCase().replace(/^B7/, "Boeing 7")]));

/** Names a search in a few words: the label of the filter chip and of the answer. */
export function describeCriteria({ country, airline, type, military, minFt, maxFt }: Criteria, fr: boolean): string {
  const parts: string[] = [];
  if (country) {
    const list = country.split(",");
    const adjectives = list.map((code) => (fr ? FRENCH : ENGLISH)[code]);
    const regions = new Intl.DisplayNames([fr ? "fr" : "en"], { type: "region" });
    if (adjectives.every(Boolean)) parts.push(fr ? `compagnies ${adjectives.join(" et ")}` : `${adjectives.join(" and ")} airlines`);
    else parts.push(`${fr ? "compagnies : " : "airlines: "}${list.map((code) => regions.of(code)).join(", ")}`);
  }
  if (airline) parts.push(airline);
  if (type) parts.push(FAMILY.get(type) ?? (/^[A-Z]{5,}$/.test(type) ? type[0] + type.slice(1).toLowerCase() : type));
  if (military) parts.push(fr ? "avions militaires" : "military aircraft");
  const feet = (value: number) => value.toLocaleString(fr ? "fr-FR" : "en-US") + " ft";
  if (minFt != null) parts.push((fr ? "au-dessus de " : "above ") + feet(minFt));
  if (maxFt != null) parts.push((fr ? "sous " : "below ") + feet(maxFt));
  const label = parts.join(", ");
  return label && label[0].toUpperCase() + label.slice(1);
}
