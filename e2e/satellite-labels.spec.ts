import type { Map as GlMap } from "maplibre-gl";
import { expect, test } from "@playwright/test";

test.use({ serviceWorkers: "block" });

test("loads city labels only with satellite imagery and keeps them through zoom", async ({ page }, info) => {
  await page.route("**/api/**", route => route.fulfill({ json: [] }));
  await page.route("https://gibs.earthdata.nasa.gov/**", route => route.fulfill({ path: "public/icon-512.png", contentType: "image/png", headers: { "access-control-allow-origin": "*" } }));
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
  await expect(page.getByRole("link", { name: /NASA GIBS · \d{4}-\d{2}-\d{2}/ })).toBeVisible();
  const visibleCities = () => page.evaluate(() => {
    const gl = (window as Window & { __skytraceMap?: GlMap }).__skytraceMap;
    if (!gl?.getLayer("satellite-cities")) return 0;
    return gl.queryRenderedFeatures({ layers: ["satellite-cities"] }).length;
  });
  await expect.poll(visibleCities).toBeGreaterThan(0);
  await page.screenshot({ path: info.outputPath("satellite-z5.png") });
  await page.getByRole("button", { name: "Zoom in", exact: true }).click();
  await expect(map).toHaveAttribute("data-map-overlays", /satellite-cities/);
  await expect.poll(visibleCities).toBeGreaterThan(0);
  await page.screenshot({ path: info.outputPath("satellite-z6.png") });
});
