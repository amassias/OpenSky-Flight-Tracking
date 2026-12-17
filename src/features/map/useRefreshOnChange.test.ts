import { renderHook } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { useRefreshOnChange } from "./useRefreshOnChange";

afterEach(() => vi.useRealTimers());

it("refreshes once shortly after the last change, and never on the first render", () => {
  vi.useFakeTimers();
  const refresh = vi.fn();
  const { rerender } = renderHook(({ view }) => useRefreshOnChange(view, refresh), { initialProps: { view: "live" } });
  vi.advanceTimersByTime(1_000);
  expect(refresh).not.toHaveBeenCalled();
  rerender({ view: "alerts" });
  rerender({ view: "airport" });
  vi.advanceTimersByTime(400);
  expect(refresh).toHaveBeenCalledTimes(1);
});
