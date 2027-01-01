import { expect, it } from "vitest";
import { dockScale } from "./dockScale";

it("grows an icon only as the mouse comes near", () => {
  expect(dockScale(0)).toBeCloseTo(1.26);
  expect(dockScale(40)).toBeLessThan(dockScale(20));
  expect(dockScale(-40)).toBe(dockScale(40));
  expect(dockScale(84)).toBe(1);
  expect(dockScale(Number.POSITIVE_INFINITY)).toBe(1);
});
