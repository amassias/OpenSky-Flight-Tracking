import { expect, test } from "@playwright/test";

// This spec is about the first visit, so it opts out of the shared "already seen" state.
test.use({ storageState: { cookies: [], origins: [] } });

test.beforeEach(async ({ page }) => {
  await page.route("**/api/**", (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path === "/api/health") return route.fulfill({ json: { credentials_configured: true } });
    if (path === "/api/live-flights") return route.fulfill({ json: { count: 0, states: [], time: 1 } });
    return route.fulfill({ json: path.endsWith("airports") || path === "/api/search-airports" ? [] : { success: true } });
  });
});

test("the first visit keeps the map clear and makes the tour available on request", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator(".flight-map canvas").first()).toBeVisible();
  await expect(page.locator(".map-hint, .map-data-guide")).toHaveCount(0);
  await expect(page.getByRole("dialog")).toHaveCount(0);

  await page.getByRole("button", { name: "Show the tour" }).click();
  const tour = page.getByRole("dialog");
  await expect(tour.getByRole("heading", { name: "Welcome to SkyTrace" })).toBeVisible();
  await tour.getByRole("button", { name: "Take the tour" }).click();
  await expect(tour.getByRole("heading", { name: "The live map" })).toBeVisible();
  await tour.getByRole("button", { name: "Skip the tour" }).click();
  await expect(tour).toHaveCount(0);
});

test("on a phone the map opens without the traffic panel", async ({ page, isMobile }) => {
  test.skip(!isMobile, "Phone layout only.");
  await page.goto("/");
  await expect(page.locator(".flight-map canvas").first()).toBeVisible();
  const traffic = page.getByRole("complementary", { name: "Traffic", exact: true });
  await expect(traffic).toHaveCount(0);
  await page.getByRole("button", { name: /Open traffic panel/ }).click();
  await expect(traffic).toBeVisible();
  await page.getByRole("button", { name: "Collapse traffic panel" }).click();
  await expect(traffic).toHaveCount(0);
  await expect(page.getByRole("button", { name: /Open traffic panel/ })).toBeVisible();
});
