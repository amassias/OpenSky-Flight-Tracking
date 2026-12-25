import { expect, test } from "@playwright/test";
import { stubBasemap } from "./helpers/stubBasemap";

test("Jet filters traffic, explains a flight and falls back without repeated requests", async ({ page }) => {
  await stubBasemap(page);
  const now = Math.floor(Date.now() / 1000);
  const plane = {
    icao24: "abc123",
    callsign: "AFR123",
    aircraft_type: "A388",
    latitude: 48.5,
    longitude: 2.2,
    velocity: 200,
    vertical_rate: -5,
    time_position: now,
  };
  await page.route("**/api/**", (route) => {
    const path = new URL(route.request().url()).pathname;
    return route.fulfill({
      json: path.endsWith("live-flights")
        ? { states: [plane], time: now, count: 1 }
        : path.endsWith("flight-info")
          ? { success: true, ...plane }
          : path.includes("airports")
            ? []
            : { live_available: true, success: true },
    });
  });
  let calls = 0;
  await page.route("https://skytrace-jet.arthur-massias.workers.dev/ask", (route) => {
    calls++;
    return route.fulfill({ status: 429, json: { reason: "quota" } });
  });
  await page.goto("/?at=48.5,2.2,10");
  const jet = page.getByRole("button", { name: "Jet", exact: true });
  await expect(page.locator('[data-icao24="abc123"]').first()).toBeAttached();
  await jet.click();
  const panel = page.locator(".jet-panel");
  await panel.getByRole("button", { name: "Show A380s" }).click();
  await expect(panel.locator("p")).toContainText("1");
  await panel.getByText("Undo filter change").click();
  const ask = async (q: string) => {
    const box = panel.getByRole("textbox");
    await box.fill(q);
    await box.press("Enter");
  };
  await ask("Open AFR123");
  await expect(panel).toBeHidden();
  await jet.click();
  await panel.getByText("Explain this").click();
  await expect(panel.locator("p")).toContainText("descending");
  expect(calls).toBe(0);
  await ask("What is a winglet?");
  await expect(panel.locator("p")).toContainText("Online AI is unavailable");
  await ask("What is a contrail?");
  await expect(panel).toHaveAttribute("data-scene", "sleep");
  expect(calls).toBe(1);
  await panel.getByRole("button", { name: "Speed in km/h" }).click();
  await expect(panel.locator("p")).toContainText("720");
});

test("Jet opens compactly, reacts to typing and exposes cloud settings on demand", async ({ page }) => {
  await stubBasemap(page);
  await page.route("**/api/**", (route) => route.fulfill({ json: { states: [], count: 0, time: 1 } }));
  await page.goto("/");
  await page.getByRole("button", { name: "Jet", exact: true }).click();
  const panel = page.locator(".jet-panel");
  await expect(panel.locator(".jet-choice")).toHaveCount(3);
  await expect(panel.getByRole("checkbox")).toBeHidden();
  await panel.getByRole("textbox").fill("Why");
  await expect(panel).toHaveAttribute("data-scene", "listen");
  await panel.getByRole("button", { name: "AI settings" }).click();
  await panel.getByRole("checkbox").uncheck();
  await expect(panel.getByRole("checkbox")).not.toBeChecked();
});

test("Jet keeps the question in sight, shows that it is thinking and reads the airport it names", async ({ page }) => {
  await stubBasemap(page);
  const nice = { icao: "LFMN", iata: "NCE", name: "Nice Cote d'Azur Airport", city: "Nice", latitude: 43.66, longitude: 7.2, match: "name" };
  await page.route("**/api/**", (route) => {
    const url = new URL(route.request().url());
    if (url.pathname.endsWith("search-airports"))
      return route.fulfill({ json: url.searchParams.get("q") === "nice" ? [nice] : [] });
    if (url.pathname.endsWith("airport-conditions"))
      return route.fulfill({ json: { success: true, weather: { temperature_c: 14, wind_kt: 6, clouds: [] }, favoured_runways: ["04L"], delays: null } });
    return route.fulfill({ json: url.pathname.includes("airports") ? [] : { states: [], count: 0, time: 1 } });
  });
  let sent: { context: { airport?: { code: string; weather: { temperatureC: number } } } } | undefined;
  let release = () => {};
  const held = new Promise<void>((done) => (release = done));
  await page.route("https://skytrace-jet.arthur-massias.workers.dev/ask", async (route) => {
    sent = route.request().postDataJSON();
    await held;
    await route.fulfill({ json: { answer: "14 degrees in Nice." } });
  });
  await page.goto("/");
  await page.getByRole("button", { name: "Jet", exact: true }).click();
  const panel = page.locator(".jet-panel");
  const box = panel.getByRole("textbox");
  await box.fill("What is the weather in Nice?");
  await box.press("Enter");
  await expect(panel.locator(".jet-thinking")).toContainText("Thinking");
  await expect(panel).toHaveAttribute("data-scene", "think");
  await expect(panel.locator(".jet-asked")).toHaveText("What is the weather in Nice?");
  release();
  await expect(panel.locator("p")).toHaveText("14 degrees in Nice.");
  await expect(panel.locator(".jet-thinking")).toHaveCount(0);
  expect(sent?.context.airport).toMatchObject({ code: "NCE", weather: { temperatureC: 14 } });
  await expect(panel.getByRole("button", { name: "Open NCE" })).toBeVisible();
  await box.fill("Show A380s");
  await box.press("Enter");
  await expect(panel.locator("p")).toContainText("left the map as it was");
});

test("Jet changes the weather, the filters and the open flight when asked", async ({ page }) => {
  await stubBasemap(page);
  await page.route("**/api/**", (route) => {
    const url = new URL(route.request().url());
    if (url.pathname.endsWith("callsign-lookup"))
      return route.fulfill({ json: { success: true, found: true, aircraft: { icao24: "39abcd", callsign: "AFR1234", latitude: 48, longitude: 2, on_ground: false, origin_country: "France" } } });
    return route.fulfill({ json: url.pathname.includes("airports") || url.pathname.includes("search") ? [] : { states: [], count: 0, time: 1 } });
  });
  await page.route("https://skytrace-jet.arthur-massias.workers.dev/ask", (route) =>
    route.fulfill({ json: { action: { do: "weather", layers: ["clouds"], on: true } } }));
  await page.goto("/");
  const jet = page.getByRole("button", { name: "Jet", exact: true });
  await jet.click();
  const panel = page.locator(".jet-panel");
  const box = panel.getByRole("textbox");
  const say = async (text: string) => { await box.fill(text); await box.press("Enter"); };
  const stored = () => page.evaluate(() => localStorage.getItem("skytrace-weather") ?? "");
  await say("affiche la foudre");
  await expect(panel.locator(".jet-answer p")).toContainText("Lightning");
  await expect.poll(stored).toContain('"lightning":true');
  await panel.getByRole("button", { name: "Undo" }).click();
  await expect.poll(stored).toContain('"lightning":false');
  // A free phrasing goes to the model, which proposes the action the page then carries out.
  await say("it would be nice to see where the sky is covered");
  await expect(panel.locator(".jet-answer p")).toContainText("Clouds");
  await say("show planes above 30000 ft");
  await expect(panel.locator(".jet-answer p")).toContainText("left the map");
  await say("open flight AF1234");
  await expect(panel).toBeHidden();
  await expect(page.getByText("AFR1234").first()).toBeVisible();
});
