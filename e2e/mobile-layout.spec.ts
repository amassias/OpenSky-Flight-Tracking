import { expect, test, type Page } from "@playwright/test";

// Phone layout with a sheet open: every map control must sit between the
// top bar and the map attribution, uncovered.
test.beforeEach(async ({ page }) => {
  await page.route("**/api/**", (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path === "/api/health") return route.fulfill({ json: { credentials_configured: true } });
    if (path === "/api/live-flights") {
      return route.fulfill({ json: { count: 2, time: 1, states: [0, 1].map((i) => ({ icao24: `39abc${i}`, callsign: `AFR12${i}`, latitude: 48.9 + i / 20, longitude: 2.4, true_track: 90, baro_altitude: 4000, velocity: 200, on_ground: false })) } });
    }
    if (path === "/api/track") return route.fulfill({ json: { success: true, track: { icao24: "39abc0", path: [[Math.floor(Date.now()/1000)-60, 48.8, 2.3, 3000, 90, false], [Math.floor(Date.now()/1000), 48.9, 2.4, 4000, 90, false]] } } });
    return route.fulfill({ json: path.endsWith("airports") || path === "/api/search-airports" ? [] : { success: true } });
  });
});

async function box(page: Page, selector: string) {
  return (await page.locator(selector).first().boundingBox())!;
}

test("map controls clear the top bar and the attribution with a flight open", async ({ page, isMobile }) => {
  test.skip(!isMobile, "Phone layout only.");
  await page.goto("/");
  await page.getByRole("button", { name: "Open traffic panel" }).click();
  await page.locator(".flight-card").first().click();
  await expect(page.getByRole("complementary", { name: "Selected flight details" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Show full route" })).toBeVisible();

  const topbar = await box(page, ".topbar");
  const attribution = await box(page, ".maplibregl-ctrl-attrib");
  const groups = await page.locator(".map-controls > *:visible").evaluateAll((elements) => elements.map((element) => {
    const rect = element.getBoundingClientRect();
    return { top: rect.top, bottom: rect.bottom };
  }));
  expect(groups.length).toBeGreaterThan(0);
  for (const group of groups) {
    expect(group.top).toBeGreaterThanOrEqual(topbar.y + topbar.height);
    expect(group.bottom).toBeLessThanOrEqual(attribution.y);
  }
});

// One minimum-hit-area token: every control below reaches 44 px on a touch screen.
async function expectTouchTarget(locator: ReturnType<Page["locator"]>, label: string) {
  const rect = (await locator.first().boundingBox())!;
  expect(rect, label).not.toBeNull();
  expect(rect.width, `${label} width`).toBeGreaterThanOrEqual(43.5);
  expect(rect.height, `${label} height`).toBeGreaterThanOrEqual(43.5);
}

test("clear, panel-close and segmented controls reach 44 px on touch screens", async ({ page, isMobile }) => {
  test.skip(!isMobile, "Phone layout only.");
  await page.goto("/");
  await page.getByRole("button", { name: /^Display/ }).click();
  const closeDisplay = page.getByRole("button", { name: "Close Display", exact: true });
  await expectTouchTarget(closeDisplay, "display panel close");
  const units = page.getByRole("group", { name: "Units" }).getByRole("button");
  await expectTouchTarget(units.first(), "segmented button");
  await expectTouchTarget(units.last(), "segmented button");
  await closeDisplay.click();
  await page.getByRole("combobox", { name: /search flights and airports/i }).fill("AFR");
  await expectTouchTarget(page.getByRole("button", { name: "Clear search" }), "clear search");
});

test("secondary buttons reach 44 px on touch screens", async ({ page, isMobile }) => {
  test.skip(!isMobile, "Phone layout only.");
  await page.goto("/");
  await page.getByRole("button", { name: "Open traffic panel" }).click();
  await page.getByPlaceholder("Filter this list").fill("zzzz");
  await expectTouchTarget(page.getByRole("button", { name: "Clear filters" }), "secondary button");
});

test("map icons name themselves on keyboard focus", async ({ page }) => {
  await page.goto("/");
  for (const name of ["Locate me", "Pause live traffic", "Hide panels"]) {
    const button = page.getByRole("button", { name }).first();
    await button.focus();
    const tip = await button.evaluate((element) => getComputedStyle(element, "::after").content);
    // Firefox reports the unresolved attr(aria-label) as the computed content; the rule is the same,
    // so there the tip is proven by the label it reads from.
    if (tip.includes("attr(")) {
      expect(tip, name).toBe("attr(aria-label)");
      await expect(button, name).toHaveAttribute("aria-label", name);
    } else {
      expect(tip, name).toContain(name);
    }
  }
});

for (const [width, theme] of [[390, "light"], [900, "dark"], [1280, "light"]] as const) {
  test(`Map toolbar stays uncovered at ${width}px in the ${theme} theme`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: theme });
    await page.setViewportSize({ width, height: 800 });
    await page.goto("/");
    const toolbar = page.getByRole("toolbar", { name: "Map options" });
    const filters = toolbar.getByRole("button", { name: /^Filters/ });
    const display = toolbar.getByRole("button", { name: /^Display/ });
    const layers = toolbar.getByRole("button", { name: "Layers", exact: true });

    const nearby = page.getByRole("button", { name: "Nearby airports", exact: true });

    for (const [trigger, name] of [[filters, "Filters"], [display, "Display"], [layers, "Layers"]] as const) {
      await trigger.click();
      const panel = toolbar.getByRole("group", { name, exact: true });
      await expect(panel).toBeVisible();
      // Menus align to the toolbar, below the entire button row.
      await expect.poll(async () => {
        const [filterBox, displayBox, layersBox, panelBox] = await Promise.all([
          filters.boundingBox(), display.boundingBox(), layers.boundingBox(), panel.boundingBox(),
        ]);
        if (!filterBox || !displayBox || !layersBox || !panelBox) return false;
        return panelBox.y >= Math.max(filterBox.y + filterBox.height, displayBox.y + displayBox.height, layersBox.y + layersBox.height)
          && Math.abs(panelBox.x - filterBox.x) < 1 && panelBox.width === 300;
      }).toBe(true);
      for (const button of [filters, display, layers, nearby]) {
        await expect(button).toBeInViewport({ ratio: 1 });
        await expect.poll(() => button.evaluate(element => {
          const { left, top, right, bottom } = element.getBoundingClientRect();
          return [left + 6, right - 6].every(x => [top + 6, bottom - 6].every(y =>
            element.contains(document.elementFromPoint(x, y))));
        })).toBe(true);
      }
    }

    await filters.click();
    await expect(layers).toHaveAttribute("aria-expanded", "false");
    await expect(filters).toHaveAttribute("aria-expanded", "true");
  });
}

