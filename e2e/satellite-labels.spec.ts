import type { Map as GlMap } from "maplibre-gl";
import { expect, test } from "@playwright/test";

test.use({ serviceWorkers: "block" });

test("loads city labels only with satellite imagery and keeps them through zoom", async ({ page }, info) => {
  const now = Math.floor(Date.now() / 1000);
  const flight = { icao24: "abc123", callsign: "AFR1", latitude: 48.8, longitude: 2.3, on_ground: false, time_position: now, baro_altitude: 2400 };
  await page.route("**/api/**", route => {
    const endpoint = new URL(route.request().url()).pathname;
    return route.fulfill({ json: endpoint === "/api/health" ? { live_available: true }
      : endpoint === "/api/live-flights" ? { count: 1, states: [flight], time: now }
      : endpoint === "/api/flight-info" ? { success: true, ...flight }
      : endpoint === "/api/track" ? { track: { icao24: "abc123", path: [] } }
      : [] });
  });
  await page.route("https://tiles.maps.eox.at/**", route => route.fulfill({ path: "public/icon-512.png", contentType: "image/png", headers: { "access-control-allow-origin": "*" } }));
  await page.goto("/?at=48.85,2.35,5");
  const map = page.locator(".maplibregl-map");
  await expect(map).not.toHaveAttribute("data-map-overlays", /satellite-cities/);
  await page.evaluate(() => localStorage.setItem("skytrace-basemap", "satellite"));
  const [loaded] = await Promise.all([
    page.waitForResponse(response => response.url().endsWith("/map/satellite-cities.json"), { timeout: 10_000 }),
    page.reload(),
  ]);
  expect(loaded.ok()).toBe(true);
  await expect(map).toHaveAttribute("data-map-overlays", /satellite-cities/);
  await expect(page.getByRole("link", { name: "Cities by Natural Earth" })).toBeVisible();
  await expect(page.getByRole("link", { name: /Sentinel-2 cloudless/ })).toBeVisible();
  const visibleCities = () => page.evaluate(() => {
    const gl = (window as Window & { __skytraceMap?: GlMap }).__skytraceMap;
    if (!gl?.getLayer("satellite-cities")) return 0;
    return gl.queryRenderedFeatures({ layers: ["satellite-cities"] }).length;
  });
  await expect.poll(visibleCities).toBeGreaterThan(0);
  const layerIds = await page.evaluate(() => (window as Window & { __skytraceMap?: GlMap }).__skytraceMap?.getStyle().layers.map(layer => layer.id));
  expect(layerIds?.indexOf("satellite")).toBeLessThan(layerIds?.indexOf("satellite-cities") ?? -1);
  await page.screenshot({ path: info.outputPath("satellite-z5.png") });
  await page.getByRole("button", { name: "Zoom in", exact: true }).click();
  await expect(map).toHaveAttribute("data-map-overlays", /satellite-cities/);
  await expect.poll(visibleCities).toBeGreaterThan(0);
  await page.screenshot({ path: info.outputPath("satellite-z6.png") });
  await page.locator('.maplibregl-map [data-icao24="abc123"]').first().click();
  await expect(page.getByRole("complementary", { name: "Selected flight details" })).toContainText("AFR1");
});

test("satellite credits stay above the mobile navigation", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript(() => localStorage.setItem("skytrace-basemap", "satellite"));
  await page.route("**/api/**", route => route.fulfill({ json: [] }));
  await page.route("https://tiles.maps.eox.at/**", route => route.fulfill({ path: "public/icon-512.png", contentType: "image/png", headers: { "access-control-allow-origin": "*" } }));
  await page.goto("/?at=48.85,2.35,5");
  const credits = page.getByRole("link", { name: /Sentinel-2 cloudless/ });
  await expect(credits).toBeVisible();
  await credits.click({ trial: true, timeout: 5000 });
});
