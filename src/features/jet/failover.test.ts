import { expect, it, vi } from "vitest";
import { askModel, encodeRequest, resetOnlinePause } from "./askModel";

it("only requests secondary providers when the panel passes the flag", () => {
  expect(JSON.parse(encodeRequest("Q", {}, []))).not.toHaveProperty("fallback");
  expect(JSON.parse(encodeRequest("Q", {}, [], true, false, true)).fallback).toBe(true);
});

it("allows a new attempt after a short pause when secondary providers are enabled", async () => {
  const fetcher = vi.fn()
    .mockResolvedValueOnce(Response.json({ reason: "quota" }, { status: 429 }))
    .mockResolvedValue(Response.json({ answer: "ready" }));
  vi.stubGlobal("fetch", fetcher);
  vi.useFakeTimers();
  resetOnlinePause();
  try {
    const ask = () => askModel("Q", {}, [], new AbortController().signal, true, undefined, true);
    expect(await ask()).toBeNull();
    expect(await ask()).toBeNull();
    vi.advanceTimersByTime(60001);
    expect(await ask()).toEqual({ answer: "ready" });
    expect(fetcher).toHaveBeenCalledTimes(2);
  } finally {
    resetOnlinePause();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  }
});

it("rejects a provider's invented ranking and altitude", async () => {
  const { fromProposal } = await import("./criteria");
  expect(fromProposal({ do: "search", mode: "find", sort: "fastest" }, "Find a flight anywhere")).toBeUndefined();
  expect(fromProposal({ do: "search", mode: "find", sort: "fastest" }, "Find the fastest flight")?.sort).toBe("fastest");
  expect(fromProposal({ do: "search", mode: "find", minFt: 21000 }, "Find a flight anywhere")).toBeUndefined();
});