test("map menus fit a narrow phone and replace one another", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 600 });
  await page.goto("/");
  const filters = page.getByRole("button", { name: /^Filters/ });
  const display = page.getByRole("button", { name: /^Display/ });
  const nearby = page.getByRole("button", { name: "Nearby airports", exact: true });
  await filters.click();
  await expect(page.getByRole("group", { name: "Filters", exact: true })).toBeVisible();
  await display.click();
  await expect(filters).toHaveAttribute("aria-expanded", "false");
  const panel = page.getByRole("group", { name: "Display", exact: true });
  await expect(panel).toBeVisible();
  const layers = page.getByRole("button", { name: "Layers", exact: true });
  await layers.click();
  const layerPanel = page.getByRole("group", { name: "Layers", exact: true });
  await expect(layerPanel.getByRole("group", { name: "Base map" })).toBeVisible();
  await expect(panel).toHaveCount(0);
  const bounds = (await layerPanel.boundingBox())!;
  expect(bounds.x).toBeGreaterThanOrEqual(0);
  expect(bounds.x + bounds.width).toBeLessThanOrEqual(320);
  await page.keyboard.press("Escape");
  await expect(layers).toBeFocused();
  await expect(panel).toHaveCount(0);
  await nearby.click();
  await expect(nearby).toHaveAttribute("aria-expanded", "true");
  await display.click();
  await expect(nearby).toHaveAttribute("aria-expanded", "false");
  await expect(panel).toBeVisible();
});
