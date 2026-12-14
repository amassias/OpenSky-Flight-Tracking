import { expect, test, type Page } from "@playwright/test";

const start = 1_700_000_000;
const chosen = start + 320;
const link = `/?icao24=abc123&time=${start}&replay=${chosen}&callsign=AFR1`;

async function fixture(page: Page, available: boolean) {
  await page.route("**/api/**", route => {
    const path = new URL(route.request().url()).pathname;
    const data = path === "/api/track" && available
      ? { track: { icao24: "abc123", callsign: "AFR1", path: [[start, 48, 2, 9000, 90, false], [start + 600, 49, 3, 10000, 90, false]] } }
      : path === "/api/track" ? { track: { icao24: "abc123", path: [] } }
      : path === "/api/flight-info" ? { success: true, icao24: "abc123", callsign: "AFR1" }
      : path === "/api/map-airports" || path === "/api/airports" ? []
      : { states: [], time: Math.floor(Date.now() / 1000) };
    return route.fulfill({ json: data });
  });
}

test.use({ serviceWorkers: "block" });

test("opens the selected recorded episode paused at the shared instant", async ({ page }) => {
  await fixture(page, true);
  await page.goto(link);
  await expect(page.getByRole("slider", { name: "Replay position" })).toHaveValue(String(chosen));
  await expect(page.getByRole("button", { name: "Play", exact: true })).toBeVisible();
  await expect(page.locator(".replay-gap")).toBeVisible();
  await expect(page).toHaveURL(/replay=1700000320/);
});

test("shows an unavailable recording without opening a different flight's trace", async ({ page }) => {
  await fixture(page, false);
  await page.goto(link);
  await expect(page.getByText("No recording is available for this flight.")).toBeVisible();
  await expect(page.getByRole("slider", { name: "Replay position" })).toHaveCount(0);
});
