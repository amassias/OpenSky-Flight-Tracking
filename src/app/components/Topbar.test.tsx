import { act, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { Topbar } from "./Topbar";

function renderTopbar(props: Partial<React.ComponentProps<typeof Topbar>> = {}) {
  render(<Topbar healthPending={false} health={{ success: true, credentials_configured: true } as never} theme="dark"
    onToggleTheme={vi.fn()} {...props} />);
}

describe("Topbar", () => {
  it("uses the app symbol beside the accessible SkyTrace name", () => {
    renderTopbar();
    expect(screen.getByText("SkyTrace").parentElement?.querySelector("img")).toHaveAttribute("src", "/favicon.svg");
  });
  it("hosts the global search in its centre", () => {
    renderTopbar({ search: <div role="search">Global search</div> });
    expect(screen.getByRole("search")).toBeInTheDocument();
  });

  it("leaves a healthy feed to the map's status line", () => {
    renderTopbar();
    expect(screen.queryByText("Live")).not.toBeInTheDocument();
  });

  it("shows a pause even if the last live round was delayed", () => {
    renderTopbar({ livePaused: true, liveCause: "provider" });
    expect(screen.getByLabelText("Connection status")).toHaveTextContent("Paused");
    expect(screen.getByText("Paused")).toHaveClass("is-warning");
  });

  it("distinguishes a failed health check from history-only mode", () => {
    renderTopbar({ health: undefined, healthFailed: true });
    expect(screen.getByLabelText("Connection status")).toHaveTextContent("Unavailable");
  });

  it("says when only recorded history is available", () => {
    renderTopbar({ health: { success: true, credentials_configured: false, live_available: false } as never });
    expect(screen.getByText("History only")).toBeInTheDocument();
  });
});

describe("Topbar connection", () => {
  it("says Offline when the browser loses its connection", async () => {
    renderTopbar();
    vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    act(() => { window.dispatchEvent(new Event("offline")); });
    expect(await screen.findByText("Offline")).toBeInTheDocument();
  });
});

it("does not label a degraded feed as Live just because health is available", () => {
  renderTopbar({ liveCause: "provider" });
  expect(screen.getByLabelText("Connection status")).toHaveTextContent("Delayed");
});
