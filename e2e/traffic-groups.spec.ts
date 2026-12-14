import { expect, test } from "@playwright/test";

test.use({ serviceWorkers: "block" });

test("filters the live map and list from an operator or aircraft type ranking", async ({ page }) => {
  const now = Math.floor(Date.now() / 1000);
  const position = { latitude: 48.8, longitude: 2.4, baro_altitude: 3200, true_track: 90, velocity: 150, on_ground: false, time_position: now };
  const states = [
    { ...position, icao24: "abc001", callsign: "AFR1", airline_name: "Air France", airline_code: "AFR", aircraft_type: "A320" },
    { ...position, icao24: "abc002", callsign: "BAW1", airline_name: "British Airways", airline_code: "BAW", aircraft_type: "A320" },
    { ...position, icao24: "abc003", callsign: "AFR2", airline_name: "Air France", airline_code: "AFR", aircraft_type: "A359" },
  ];
  await page.route("**/api/**", route => {
    const path = new URL(route.request().url()).pathname;
    return route.fulfill({ json: path === "/api/health" ? { live_available: true }
      : path === "/api/live-flights" ? { states, count: states.length, time: now }
      : path === "/api/airports" || path === "/api/map-airports" ? []
      : { success: true, states: [], time: now } });
  });
  await page.goto("/?at=48.8,2.4,10");
  const openTraffic = page.getByRole("button", { name: /open traffic panel/i });
  if (await openTraffic.isVisible()) await openTraffic.click();
  const summary = page.locator(".view-summary");
  await summary.locator("summary").click();
  await summary.getByRole("button", { name: "Air France 2" }).click();
  const rows = page.locator(".flight-card");
  await expect(rows).toHaveCount(2);
  await expect(rows.filter({ hasText: "BAW1" })).toHaveCount(0);
  await expect(page.locator('.maplibregl-map [data-icao24="abc002"]')).toHaveCount(0);
  await page.getByRole("button", { name: "Remove group filter" }).click();
  await expect(rows).toHaveCount(3);
  await summary.getByRole("button", { name: "A320 2" }).click();
  await expect(rows).toHaveCount(2);
  await expect(rows.filter({ hasText: "AFR2" })).toHaveCount(0);
});
