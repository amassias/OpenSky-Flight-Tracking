import { expect, test, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

test.use({ serviceWorkers: "block" });

const airports = [
  { icao: "LFPG", iata: "CDG", name: "Paris Charles de Gaulle", display_name: "CDG", country: "FR", region: "Europe", latitude: 49.01, longitude: 2.55, timezone: "Europe/Paris" },
  { icao: "LIRF", iata: "FCO", name: "Rome Fiumicino", display_name: "FCO", country: "IT", region: "Europe", latitude: 41.8, longitude: 12.24, timezone: "Europe/Rome" },
];

async function fixture(page: Page, destination: string | null = null) {
  await page.route("**/api/**", async route => {
    const url = new URL(route.request().url());
    const query = (url.searchParams.get("q") ?? "").toLowerCase();
    const body = url.pathname === "/api/health" ? { live_available: true }
      : url.pathname === "/api/flight-info" ? { success: true, icao24: "abc123", callsign: "AFR1", departure_airport: "LFPG", arrival_airport: destination, airline_code: "AFR", aircraft_type: "A320", route_source: "callsign" }
      : url.pathname === "/api/search-airports" ? airports.filter(airport => `${airport.icao} ${airport.name}`.toLowerCase().includes(query))
      : url.pathname === "/api/airports" || url.pathname === "/api/map-airports" ? airports
      : url.pathname === "/api/emergencies" ? { states: [], time: Math.floor(Date.now() / 1000) }
      : { success: true, states: [], time: Math.floor(Date.now() / 1000) };
    await route.fulfill({ json: body });
  });
}

for (const theme of ["dark", "light"] as const) {
  test(`plans a flight from scratch and reopens it from its link (${theme})`, async ({ page }, info) => {
    await page.addInitScript(value => localStorage.setItem("skytrace-theme", JSON.stringify(value)), theme);
    await fixture(page);
    await page.goto("/");
    await page.getByRole("button", { name: "Plan my flight" }).click();
    const dialog = page.getByRole("dialog", { name: "Plan my flight" });
    await dialog.getByLabel("From").fill("paris");
    await dialog.getByRole("button", { name: /Charles de Gaulle/ }).click();
    await dialog.getByLabel("To").fill("rome");
    await dialog.getByRole("button", { name: /Fiumicino/ }).click();
    await dialog.getByLabel("Departure date and time").fill("2026-12-20T09:30");
    await dialog.getByLabel("Airline", { exact: true }).selectOption("AFR");
    await dialog.getByLabel("Aircraft").selectOption("A320");
    await expect(dialog.getByRole("link", { name: "Euro · 174-seat configuration" })).toHaveAttribute("href", "https://www.aerolopa.com/af-a320-euro");
    await expect(dialog.getByText(/Sun on the right for about \d+% of the flight\./)).toBeVisible();
    await expect(page).toHaveURL(/trip=1&from=LFPG&to=LIRF&when=2026-12-20T09:30&airline=AFR&type=A320/);
    const overflow = await dialog.evaluate(node => node.scrollWidth - node.clientWidth);
    expect(overflow).toBeLessThanOrEqual(0);
    expect((await new AxeBuilder({ page }).include(".trip-card").analyze()).violations).toEqual([]);
    await page.screenshot({ path: info.outputPath("trip.png") });

    await page.reload();
    await expect(page.getByRole("dialog").getByText(/Sun on the right/)).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(page).not.toHaveURL(/trip=1/);
  });
}

for (const destination of ["LIRF", null]) {
  test(`starts a trip from a flight with destination ${destination ?? "unknown"}`, async ({ page }) => {
    await fixture(page, destination);
    await page.goto("/?icao24=abc123");
    const trigger = page.getByRole("button", { name: "Plan a trip from this flight" });
    await trigger.click();
    const dialog = page.getByRole("dialog", { name: "Plan my flight" });
    await expect(dialog.getByLabel("From")).toHaveValue(/CDG/);
    await expect(dialog.getByLabel("To")).toHaveValue(destination ? /FCO/ : "");
    await expect(dialog.getByLabel("Departure date and time")).toHaveValue("");
    await expect(dialog.getByLabel("Airline", { exact: true })).toHaveValue("AFR");
    await expect(dialog.getByLabel("Aircraft")).toHaveValue("A320");
    await expect(dialog.getByText(/usual route/)).toBeVisible();
    const link = page.url();
    await page.keyboard.press("Escape");
    await expect(trigger).toBeFocused();
    await page.goto(link);
    await expect(dialog.getByLabel("From")).toHaveValue(/CDG/);
    await expect(dialog.getByLabel("To")).toHaveValue(destination ? /FCO/ : "");
  });
}

for (const [language, label] of [["en", "My flight"], ["fr", "Mon vol"]] as const) {
  test(`the trip entry is readable on a phone (${language})`, async ({ page }, info) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.addInitScript(value => localStorage.setItem("skytrace-language", value), language);
    await fixture(page);
    await page.goto("/");
    const button = page.locator(".trip-button");
    await expect(button.getByText(label, { exact: true })).toBeVisible();
    const box = (await button.boundingBox())!;
    expect(box.height).toBeGreaterThanOrEqual(44);
    expect(box.width).toBeGreaterThanOrEqual(44);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
    expect((await page.getByRole("combobox", { name: /Search flights|Rechercher/ }).boundingBox())!.width).toBeGreaterThan(120);
    await page.screenshot({ path: info.outputPath("trip-entry.png") });
  });
}
