import { expect, it } from "vitest";
import { lookupFailure } from "./lookups";

it("names an unavailable feed without claiming a clear sky", () => {
  expect(lookupFailure({ kind: "emergencies" }, true)).toMatch(/urgence.*indisponible/);
  expect(lookupFailure({ kind: "hazards", volcanoes: false }, false)).toMatch(/SIGMET.*unavailable/);
  expect(lookupFailure({ kind: "history", ident: "F-ABCD" }, true)).toContain("F-ABCD");
});
