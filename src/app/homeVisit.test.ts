import { beforeEach, describe, expect, it } from "vitest";
import { opensOnHome, rememberHome } from "./homeVisit";

describe("opensOnHome", () => {
  beforeEach(() => window.localStorage.clear());
  it("greets the first visit to the bare address only", () => {
    expect(opensOnHome({ pathname: "/", search: "" })).toBe(true);
    expect(opensOnHome({ pathname: "/", search: "?at=48.5,2.2,7" })).toBe(false);
    expect(opensOnHome({ pathname: "/", search: "?icao24=39abcd" })).toBe(false);
    expect(opensOnHome({ pathname: "/embed", search: "" })).toBe(false);
  });
  it("does not greet again", () => {
    rememberHome();
    expect(opensOnHome({ pathname: "/", search: "" })).toBe(false);
  });
});
