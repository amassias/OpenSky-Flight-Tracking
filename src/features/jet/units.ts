const units = {
  ft: [0.3048, "m"], m: [1, "ft"],
  NM: [1852, "km"], km: [1000, "NM"],
  kt: [1.852, "km/h"], "km/h": [1, "kt"],
} as const;

function unit(word: string) {
  if (/^(?:ft|pieds?|feet|foot)$/.test(word)) return "ft";
  if (/^(?:m|metres?|meters?)$/.test(word)) return "m";
  if (/^(?:kt|kts|knots?|noeuds?)$/.test(word)) return "kt";
  if (/^(?:nm|nautical miles?|milles? nautiques?)$/.test(word)) return "NM";
  if (word === "km" || word === "km/h") return word;
}

/** Convert only explicit, dimensionally compatible requests. */
export function unitConversion(input: string, fr: boolean) {
  const q = input.replace(/œ/g, "oe")
    .replace(/^(?:convertis|convert|combien font|how much is|what is|what's) /, "")
    .replace(/^how many (.+?) in (.+)$/, "$2 in $1")
    .replace(/ c'est combien (?:de|en) /, " en ")
    .replace(/^(?:un|une|one|a|an) /, "1 ")
    .replace(/(\d)[ \u00a0\u202f](?=\d{3}\b)/g, "$1");
  const match = q.match(/^(\d{1,7}(?:[.,]\d+)?)\s*([a-z/]+(?: (?:miles?|nautiques?))?)(?: (?:en|in|to) ([a-z/]+(?: (?:miles?|nautiques?))?))?$/);
  if (!match) return;
  const from = unit(match[2]);
  if (!from) return;
  const to = match[3] ? unit(match[3]) : units[from][1];
  if (!to || from === to || (from === "kt" || from === "km/h") !== (to === "kt" || to === "km/h")) return;
  const value = Number(match[1].replace(fr ? "," : /,(?=\d{3}$)/, fr ? "." : "").replace(",", "."));
  const converted = value * units[from][0] / units[to][0];
  const format = (n: number) => n.toLocaleString(fr ? "fr-FR" : "en-US", { maximumFractionDigits: n < 10 ? 5 : n < 100 ? 2 : 0 });
  return `${format(value)} ${from} ≈ ${format(converted)} ${to}`;
}
