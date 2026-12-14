import { expect, test } from "@playwright/test";

test.use({ serviceWorkers: "block" });

test("shares the current camera and filters without changing the recipient's preferences", async ({ page, context, browser, baseURL }, info) => {
  test.skip(info.project.name !== "chromium", "This test reads Chromium's permission-gated clipboard.");
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.route("**/api/**", route => route.fulfill({ json: [] }));
  await page.goto("/?at=49.010,2.550,10");
  await page.getByRole("button", { name: "Filters", exact: true }).click();
  await page.locator('.map-toolbar input[type="search"]').fill("A380");
  await page.getByRole("button", { name: "Copy filtered map link" }).click();
  await expect(page.getByText("Filtered map link copied.")).toBeVisible();
  const link = await page.evaluate(() => navigator.clipboard.readText());
  expect(new URL(link).searchParams.get("at")).toBeTruthy();

  const recipient = await browser.newContext({ baseURL, serviceWorkers: "block", storageState: {
    cookies: [],
    origins: [{ origin: baseURL!, localStorage: [{ name: "skytrace-onboarded", value: "true" }] }],
  } });
  try {
    const shared = await recipient.newPage();
    await shared.route("**/api/**", route => route.fulfill({ json: [] }));
    await shared.goto(link);
    await shared.getByRole("button", { name: /^Filters/ }).click();
    await expect(shared.locator('.map-toolbar input[type="search"]')).toHaveValue("A380");
    expect(await shared.evaluate(() => localStorage.getItem("skytrace-filters"))).toBeNull();
    await shared.goto("/");
    await shared.getByRole("button", { name: "Filters", exact: true }).click();
    await expect(shared.locator('.map-toolbar input[type="search"]')).toHaveValue("");
  } finally {
    await recipient.close();
  }
});
