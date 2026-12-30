import { expect, it } from "vitest";
import { normalize } from "./places";
import { METROS } from "./metros";
import { placeName } from "./worldRoutes";

it("writes a place in the language of the answer, whichever language it was asked in", () => {
  expect(placeName("Japon", false)).toBe("Japan");
  expect(placeName("Japan", true)).toBe("Japon");
  expect(placeName("Londres", false)).toBe("London");
  expect(placeName("london", true)).toBe("Londres");
  expect(placeName("Asie", false)).toBe("Asia");
  expect(placeName("nyc", true)).toBe("New York");
  expect(placeName("Trifouillis", true)).toBeUndefined();
});

it("writes only names Jet reads back, since its buttons repeat them as questions", () => {
  for (const [names] of METROS) for (const fr of [true, false]) {
    const written = placeName(names.split("|")[0], fr);
    if (written) expect(names.split("|"), written).toContain(normalize(written).replace(/[-']/g, " "));
  }
});
