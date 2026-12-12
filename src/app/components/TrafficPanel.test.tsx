import { act, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { setLanguage } from "../../shared/i18n";
import { TrafficPanel } from "./TrafficPanel";

afterEach(() => { act(() => setLanguage("en")); window.localStorage.clear(); });

function renderPanel() {
  return render(<TrafficPanel tab="live" onTabChange={vi.fn()} onClose={vi.fn()} mobile={false} airportLabel={null} live={null} airport={null} alerts={null} />);
}

describe("TrafficPanel language", () => {
  it("shows English tabs by default and French after the language changes", async () => {
    renderPanel();
    expect(screen.getByRole("tab", { name: /In view/ })).toBeInTheDocument();
    act(() => setLanguage("fr"));
    await waitFor(() => expect(screen.getByRole("tab", { name: /À l’écran/ })).toBeInTheDocument());
    expect(screen.getByRole("tab", { name: /Alertes/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Réduire le panneau de trafic" })).toBeInTheDocument();
  });
});
