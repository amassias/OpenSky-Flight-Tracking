import { expect, test } from "@playwright/test";

test.beforeEach(async ({ page }) => {
  await page.route("**/api/**", (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path === "/api/live-flights") return route.fulfill({ json: { count: 0, states: [], time: 1 } });
    return route.fulfill({ json: path.endsWith("airports") ? [] : { success: true } });
  });
});

test("a dock panel grows out of its icon and fades where it continues", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 420 });
  await page.goto("/?at=48.5,2.2,7");
  const trigger = page.locator(".dock-bar").getByRole("button", { name: "Settings" });
  await trigger.click();
  const panel = page.locator(".dock-popover");
  await expect(panel).toHaveCSS("transform", "none");
  const offset = await panel.evaluate(element => {
    const button = document.querySelector('.dock-bar > [aria-expanded="true"]')!.getBoundingClientRect();
    return Math.abs(element.getBoundingClientRect().left + parseFloat(getComputedStyle(element).transformOrigin) - (button.left + button.width / 2));
  });
  expect(offset).toBeLessThan(3);

  const body = page.locator(".dock-popover-body");
  test.skip(!await page.evaluate(() => CSS.supports("animation-timeline: scroll()")), "No scroll timelines in this browser");
  const fades = () => body.evaluate(element => ["--fade-start", "--fade-end"].map(name => parseFloat(getComputedStyle(element).getPropertyValue(name))));
  await expect.poll(fades).toEqual([0, 28]);
  await body.evaluate(element => element.scrollTo(0, element.scrollHeight));
  await expect.poll(fades).toEqual([28, 0]);
});
