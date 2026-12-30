import { afterEach, describe, expect, it, vi } from "vitest";
import { api } from "../../shared/api";
import { openTraffic, opensWide, takeOpeningTraffic } from "./openingTraffic";

afterEach(() => { takeOpeningTraffic(); vi.restoreAllMocks(); vi.useRealTimers(); });

describe("traffic asked as the page opens", () => {
  it("is for views wider than the Local feed", () => {
    expect(opensWide("", 1280, 800)).toBe(true);
    expect(opensWide("?at=48,5,5", 390, 844)).toBe(true);
    expect(opensWide("?at=48.9,2.5,10", 1280, 800)).toBe(false);
    // An airport or a flight opens from the default view, whatever the shared position says.
    expect(opensWide("?airport=LFPG&at=48.9,2.5,12", 1280, 800)).toBe(true);
  });

  it("is handed over once, while it is recent", async () => {
    vi.useFakeTimers();
    const world = { states: [], count: 0 } as never;
    const ask = vi.spyOn(api, "globalSnapshot").mockResolvedValue(world);
    openTraffic("?at=48.9,2.5,12", 1280, 800);
    expect(ask).not.toHaveBeenCalled();
    openTraffic("?at=48,5,5", 1280, 800);
    await expect(takeOpeningTraffic()).resolves.toBe(world);
    expect(takeOpeningTraffic()).toBeNull();
    openTraffic("?at=48,5,5", 1280, 800);
    vi.advanceTimersByTime(31_000);
    expect(takeOpeningTraffic()).toBeNull();
  });

  it("counts the margin the map asks for", () => {
    // 1440 x 900 at zoom 7.5 shows two cells and asks for six.
    expect(opensWide("?at=48.5,2.2,7.5", 1440, 900)).toBe(true);
  });

  it("forgets a failure that came before the map, so that the map asks again", async () => {
    vi.spyOn(api, "globalSnapshot").mockRejectedValue(new Error("offline"));
    openTraffic("", 1280, 800);
    await Promise.resolve();
    await Promise.resolve();
    expect(takeOpeningTraffic()).toBeNull();
  });

  it("leaves a failure to the map", async () => {
    vi.spyOn(api, "globalSnapshot").mockRejectedValue(new Error("offline"));
    openTraffic("", 1280, 800);
    await expect(takeOpeningTraffic()).rejects.toThrow("offline");
  });
});
