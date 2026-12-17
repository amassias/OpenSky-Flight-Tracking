import { expect, test } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

test.use({ serviceWorkers: "block", viewport: { width: 390, height: 844 } });

const airport = { icao: "LFPG", iata: "CDG", name: "Paris Charles de Gaulle", display_name: "CDG", country: "FR", region: "Europe", latitude: 49.01, longitude: 2.55, timezone: "Europe/Paris" };
const now = Math.floor(Date.now() / 1000);
const states = Array.from({ length: 30 }, (_, i) => ({ icao24: `39aa${String(i).padStart(2, "0")}`, callsign: `AFR${100 + i}`, latitude: 49 + i / 500, longitude: 2.5 + i / 500, on_ground: false, baro_altitude: 3000, velocity: 200, time_position: now, last_contact: now }));

test.beforeEach(async ({ page }) => {
  await page.route("**/api/**", route => {
    const path = new URL(route.request().url()).pathname;
    const body = path === "/api/health" ? { live_available: true }
      : path === "/api/live-flights" ? { states, count: states.length, time: now }
      : path === "/api/search-airports" || path === "/api/airports" || path === "/api/map-airports" ? [airport]
      : path === "/api/airport-live" ? { success: true, airport: "LFPG", time: now, provider: "adsb.lol", radius_nm: 150, aircraft_scanned: 1, routes_pending: 0, generated_at: new Date().toISOString(), arrivals: [], departures: [{ icao24: "39aa01", callsign: "AFR101", status: "departed", latitude: 49, longitude: 2.5, other_airport: "LIRF", last_seen: now }] }
      : path === "/api/airport-schedule" ? { success: true, airport: "LFPG", direction: "departure", available: true, provider: "FlightAware AeroAPI", flights: [{ ident: "AFR1", scheduled: new Date(Date.now() + 3_600_000).toISOString(), destination: "LIRF" }] }
      : { success: true, states: [], flights: [], time: now };
    return route.fulfill({ json: body });
  });
});

test("the airport board keeps its heading levels in order", async ({ page }) => {
  await page.goto("/?airport=LFPG");
  await expect(page.locator(".board-section").first()).toBeVisible();
  const results = await new AxeBuilder({ page }).withRules(["heading-order"]).analyze();
  expect(results.violations).toEqual([]);
});

test("no unreachable scroll area behind the trip planner", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("skytrace-traffic-open", "true"));
  await page.goto("/?trip=1&at=49.01,2.55,10");
  await expect(page.getByRole("dialog")).toBeVisible();
  await expect(page.locator(".flight-card").first()).toBeAttached();
  const results = await new AxeBuilder({ page }).withRules(["scrollable-region-focusable"]).analyze();
  expect(results.violations).toEqual([]);
});

test("the list is reachable by keyboard while it is still loading", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("skytrace-traffic-open", "true"));
  await page.route("**/api/live-flights**", () => new Promise(() => undefined));
  await page.goto("/?at=49.01,2.55,10");
  await expect(page.locator(".flight-list")).toBeAttached();
  const results = await new AxeBuilder({ page }).withRules(["scrollable-region-focusable"]).analyze();
  expect(results.violations).toEqual([]);
});
