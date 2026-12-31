import { expect, test } from "vitest";
import { decode } from "./metar";
test("decodes the observation without mixing in trends", () => {
  const rows = decode("EGLL 301120Z 15012G25KT 9999 BKN008 M02/M05 Q0999 TEMPO 3000", false);
  expect(rows.flat().join(" ")).toContain("800 ft");
  expect(rows.flat().join(" ")).toContain("-5 °C");
  expect(rows.at(-1)?.[0]).toBe("TEMPO 3000");
  expect(decode("", true)).toEqual([]);
});
