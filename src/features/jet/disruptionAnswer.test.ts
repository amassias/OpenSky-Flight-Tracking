import { expect, it } from "vitest";
import { disruptionAnswer, disruptionQuery } from "./disruptionAnswer";

it("keeps a named airport separate from a national summary", () => {
  expect(disruptionQuery("perturbations à JFK ?")).toBe("jfk");
  expect(disruptionQuery("Airport disruptions")).toBe("");
  expect(disruptionQuery("Why do disruptions occur?")).toBeUndefined();
  expect(disruptionQuery("is AF125 delayed?")).toBeUndefined();
});
it("never translates an unavailable feed or missing coverage into zero disruptions", () => {
  expect(disruptionAnswer(undefined, "", true)).toContain("indisponible");
  const report = { available: true, updated: "2026-12-29T11:00:00Z", items: [
    { code: "JFK", alerts: [{ category: "Ground Stop", reason: "Wind" }] },
  ] };
  expect(disruptionAnswer(report, "cdg", true)).not.toContain("JFK");
  expect(disruptionAnswer(report, "jfk", false, Date.parse(report.updated))).toMatch(/2026-12-29.*JFK.*Wind/s);
  expect(disruptionAnswer(report, "", false, Date.parse(report.updated))).toContain("US");
});

it("does not describe a stale or future bulletin as current", () => {
  for (const delta of [-960000, 180000]) {
    const report = { available: true, updated: new Date(Date.now() + delta).toISOString(), items: [] };
    expect(disruptionAnswer(report, "", false)).toContain("out of date");
  }
});

it("recognises common scope suffixes without inventing airports", () => {
  expect(disruptionQuery("Airport disruptions today")).toBe("");
  expect(disruptionQuery("Disruptions at JFK airport")).toBe("jfk");
  expect(disruptionQuery("Disruptions in the US")).toBe("");
  expect(disruptionQuery("Perturbations à l'aéroport JFK")).toBe("jfk");
  const report = { available: true, updated: new Date().toISOString(), items: [] };
  expect(disruptionAnswer(report, "unknown", true)).toContain("couverture");
});
