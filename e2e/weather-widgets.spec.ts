import { expect, test } from "@playwright/test";

const now = Math.floor(Date.now() / 1000);

test.beforeEach(async ({ page }) => {
  await page.route("**/api/**", route => {
    const path = new URL(route.request().url()).pathname;
    const body = path === "/api/health" ? { live_available: true }
      : path === "/api/live-flights" ? { count: 0, states: [], time: now }
      : [];
    return route.fulfill({ json: body });
  });
});

test("a weather layer survives a reload and the reset clears it", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Weather", exact: true }).click();
  const panel = page.getByRole("group", { name: "Weather", exact: true });
  const wind = panel.getByRole("switch", { name: /^Wind/ });
  await panel.getByText("Winds aloft", { exact: true }).click();
  await expect(wind).toBeChecked();
  await page.reload();
  await page.getByRole("button", { name: /^Weather/ }).click();
  await expect(wind).toBeChecked();
  await panel.getByRole("button", { name: /reset/i }).click();
  await expect(panel.getByRole("switch", { checked: true })).toHaveCount(0);
});

test("every weather thumbnail decodes when the panel opens", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Weather", exact: true }).click();
  const thumbnails = page.getByRole("group", { name: "Weather", exact: true }).locator(".weather-thumb img");
  await expect(thumbnails).toHaveCount(14);
  await expect.poll(() => thumbnails.evaluateAll((images) =>
    images.every(image => image instanceof HTMLImageElement && image.complete && image.naturalWidth > 0),
  )).toBe(true);
});

test("precipitation stays usable if its thumbnail cannot load", async ({ page }) => {
  await page.route(/\/precipitation(?:-[\w-]+)?\.webp(?:\?.*)?$/, route =>
    route.request().resourceType() === "image" ? route.abort() : route.continue(),
  );
  await page.goto("/");
  await page.getByRole("button", { name: "Weather", exact: true }).click();
  const layer = page.locator(".weather-row").filter({ has: page.getByRole("switch", { name: "Total precipitation", exact: true }) });
  await expect(layer.locator("img")).toHaveAttribute("hidden", "");
  await expect(layer.locator("img")).toBeHidden();
  await layer.getByText("Total precipitation", { exact: true }).click();
  await expect(layer.getByRole("switch")).toBeChecked();
});

test("a widget can be turned off and stays off", async ({ page, isMobile }) => {
  test.skip(isMobile, "The widget column is a desktop layout.");
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  const widgets = page.locator(".widget-column .widget");
  await expect(widgets.first()).toBeVisible();
  const before = await widgets.count();
  await page.getByRole("button", { name: /^Widgets/ }).click();
  await page.getByRole("group", { name: "Widgets", exact: true }).getByText("Emergencies worldwide", { exact: true }).click();
  await expect(widgets).toHaveCount(before - 1);
  await page.reload();
  await expect(widgets).toHaveCount(before - 1);
});
