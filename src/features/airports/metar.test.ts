import { expect, test } from "vitest";
import { decode } from "./metar";
test("decodes the observation without mixing in trends", () => {
  const rows = decode("EGLL 301120Z 15012G25KT 9999 BKN008 M02/M05 Q0999 TEMPO 3000", false);
  expect(rows.flat().join(" ")).toContain("800 ft");
  expect(rows.flat().join(" ")).toContain("-5 °C");
  expect(rows.at(-1)?.[0]).toBe("TEMPO 3000");
  expect(decode("", true)).toEqual([]);
});

test("distinguishes a station ending in SM from fractional visibility", () => {
  const rows = decode("METAR KPSM 312351Z 00000KT 1 1/2SM BR M01/M02 A3001", true);
  expect(rows[0]).toEqual(["KPSM", "Station KPSM"]);
  expect(rows[3]).toEqual(["1 1/2SM", "Visibilité 1 1/2 mi"]);
  expect(decode("M1/4SM", false)[0][1]).toBe("Visibility < 1/4 mi");
});

test("explains patches of fog, unavailable height and runway visual range", () => {
  const values = decode("BCFG NCD BKN/// R27L/0600", true).map((row) => row[1]);
  expect(values[0]).toContain("brouillard");
  expect(values[1]).toContain("Aucun nuage");
  expect(values[2]).toContain("inconnue");
  expect(values[3]).toContain("27L · 600 m");
});
