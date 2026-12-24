import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useCurrentData } from "./useCurrentData";

const START = Date.parse("2026-12-24T19:00:00Z");
const seconds = () => Date.now() / 1000;
const current = (data: { time: number }, now: number) => now - data.time <= 600;
const advance = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });

beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(START); });
afterEach(() => { vi.useRealTimers(); });

describe("useCurrentData", () => {
  it("requests nothing while it is off", async () => {
    const load = vi.fn();
    const { result } = renderHook(() => useCurrentData(null, 60_000, current));
    await advance(300_000);
    expect(load).not.toHaveBeenCalled();
    expect(result.current).toEqual({ data: null, state: "loading" });
  });

  it("keeps the last answer through a failure, then drops it once it is too old", async () => {
    const first = { time: seconds() };
    const load = vi.fn().mockResolvedValueOnce(first).mockRejectedValue(new Error("down"));
    const { result } = renderHook(() => useCurrentData(load, 60_000, current));
    await advance(0);
    expect(result.current).toEqual({ data: first, state: "ok" });
    await advance(90_000);
    expect(result.current).toEqual({ data: first, state: "error" });
    await advance(600_000);
    expect(result.current).toEqual({ data: null, state: "error" });
  });

  it("reports an answer that is already too old as an error", async () => {
    const load = vi.fn().mockResolvedValue({ time: seconds() - 601 });
    const { result } = renderHook(() => useCurrentData(load, 60_000, current));
    await advance(0);
    expect(result.current).toEqual({ data: null, state: "error" });
  });

  it("aborts its request and stops when it is unmounted", async () => {
    let signal: AbortSignal | undefined;
    const load = vi.fn((given: AbortSignal) => { signal = given; return new Promise<{ time: number }>(() => {}); });
    const { unmount } = renderHook(() => useCurrentData(load, 60_000, current));
    unmount();
    expect(signal?.aborted).toBe(true);
    await advance(300_000);
    expect(load).toHaveBeenCalledTimes(1);
  });
});
