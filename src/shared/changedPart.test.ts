import { describe, expect, it } from "vitest";
import { changedPart } from "./changedPart";

const moved = (before: string, after: string) => { const { start, end } = changedPart(before, after); return after.slice(start, end); };

describe("changedPart", () => {
  it("keeps the characters two readings share on both sides", () => {
    expect(moved("9,375 ft", "9,450 ft")).toBe("450");
    expect(moved("139 airborne", "140 airborne")).toBe("40");
  });
  it("moves a word as a whole", () => {
    expect(moved("On time", "Airborne")).toBe("Airborne");
    expect(moved("Ground", "1,200 ft")).toBe("1,200 ft");
  });
  it("handles a reading that grows, shrinks or repeats", () => {
    expect(moved("99 kt", "100 kt")).toBe("100");
    expect(moved("111", "11")).toBe("");
    expect(moved("11", "111")).toBe("1");
    expect(moved("", "On time")).toBe("On time");
  });
});
