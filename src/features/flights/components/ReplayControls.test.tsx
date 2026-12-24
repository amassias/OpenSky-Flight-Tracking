import { act, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { TrackPoint } from "../../../shared/types";
import { setReplaySpeed, startReplay, stopReplay, useReplay } from "../replay";
import { ReplayControls } from "./ReplayControls";

const path: TrackPoint[] = [[1000, 48, 2, 1000, 90, false], [1100, 48.1, 2.1, 3000, 90, false]];

function Probe() { const state = useReplay(); return <div data-testid="state">{state.active ? `on ${Math.round(state.time)} ${state.playing ? "playing" : "paused"}` : "off"}</div>; }

afterEach(() => act(() => stopReplay()));

describe("ReplayControls", () => {
  it("offers nothing for a trace with fewer than two points", () => {
    const { container } = render(<ReplayControls path={[path[0]]} icao24="abc" />);
    expect(container).toBeEmptyDOMElement();
  });

  it("shows the slider at once, at the aircraft's latest point, and goes back in time as soon as it moves", () => {
    render(<><ReplayControls path={path} icao24="abc" /><Probe /></>);
    const slider = screen.getByRole("slider", { name: "Replay position" });
    expect(slider).toHaveValue("1100");
    fireEvent.change(slider, { target: { value: "1040" } });
    expect(screen.getByTestId("state")).toHaveTextContent("on 1040 paused");
  });

  it("starts at the first recorded point, pauses, scrubs and closes", async () => {
    vi.useFakeTimers({ toFake: ["requestAnimationFrame", "cancelAnimationFrame"] });
    try {
      render(<><ReplayControls path={path} icao24="abc" /><Probe /></>);
      await userEvent.click(screen.getByRole("button", { name: "Play" }));
      expect(screen.getByTestId("state")).toHaveTextContent("on 1000 playing");
      await userEvent.click(screen.getByRole("button", { name: "Pause" }));
      expect(screen.getByTestId("state")).toHaveTextContent("on 1000 paused");
      fireEvent.change(screen.getByRole("slider", { name: "Replay position" }), { target: { value: "1050" } });
      expect(screen.getByTestId("state")).toHaveTextContent("on 1050 paused");
      expect(screen.getByRole("status")).toHaveTextContent("UTC");
      await userEvent.click(screen.getByRole("button", { name: "Back to live" }));
      expect(screen.getByTestId("state")).toHaveTextContent("off");
      expect(screen.queryByRole("button", { name: "Back to live" })).not.toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });

  it("advances the clock while playing, at the chosen speed", async () => {
    vi.useFakeTimers({ toFake: ["requestAnimationFrame", "cancelAnimationFrame", "performance"] });
    try {
      render(<><ReplayControls path={path} icao24="abc" /><Probe /></>);
      act(() => { startReplay(1000); setReplaySpeed(60); });
      await act(async () => { await vi.advanceTimersByTimeAsync(500); });
      const time = Number(/on (\d+)/.exec(screen.getByTestId("state").textContent ?? "")?.[1]);
      expect(time).toBeGreaterThan(1010);
      expect(time).toBeLessThanOrEqual(1100);
    } finally {
      vi.useRealTimers();
    }
  });

  it("goes through the speeds with one button", async () => {
    render(<ReplayControls path={path} icao24="abc" />);
    act(() => setReplaySpeed(1));
    await userEvent.click(screen.getByRole("button", { name: "Speed 1×" }));
    expect(screen.getByRole("button", { name: "Speed 10×" })).toBeInTheDocument();
    act(() => setReplaySpeed(300));
    await userEvent.click(screen.getByRole("button", { name: "Speed 300×" }));
    expect(screen.getByRole("button", { name: "Speed 1×" })).toBeInTheDocument();
  });

  it("stops the replay when the component goes away", async () => {
    const { unmount } = render(<><ReplayControls path={path} icao24="abc" /><Probe /></>);
    await userEvent.click(screen.getByRole("button", { name: "Play" }));
    unmount();
    render(<Probe />);
    expect(screen.getByTestId("state").textContent).toBe("off");
  });
});
