import { translate, type TranslationKey } from "../../shared/i18n";

const terms: Partial<Record<string, TranslationKey>> = {
  CAVOK: "weatherGuide.cavok",
  BCFG: "metar.BCFG",
  NCD: "metar.NCD",
  FEW: "metar.FEW",
  SCT: "metar.SCT",
  BKN: "metar.BKN",
  OVC: "metar.OVC",
  VV: "metar.VV",
  RA: "metar.RA",
  SN: "metar.SN",
  DZ: "metar.DZ",
  BR: "metar.BR",
  FG: "metar.FG",
  SH: "metar.SH",
  TS: "metar.TS",
  FZ: "metar.FZ",
  HZ: "metar.HZ",
  GR: "metar.GR",
  VC: "metar.VC",
  NSC: "metar.NSC",
  CLR: "metar.CLR",
  SKC: "metar.SKC",
  AUTO: "metar.AUTO",
  COR: "metar.COR",
  NOSIG: "metar.NOSIG",
};

export function decode(raw: string, fr: boolean): [string, string][] {
  const words = raw.trim().replace(/=$/, "").split(/\s+/).filter(Boolean);
  const rows: [string, string][] = [];
  const t = (key: TranslationKey) => translate(key, undefined, fr ? "fr" : "en");
  for (let i = 0; i < words.length; i++) {
    const s = words[i];
    if (/^(METAR|SPECI)$/.test(s)) continue;
    if (s === "RMK") {
      rows.push([words.slice(i).join(" "), t("metar.remarks")]);
      break;
    }
    if (/^(TEMPO|BECMG|FM\d{4,6})$/.test(s)) {
      let end = i + 1;
      while (end < words.length && !/^(RMK|TEMPO|BECMG)$/.test(words[end])) end++;
      const group = words.slice(i, end);
      const heading = s === "TEMPO" ? t("metar.temporary") : s === "BECMG" ? t("metar.becoming") : t("metar.forecast");
      const details = group.slice(s.startsWith("FM") ? 0 : 1);
      const meanings = decodeGroups(details, t);
      rows.push([group.join(" "), [heading, ...meanings.map(([, meaning]) => meaning)].join(", ")]);
      i = end - 1;
      continue;
    }
    let end = i + 1;
    while (end < words.length && !/^(RMK|TEMPO|BECMG|FM\d{4,6})$/.test(words[end])) end++;
    rows.push(...decodeGroups(words.slice(i, end), t));
    i = end - 1;
  }
  return rows;
}

function decodeGroups(words: string[], t: (key: TranslationKey) => string): [string, string][] {
  const rows: [string, string][] = [];
  const term = (code: string) => {
    const key = Object.hasOwn(terms, code) && terms[code];
    return key ? t(key) : undefined;
  };
  const temp = (s: string) => Number(s.replace("M", "-")) + " °C";
  for (let i = 0; i < words.length; i++) {
    let s = words[i];
    const time = s.match(/^(FM|TL|AT)(\d{2})?(\d{2})(\d{2})$/);
    if (time) {
      const prefix = time[1] === "FM" ? t("metar.from") : time[1] === "TL" ? t("metar.until") : t("metar.at");
      rows.push([s, prefix + " " + (time[2] ? time[2] + " " : "") + time[3] + ":" + time[4] + " UTC"]);
      continue;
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
        ? t("metar.calm")
        : t("metar.wind") + " " +
          (wind[1] === "VRB" ? t("metar.variable") : wind[1] + "°") +
          ", " +
          Number(wind[2]) +
          unit +
          (wind[3] ? ", " + t("metar.gusts") + " " + wind[3] + unit : "");
    } else if (cloud) {
      const height =
        cloud[2] === "///" ? t("metar.unknownHeight") : Number(cloud[2]) * 100 + " ft";
      value = term(cloud[1]) + ", " + height + (cloud[3] ? " " + cloud[3] : "");
    } else if (runway) {
      const limit = runway[2] === "M" ? "< " : runway[2] === "P" ? "> " : "";
      const trend = runway[5] === "U" ? " ↑" : runway[5] === "D" ? " ↓" : runway[5] === "N" ? " →" : "";
      value =
        t("metar.runway") + " " +
        runway[1] +
        ", " +
        limit +
        Number(runway[3]) +
        (runway[4] ? " ft" : " m") +
        trend;
    } else if (pair)
      value =
        t("metar.temperature") + " " +
        temp(pair[1]) +
        ", " + t("metar.dewPoint") + " " +
        temp(pair[2]);
    else if (/^\d{6}Z$/.test(s))
      value = t("metar.day") + " " + s.slice(0, 2) + ", " + s.slice(2, 4) + ":" + s.slice(4, 6) + " UTC";
    else if (/^\d{4}$/.test(s))
      value =
        t("metar.visibility") + " " +
        (s === "9999" ? "≥ 10 km" : s === "0000" ? "< 50 m" : Number(s) + " m");
    else if (/^[MP]?(?:\d+|(?:\d+ )?\d+\/\d+)SM$/.test(s))
      value =
        t("metar.visibility") + " " + s.slice(0, -2).replace("M", "< ").replace("P", "> ") + " mi";
    else if (/^Q\d{4}$/.test(s)) value = "QNH " + Number(s.slice(1)) + " hPa";
    else if (/^A\d{4}$/.test(s)) value = "QNH " + (Number(s.slice(1)) / 100).toFixed(2) + " inHg";
    else if (/^\d{3}V\d{3}$/.test(s))
      value = t("metar.varying") + " " + s.replace("V", "° – ") + "°";
    else if (i <= 2 && /^[A-Z][A-Z0-9]{3}$/.test(s) && /^\d{6}Z$/.test(words[i + 1])) value = t("metar.station") + " " + s;
    else if (/^[-+]?(?:[A-Z]{2})+$/.test(s) && codes.length && codes.every(term))
      value =
        (s[0] === "-" ? t("metar.light") + " " : s[0] === "+" ? t("metar.heavy") + " " : "") +
        codes.map(term).join(", ");
    rows.push([s, value ?? t("metar.unknown")]);
  }
  return rows;
}
