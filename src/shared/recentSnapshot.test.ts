import { afterEach, expect, it, vi } from "vitest";
import { api } from "./api";
import { recentSnapshot, rememberSnapshot } from "./recentSnapshot";
import type { LiveFlightsResponse } from "./types";

const answer = (time: number, degraded = false) => ({ success: true, states: [], count: 0, time, degraded }) as unknown as LiveFlightsResponse;
afterEach(() => vi.useRealTimers());

it("reuses the Global snapshot another feature has just read", async () => {
  vi.useFakeTimers();
  const download = vi.spyOn(api, "globalSnapshot").mockResolvedValue(answer(2));
  const first = answer(1);
  rememberSnapshot(first);
  expect(await recentSnapshot()).toBe(first);
  vi.advanceTimersByTime(61_000);
  expect((await recentSnapshot()).time).toBe(2);
  expect((await recentSnapshot()).time).toBe(2);
  expect(download).toHaveBeenCalledOnce();
});

it("does not keep a degraded answer", async () => {
  vi.useFakeTimers();
  vi.advanceTimersByTime(10 * 60_000);
  const download = vi.spyOn(api, "globalSnapshot").mockResolvedValue(answer(3, true));
  await recentSnapshot();
  await recentSnapshot();
  expect(download).toHaveBeenCalledTimes(2);
});
