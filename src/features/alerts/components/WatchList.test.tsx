import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { onFrameRequest } from "../../map/mapCommands";
import { WatchList } from "./WatchList";
import type { LiveAircraft } from "../../../shared/types";

const inView = { icao24: "39abcd", callsign: "AFR123", baro_altitude: 10_000, on_ground: false } as LiveAircraft;

describe("WatchList", () => {
  it("explains how to add an aircraft when empty", () => {
    render(<WatchList entries={[]} live={[]} onOpen={vi.fn()} onRemove={vi.fn()} />);
    expect(screen.getByText(/Press the bookmark/)).toBeInTheDocument();
  });

  it("says which watched aircraft are in view and opens them", async () => {
    const onOpen = vi.fn();
    render(<WatchList entries={[{ icao24: "39abcd", label: "AFR123" }, { icao24: "aaaaaa", label: "N1" }]} live={[inView]} onOpen={onOpen} onRemove={vi.fn()} />);
    expect(screen.getByText(/^In view/)).toBeInTheDocument();
    expect(screen.getByText("Not in the current map view")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: /^AFR123/ }));
    expect(onOpen).toHaveBeenCalledWith({ icao24: "39abcd", label: "AFR123" }, inView);
  });

  it("removes an entry from its own button", async () => {
    const onRemove = vi.fn();
    render(<WatchList entries={[{ icao24: "aaaaaa", label: "N1" }]} live={[]} onOpen={vi.fn()} onRemove={onRemove} />);
    await userEvent.click(screen.getByRole("button", { name: "Stop watching N1" }));
    expect(onRemove).toHaveBeenCalledOnce();
  });

  it("frames only the watched aircraft that are in view, and only when there are several", async () => {
    const listener = vi.fn();
    const off = onFrameRequest(listener);
    const entries = [{ icao24: "aaa111", label: "AFR1" }, { icao24: "bbb222", label: "EZY2" }, { icao24: "ccc333", label: "BAW3" }];
    const live = [{ icao24: "aaa111", latitude: 48, longitude: 2 }, { icao24: "bbb222", latitude: 50, longitude: 4 }] as LiveAircraft[];
    const { unmount } = render(<WatchList entries={entries} live={live} onOpen={vi.fn()} onRemove={vi.fn()} />);
    await userEvent.click(screen.getByRole("button", { name: "Frame watched aircraft in view" }));
    expect(listener).toHaveBeenCalledWith({ points: [[48, 2], [50, 4]] });
    unmount();
    render(<WatchList entries={entries} live={live.slice(0, 1)} onOpen={vi.fn()} onRemove={vi.fn()} />);
    expect(screen.queryByRole("button", { name: "Frame watched aircraft in view" })).toBeNull();
    off();
  });
});
