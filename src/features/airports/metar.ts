const terms: Record<string, [string, string]> = {
  BCFG: ["Patches of fog", "Bancs de brouillard"],
  NCD: ["No cloud detected", "Aucun nuage détecté"],
  FEW: ["Few clouds", "Quelques nuages"],
  SCT: ["Scattered clouds", "Nuages épars"],
  BKN: ["Broken clouds", "Nuages fragmentés"],
  OVC: ["Overcast", "Ciel couvert"],
  VV: ["Vertical visibility", "Visibilité verticale"],
  RA: ["rain", "pluie"],
  SN: ["snow", "neige"],
  DZ: ["drizzle", "bruine"],
  BR: ["mist", "brume"],
  FG: ["fog", "brouillard"],
  SH: ["showers", "averses"],
  TS: ["thunderstorm", "orage"],
  FZ: ["freezing", "verglaçant"],
  HZ: ["haze", "brume sèche"],
  GR: ["hail", "grêle"],
  VC: ["nearby", "à proximité"],
  NSC: ["No significant cloud", "Pas de nuages significatifs"],
  CLR: ["No clouds detected below 12,000 ft", "Aucun nuage détecté sous 12 000 ft"],
  SKC: ["Clear sky", "Ciel dégagé"],
  AUTO: ["Automatic observation", "Observation automatique"],
  COR: ["Correction", "Correction"],
  NOSIG: ["No significant change expected", "Pas de changement significatif prévu"],
};

export function decode(raw: string, fr: boolean): [string, string][] {
  const words = raw.trim().replace(/=$/, "").split(/\s+/).filter(Boolean);
  const rows: [string, string][] = [];
  const label = (en: string, french: string) => (fr ? french : en);
  const term = (s: string) => terms[s]?.[fr ? 1 : 0];
  const temp = (s: string) => Number(s.replace("M", "-")) + " °C";
  for (let i = 0; i < words.length; i++) {
    let s = words[i];
    if (/^(METAR|SPECI)$/.test(s)) continue;
    if (/^(RMK|TEMPO|BECMG|FM\d+)$/.test(s)) {
      rows.push([
        words.slice(i).join(" "),
        s === "RMK" ? label("Remarks", "Remarques") : label("Forecast trend", "Tendance prévue"),
      ]);
      break;
    }
    if (/^\d+$/.test(s) && /^\d+\/\d+SM$/.test(words[i + 1])) s += " " + words[++i];
    const wind = s.match(/^(VRB|\d{3})(\d{2,3})(?:G(\d{2,3}))?(KT|MPS)$/);
    const cloud = s.match(/^(FEW|SCT|BKN|OVC|VV)(\d{3}|[/]{3})(CB|TCU)?$/);
    const runway = s.match(/^R(\d{2}[LCR]?)\/([MP]?)(\d{4})(FT)?([UDN])?$/);
    const pair = s.match(/^(M?\d\d)\/(M?\d\d)$/);
    const codes = s.replace(/^[-+]/, "").match(/../g) ?? [];
    let value = term(s);
    if (wind) {
      const unit = wind[4] === "KT" ? " kt" : " m/s";
      value = s.startsWith("00000")
        ? label("Calm", "Vent calme")
        : label("Wind ", "Vent ") +
          (wind[1] === "VRB" ? "variable" : wind[1] + "°") +
          ", " +
          Number(wind[2]) +
          unit +
          (wind[3] ? label(", gusts ", ", rafales ") + wind[3] + unit : "");
    } else if (cloud) {
      const height =
        cloud[2] === "///" ? label("height unknown", "hauteur inconnue") : Number(cloud[2]) * 100 + " ft";
      value = term(cloud[1]) + " · " + height + (cloud[3] ? " " + cloud[3] : "");
    } else if (runway) {
      const limit = runway[2] === "M" ? "< " : runway[2] === "P" ? "> " : "";
      const trend = runway[5] === "U" ? " ↑" : runway[5] === "D" ? " ↓" : runway[5] === "N" ? " →" : "";
      value =
        label("Runway visual range ", "Portée visuelle de piste ") +
        runway[1] +
        " · " +
        limit +
        Number(runway[3]) +
        (runway[4] ? " ft" : " m") +
        trend;
    } else if (pair)
      value =
        label("Temperature ", "Température ") +
        temp(pair[1]) +
        label(", dew point ", ", point de rosée ") +
        temp(pair[2]);
    else if (/^\d{6}Z$/.test(s))
      value = label("Day ", "Jour ") + s.slice(0, 2) + " · " + s.slice(2, 4) + ":" + s.slice(4, 6) + " UTC";
    else if (/^\d{4}$/.test(s))
      value =
        label("Visibility ", "Visibilité ") +
        (s === "9999" ? "≥ 10 km" : s === "0000" ? "< 50 m" : Number(s) + " m");
    else if (/^[MP]?(?:\d+|(?:\d+ )?\d+\/\d+)SM$/.test(s))
      value =
        label("Visibility ", "Visibilité ") + s.slice(0, -2).replace("M", "< ").replace("P", "> ") + " mi";
    else if (/^Q\d{4}$/.test(s)) value = "QNH " + Number(s.slice(1)) + " hPa";
    else if (/^A\d{4}$/.test(s)) value = "QNH " + (Number(s.slice(1)) / 100).toFixed(2) + " inHg";
    else if (/^\d{3}V\d{3}$/.test(s))
      value = label("Wind varying ", "Vent variable ") + s.replace("V", "° – ") + "°";
    else if (i <= 2 && /^[A-Z][A-Z0-9]{3}$/.test(s) && /^\d{6}Z$/.test(words[i + 1])) value = "Station " + s;
    else if (/^[-+]?(?:[A-Z]{2})+$/.test(s) && codes.length && codes.every(term))
      value =
        (s[0] === "-" ? label("Light · ", "Faible · ") : s[0] === "+" ? label("Heavy · ", "Fort · ") : "") +
        codes.map(term).join(" · ");
    rows.push([s, value ?? label("Undecoded group", "Groupe non décodé")]);
  }
  return rows;
}
