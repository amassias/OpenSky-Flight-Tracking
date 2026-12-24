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
  // A panel springs in: measure it at rest.
  await expect.poll(async () => (await locator.first().boundingBox())?.width ?? 0, { message: `${label} width` }).toBeGreaterThanOrEqual(43.5);
  const rect = (await locator.first().boundingBox())!;
  expect(rect.width, `${label} width`).toBeGreaterThanOrEqual(43.5);
  expect(rect.height, `${label} height`).toBeGreaterThanOrEqual(43.5);
}

test("clear, panel-close and segmented controls reach 44 px on touch screens", async ({ page, isMobile }) => {
  test.skip(!isMobile, "Phone layout only.");
  await page.goto("/");
  await page.getByRole("button", { name: /^Settings/ }).click();
  const closeSettings = page.getByRole("button", { name: "Close Settings", exact: true });
  await expectTouchTarget(closeSettings, "settings panel close");
  const units = page.getByRole("group", { name: "Units" }).getByRole("button");
  await expectTouchTarget(units.first(), "segmented button");
  await expectTouchTarget(units.last(), "segmented button");
  await closeSettings.click();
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
  test(`Map dock stays uncovered at ${width}px in the ${theme} theme`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: theme });
    await page.setViewportSize({ width, height: 800 });
    await page.goto("/");
    const dock = page.locator(".map-dock");
    const bar = page.getByRole("toolbar", { name: "Map options" });
    const button = (name: string) => bar.getByRole("button", { name: new RegExp(`^${name}`) });
    const names = ["Settings", "Weather", "Filters", "Widgets"];

    for (const name of names) {
      await button(name).click();
      const panel = dock.getByRole("group", { name, exact: true });
      await expect(panel).toBeVisible();
      // The panel opens above the bar and stays on screen.
      await expect.poll(async () => {
        const [barBox, panelBox] = await Promise.all([bar.boundingBox(), panel.boundingBox()]);
        return Boolean(barBox && panelBox) && panelBox!.y >= 0 && panelBox!.y + panelBox!.height <= barBox!.y + 1
          && panelBox!.x >= 0 && panelBox!.x + panelBox!.width <= width;
      }).toBe(true);
      for (const other of names) {
        await expect(button(other)).toBeInViewport({ ratio: 1 });
        await expect.poll(() => button(other).evaluate(element => {
          const { left, top, right, bottom } = element.getBoundingClientRect();
          return [left + 6, right - 6].every(x => [top + 6, bottom - 6].every(y =>
            element.contains(document.elementFromPoint(x, y))));
        })).toBe(true);
      }
    }

    await button("Filters").click();
    await expect(button("Widgets")).toHaveAttribute("aria-expanded", "false");
    await expect(button("Filters")).toHaveAttribute("aria-expanded", "true");
  });
}

test("map menus fit a narrow phone and replace one another", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 600 });
  await page.goto("/");
  const filters = page.getByRole("button", { name: /^Filters/ });
  const settings = page.getByRole("button", { name: /^Settings/ });
  const nearby = page.getByRole("button", { name: "Nearby airports", exact: true });
  await filters.click();
  await expect(page.getByRole("group", { name: "Filters", exact: true })).toBeVisible();
  await settings.click();
  await expect(filters).toHaveAttribute("aria-expanded", "false");
  const panel = page.getByRole("group", { name: "Settings", exact: true });
  await expect(panel.getByRole("group", { name: "Base map" })).toBeVisible();
  await expect.poll(async () => { const box = (await panel.boundingBox())!; return box.x >= 0 && box.x + box.width <= 320; }).toBe(true);
  await page.keyboard.press("Escape");
  await expect(settings).toBeFocused();
  await expect(panel).toHaveCount(0);
  await nearby.click();
  await expect(nearby).toHaveAttribute("aria-expanded", "true");
  await settings.click();
  await expect(nearby).toHaveAttribute("aria-expanded", "false");
  await expect(panel).toBeVisible();
});

test("a flick on the flight sheet's handle expands it, collapses it, then closes it", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 });
  await page.goto("/");
  await page.locator(".aircraft-marker-wrap").first().dispatchEvent("click");
  const sheet = page.getByRole("complementary", { name: "Selected flight details" });
  // The sheet moves between its stops: grab it once it has been still for a moment.
  const settled = () => sheet.evaluate((element) => new Promise<void>((resolve) => {
    let last = "", still = 0;
    const check = () => {
      const { top, height } = element.getBoundingClientRect();
      still = `${top}:${height}` === last ? still + 1 : 0;
      last = `${top}:${height}`;
      if (still >= 5) resolve(); else setTimeout(check, 80);
    };
    check();
  }));
  const drag = async (by: number) => {
    await settled();
    const handle = sheet.locator(".mobile-sheet-toolbar");
    await expect.poll(() => handle.evaluate(element => {
      const { x, y, width } = element.getBoundingClientRect();
      return element.contains(document.elementFromPoint(x + width / 2, y + 6));
    })).toBe(true);
    const rect = (await handle.boundingBox())!;
    const x = rect.x + rect.width / 2, y = rect.y + 6;
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x, y + by, { steps: 8 });
    await page.mouse.up();
  };
  await expect(sheet).toBeVisible();
  const height = async () => (await sheet.boundingBox())!.height;
  await settled();
  const resting = await height();
  await drag(-160);
  await expect.poll(height).toBeGreaterThan(resting + 100);
  await drag(200);
  await expect.poll(height).toBeLessThan(resting + 20);
  await drag(200);
  await expect(sheet).toHaveCount(0);
});

test("playback leaves the route button clickable between both side panels", async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 800 });
  await page.goto("/");
  await page.locator(".flight-card").first().click();
  await expect(page.getByRole("button", { name: "Playback", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Show full route", exact: true }).click({ trial: true });
});

test("opening a map panel by keyboard moves focus inside it", async ({ page }) => {
  await page.goto("/");
  const settings = page.getByRole("button", { name: "Settings", exact: true });
  await settings.focus();
  await settings.press("Enter");
  await expect(page.getByRole("button", { name: "Close Settings", exact: true })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(settings).toBeFocused();
});
