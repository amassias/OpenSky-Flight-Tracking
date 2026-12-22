import { describe, expect, it } from "vitest";
import { ApiError } from "../../shared/api";
import { causeFromError, describeLiveStatus, listEmptyMessage } from "./liveStatus";

describe("causeFromError", () => {
  it("reads a rate limit as the quota", () => {
    expect(causeFromError(new ApiError("limit", 429))).toBe("quota");
  });
  it("reads an upstream failure as the provider", () => {
    expect(causeFromError(new ApiError("down", 503))).toBe("provider");
    expect(causeFromError(new ApiError("bad gateway", 502))).toBe("provider");
  });
  it("reads a network failure or our own server error as the backend", () => {
    expect(causeFromError(new TypeError("Failed to fetch"))).toBe("backend");
    expect(causeFromError(new ApiError("boom", 500))).toBe("backend");
  });
});

describe("describeLiveStatus", () => {
  it("is plain when nothing is wrong", () => {
    expect(describeLiveStatus({ count: 120, cause: null, reducedCoverage: null })).toBe("120 aircraft");
  });
  it("says only what to do when the world view is behind, with no ages", () => {
    expect(describeLiveStatus({ count: 300, cause: "quota", reducedCoverage: "wide" })).toBe("300 aircraft · zoom in for live traffic");
    expect(describeLiveStatus({ count: 9000, cause: "provider", reducedCoverage: null })).toBe("9000 aircraft · updates paused");
  });
  it("keeps local traffic distinct from sectors that are delayed", () => {
    expect(describeLiveStatus({ count: 48, cause: "provider", reducedCoverage: "local" })).toBe("48 aircraft · some sectors delayed");
  });
  it("names the cause when there is nothing to show", () => {
    expect(describeLiveStatus({ count: 0, cause: "quota", reducedCoverage: null }))
      .toBe("Live traffic unavailable: OpenSky credit budget reached");
  });
});

describe("listEmptyMessage", () => {
  it("only suggests zooming out when nothing is wrong", () => {
    expect(listEmptyMessage(null)).toContain("Zoom out");
    expect(listEmptyMessage("provider")).not.toContain("Zoom out");
    expect(listEmptyMessage("provider")).toContain("OpenSky is not answering");
    expect(listEmptyMessage("backend")).toContain("SkyTrace cannot be reached");
  });
});

