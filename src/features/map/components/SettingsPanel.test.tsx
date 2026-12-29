import { render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { SettingsPanel } from "./SettingsPanel";

it("keeps the map settings compact and allows a stale favourites filter to be cleared", () => {
  const toggle = { value: true, onChange: vi.fn() };
  const props = { labels: toggle, trails: toggle, airports: toggle, favoriteCount: 0 };
  const view = render(<SettingsPanel {...props} favoritesOnly={{ ...toggle, value: false }} />);
  expect(screen.queryByText("Flight number next to each aircraft")).toBeNull();
  expect(screen.queryByText("Favourite airports only")).toBeNull();
  view.rerender(<SettingsPanel {...props} favoritesOnly={toggle} />);
  expect(screen.getByRole("switch", { name: "Favourite airports only" })).toBeChecked();
});
