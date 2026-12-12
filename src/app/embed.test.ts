import { describe, expect, it } from "vitest";
import { applyEmbedMode, embedMode } from "./embed";

describe("embedMode", () => {
  it("is on only for the /embed path", () => {
    expect(embedMode({ pathname: "/embed", search: "" })).toEqual({ embed: true, panel: false });
    expect(embedMode({ pathname: "/embed/", search: "?panel=1&at=1,2,3" })).toEqual({ embed: true, panel: true });
    expect(embedMode({ pathname: "/", search: "?panel=1" })).toEqual({ embed: false, panel: false });
  });

  it("marks the root element", () => {
    applyEmbedMode(document.documentElement, { pathname: "/embed", search: "?panel=1" });
    expect(document.documentElement.classList.contains("embed")).toBe(true);
    expect(document.documentElement.classList.contains("embed-panel")).toBe(true);
    applyEmbedMode(document.documentElement, { pathname: "/", search: "" });
    expect(document.documentElement.classList.contains("embed")).toBe(false);
  });
});
