import { expect, test } from "@playwright/test";

// This spec is about the first visit, so it opts out of the shared "already seen" state.
test.use({ locale: "fr-FR", storageState: { cookies: [], origins: [] } });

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
  for (const [index, title] of ["The map", "Search", "The right panel", "A flight’s details", "Filters and display"].entries()) {
    await expect(tour.getByRole("heading", { name: title, exact: true })).toBeVisible();
    await tour.getByRole("button", { name: index === 4 ? "Start exploring" : "Next", exact: true }).click();
  }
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


test("English is the default in a French browser and Display remembers both choices", async ({ page }) => {
  await page.goto("/");
  const language = (name: string) => page.getByRole("group", { name, exact: true });
  const html = page.locator("html");
  await expect(html).toHaveAttribute("lang", "en");
  await page.getByRole("button", { name: "Display", exact: true }).click();
  await expect(language("Language").getByRole("button", { name: "English" })).toHaveAttribute("aria-pressed", "true");
  await language("Language").getByRole("button", { name: "French", exact: true }).click();

  await page.reload();
  await expect(html).toHaveAttribute("lang", "fr");
  await page.getByRole("button", { name: "Affichage", exact: true }).click();
  await expect(language("Langue").getByRole("button", { name: "Français" })).toHaveAttribute("aria-pressed", "true");
  await language("Langue").getByRole("button", { name: "Anglais" }).click();

  await page.reload();
  await expect(html).toHaveAttribute("lang", "en");
  await expect(page.getByRole("button", { name: "Display", exact: true })).toBeVisible();
});
