import { expect, test } from "@playwright/test";
import { stubBasemap } from "./helpers/stubBasemap";

test("Jet filters traffic, explains a flight and falls back without repeated requests", async ({ page }) => {
  await stubBasemap(page);
  const now = Math.floor(Date.now() / 1000);
  const plane = {
    icao24: "abc123",
    callsign: "AFR123",
    aircraft_type: "A388",
    latitude: 48.5,
    longitude: 2.2,
    velocity: 200,
    vertical_rate: -5,
    time_position: now,
  };
  await page.route("**/api/**", (route) => {
    const path = new URL(route.request().url()).pathname;
    return route.fulfill({
      json: path.endsWith("live-flights")
        ? { states: [plane], time: now, count: 1 }
        : path.endsWith("flight-info")
          ? { success: true, ...plane }
          : path.includes("airports")
            ? []
            : { live_available: true, success: true },
    });
  });
  let calls = 0;
  await page.route("https://skytrace-jet.arthur-massias.workers.dev/ask", (route) => {
    calls++;
    return route.fulfill({ status: 429, json: { reason: "quota" } });
  });
  await page.goto("/?at=48.5,2.2,10");
  const jet = page.getByRole("button", { name: "Jet", exact: true });
  await expect(page.locator('[data-icao24="abc123"]').first()).toBeAttached();
  await jet.click();
  const panel = page.locator(".jet-panel");
  await panel.getByRole("button", { name: "Show A380s" }).click();
  await expect(panel.locator("p")).toContainText("1");
  await panel.getByText("Undo filter change").click();
  const ask = async (q: string) => {
    const box = panel.getByRole("textbox");
    await box.fill(q);
    await box.press("Enter");
  };
  await ask("Open AFR123");
  await expect(panel).toBeHidden();
  await jet.click();
  await panel.getByText("Explain this").click();
  await expect(panel.locator("p")).toContainText("descending");
  expect(calls).toBe(0);
  await ask("What is a winglet?");
  await expect(panel.locator("p")).toContainText("Local mode");
  await ask("What is a contrail?");
  await expect(panel).toHaveAttribute("data-mood", "puzzled");
  expect(calls).toBe(1);
  await panel.getByRole("button", { name: "Speed in km/h" }).click();
  await expect(panel.locator("p")).toContainText("720");
});

test("Jet opens compactly, reacts to typing and exposes cloud settings on demand", async ({ page }) => {
  await stubBasemap(page);
  await page.route("**/api/**", (route) => route.fulfill({ json: { states: [], count: 0, time: 1 } }));
  await page.goto("/");
  await page.getByRole("button", { name: "Jet", exact: true }).click();
  const panel = page.locator(".jet-panel");
  await expect(panel.locator(".jet-choice")).toHaveCount(3);
  await expect(panel.getByRole("checkbox")).toBeHidden();
  await panel.getByRole("textbox").fill("Why");
  await expect(panel).toHaveAttribute("data-mood", "listening");
  await panel.getByRole("button", { name: "AI settings" }).click();
  await panel.getByRole("checkbox").uncheck();
  await expect(panel.getByRole("checkbox")).not.toBeChecked();
});
