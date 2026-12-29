import { expect, test } from "@playwright/test";

test("the disruption map filters source events and distinguishes unknown schedule coverage", async ({ page, isMobile }) => {
  if (!isMobile) await page.setViewportSize({ width: 1440, height: 900 });
  const calls: string[] = [];
  await page.route("**/api/**", route => {
    const path = new URL(route.request().url()).pathname;
    calls.push(path);
    const body = path === "/api/health" ? { live_available: true }
      : path === "/api/live-flights" ? { count: 0, states: [], time: Date.now() / 1000 }
      : path === "/api/disruptions" ? { available: true, updated: new Date().toISOString(), items: [
        { code: "SFO", airport: { icao: "KSFO", iata: "SFO", city: "San Francisco", latitude: 37.61, longitude: -122.38 },
          alerts: [{ category: "Ground Delay Programs", avg: "45 minutes" }] },
      ] }
      : [];
    return route.fulfill({ json: body });
  });
  await page.goto("/");
  if (isMobile) await page.getByRole("button", { name: /^Widgets/ }).click();
  await page.getByRole("button", { name: "Disruption map" }).click();
  const panel = page.getByRole("dialog", { name: "Airport disruptions" });
  await expect(panel).toBeVisible();
  await expect(panel.locator(".disruption-list")).toContainText("San Francisco");
  await panel.getByRole("searchbox").fill("Lyon");
  await expect(panel.getByRole("status")).toContainText("No match");
  await panel.getByRole("searchbox").clear();
  await panel.getByRole("combobox").selectOption("departure");
  await expect(panel.getByRole("status")).toContainText("No viewed board");
  expect(calls).not.toContain("/api/airport-schedule");
  await panel.getByRole("button", { name: /Close Airport disruptions/i }).click();
  await expect(panel).toBeHidden();
});
