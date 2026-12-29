import { expect, it } from "vitest";
import { comparisonTable } from "./comparison";

const nice = { requested: "nice", code: "NCE", weather: { temperatureC: 14, windKt: 8, windDeg: 320, visibilityM: 10_000, visibilityAtLeast: true, qnhHpa: 1021 } };
const lyon = { requested: "lyon", code: "LYS", weather: { temperatureC: 3, windKt: 4, variableWind: true, visibilityM: 1500 } };

it("sets two reports side by side and shows what one of them lacks", () => {
  expect(comparisonTable([nice, lyon], true)).toEqual({ columns: ["NCE", "LYS"], rows: [
    { label: "Température", values: ["14 °C", "3 °C"] },
    { label: "Vent", values: ["320° 8 kt", "VRB 4 kt"] },
    { label: "Visibilité", values: ["≥ 10 km", "1,5 km"] },
    { label: "QNH", values: ["1021 hPa", "—"] },
  ] });
});
it("compares nothing when a report is missing", () => {
  expect(comparisonTable([nice, { requested: "lyon", unavailable: true }], true)).toBeUndefined();
  expect(comparisonTable(undefined, true)).toBeUndefined();
});
