import AxeBuilder from "@axe-core/playwright";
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

test("the first visit opens on the home page, then on a clear map", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator(".flight-map canvas").first()).toBeVisible();
  const home = page.getByRole("dialog", { name: "See what is flying, right now" });
  await expect(home).toBeVisible();
  await expect(home.getByRole("button", { name: "Open the map" })).toBeFocused();
  await expect(page.locator(".dock-bar")).toBeHidden();
  // Once every word of the title is in place, the page is readable in full.
  await expect.poll(() => home.locator("h1 span[aria-hidden]").evaluateAll(words => words.every(word => getComputedStyle(word).opacity === "1"))).toBe(true);
  expect((await new AxeBuilder({ page }).include(".home").analyze()).violations).toEqual([]);

  await home.getByRole("button", { name: "Open the map" }).click();
  await expect(home).toHaveCount(0);
  await expect(page.locator(".dock-bar")).toBeVisible();
  await expect(page.locator(".map-hint, .map-data-guide")).toHaveCount(0);

  // Once is enough, and the logo brings it back.
  await page.goto("/");
  await expect(page.locator(".dock-bar")).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.getByRole("button", { name: "SkyTrace home page" }).click();
  await expect(home).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("button", { name: "SkyTrace home page" })).toBeFocused();
  // The logo works again at once, while the page is still on its way out.
  await page.keyboard.press("Enter");
  await expect(home.getByRole("button", { name: "Open the map" })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(home).toHaveCount(0);
  await expect(page.locator(".dock-bar")).toBeVisible();
});

test("a link to a place skips the home page", async ({ page }) => {
  await page.goto("/?at=48.5,2.2,7");
  await expect(page.locator(".dock-bar")).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(0);
});

test("the home page leads to the search and to the airports", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: /^Find a flight/ }).click();
  await expect(page.getByRole("combobox", { name: "Search flights and airports" })).toBeFocused();
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "SkyTrace home page" }).click();
  await page.getByRole("button", { name: /^Open an airport/ }).click();
  await expect(page.getByRole("tab", { name: /^Airport/ })).toHaveAttribute("aria-selected", "true");
});

test("the tour starts from the home page and from the top bar", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Take the tour" }).click();
  const tour = page.getByRole("dialog", { name: "Welcome to SkyTrace" });
  await expect(tour).toBeVisible();
  await tour.getByRole("button", { name: "Skip", exact: true }).click();
  await expect(tour).toHaveCount(0);

  await page.getByRole("button", { name: "Show the tour" }).click();
  await tour.getByRole("button", { name: "Take the tour" }).click();
  const steps = page.getByRole("dialog");
  for (const [index, title] of ["The map", "Search", "The right panel", "A flight’s details", "The bottom bar"].entries()) {
    await expect(steps.getByRole("heading", { name: title, exact: true })).toBeVisible();
    await steps.getByRole("button", { name: index === 4 ? "Start exploring" : "Next", exact: true }).click();
  }
  await expect(steps).toHaveCount(0);
});

test("on a phone the map opens without the traffic panel", async ({ page, isMobile }) => {
  test.skip(!isMobile, "Phone layout only.");
  await page.goto("/");
  await page.getByRole("button", { name: "Open the map" }).click();
  await expect(page.locator(".flight-map canvas").first()).toBeVisible();
  const traffic = page.getByRole("complementary", { name: "Traffic", exact: true });
  await expect(traffic).toHaveCount(0);
  await page.getByRole("button", { name: /Open traffic panel/ }).click();
  await expect(traffic).toBeVisible();
  await page.getByRole("button", { name: "Collapse traffic panel" }).click();
  await expect(traffic).toHaveCount(0);
  await expect(page.getByRole("button", { name: /Open traffic panel/ })).toBeVisible();
});


test("English is the default in a French browser and Settings remembers both choices", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Open the map" }).click();
  const language = (name: string) => page.getByRole("group", { name, exact: true });
  const html = page.locator("html");
  await expect(html).toHaveAttribute("lang", "en");
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  await expect(language("Language").getByRole("button", { name: "English" })).toHaveAttribute("aria-pressed", "true");
  await language("Language").getByRole("button", { name: "French", exact: true }).click();

  await page.reload();
  await expect(html).toHaveAttribute("lang", "fr");
  await page.getByRole("button", { name: "Réglages", exact: true }).click();
  await expect(language("Langue").getByRole("button", { name: "Français" })).toHaveAttribute("aria-pressed", "true");
  await language("Langue").getByRole("button", { name: "Anglais" }).click();

  await page.reload();
  await expect(html).toHaveAttribute("lang", "en");
  await expect(page.getByRole("button", { name: "Settings", exact: true })).toBeVisible();
});
