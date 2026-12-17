import { expect, test } from "@playwright/test";
import { stubBasemap } from "./helpers/stubBasemap";

test.use({ serviceWorkers: "block", geolocation: { latitude: 48.85, longitude: 2.35 }, permissions: ["geolocation"] });

test("lists the aircraft nearest to the visitor first, measured from their position", async ({ page }, info) => {
  await stubBasemap(page);
  const now = Math.floor(Date.now() / 1000);
  const aircraft = (icao24: string, callsign: string, latitude: number, longitude: number) =>
    ({ icao24, callsign, latitude, longitude, baro_altitude: 3200, velocity: 150, true_track: 90, on_ground: false, time_position: now });
  const states = [aircraft("abc001", "FAR1", 49.05, 2.6), aircraft("abc002", "NEAR1", 48.9, 2.4)];
  await page.route("**/api/**", route => {
    const path = new URL(route.request().url()).pathname;
    return route.fulfill({ json: path === "/api/health" ? { live_available: true }
      : path === "/api/live-flights" ? { states, count: states.length, time: now }
      : path === "/api/emergencies" ? { states: [], time: now }
      : path === "/api/airports" || path === "/api/map-airports" ? []
      : { success: true, states: [], time: now } });
  });
  await page.goto("/?at=48.5,2.2,7");
  const open = page.getByRole("button", { name: "Open traffic panel" });
  if (await open.isVisible()) await open.click();
  await expect(page.locator(".flight-list .flight-card")).toHaveCount(2);
  await page.getByRole("button", { name: "Above me" }).click();
  await expect(page.getByText(/Nearest first, from your position/)).toBeVisible();
  const rows = page.getByTitle("Distance and direction from you");
  await expect(rows).toHaveCount(2);
  await expect(rows.first()).toContainText("NE");
  await expect(page.locator(".flight-list .flight-card").first()).toContainText("NEAR1");
  await page.screenshot({ path: info.outputPath("above-me.png") });
});
