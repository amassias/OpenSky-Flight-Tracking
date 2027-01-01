import { expect, test, type Page } from "@playwright/test";

const airport = {
  icao: "LFPG", iata: "CDG", name: "Paris Charles de Gaulle", display_name: "Paris Charles de Gaulle (CDG)",
  country: "FR", region: "Île-de-France", latitude: 49.0097, longitude: 2.5479,
};

// A 1×1 PNG stands in for the Planespotters thumbnail so e2e never calls out.
const PIXEL_PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=", "base64");

async function mockApi(page: Page, options: { historyUnavailable?: boolean } = {}) {
  await page.route("https://api.planespotters.net/**", (route) => route.fulfill({
    headers: { "access-control-allow-origin": "*" },
    json: { photos: [{ id: "1", thumbnail_large: { src: "https://t.plnspttrs.net/1/1_280.jpg", size: { width: 420, height: 280 } }, link: "https://www.planespotters.net/photo/1/f-habc", photographer: "Test Photographer" }] },
  }));
  await page.route("https://t.plnspttrs.net/**", (route) => route.fulfill({ contentType: "image/png", body: PIXEL_PNG }));
  await page.route("**/api/**", async (route) => {
    const path = new URL(route.request().url()).pathname;
    let body: unknown;
    if (path === "/api/health") body = { success: true, airports_loaded: 7895, credentials_configured: true, server_time_utc: new Date().toISOString() };
    else if (path === "/api/airports" || path === "/api/search-airports" || path === "/api/map-airports") body = [airport];
    else if (path === "/api/live-flights") body = { success: true, time: 1_752_000_000, count: 1, states: [{ icao24: "39abcd", callsign: "AFR123", latitude: 49.1, longitude: 2.7, baro_altitude: 8400, velocity: 220, true_track: 72, on_ground: false, data_source: "live-nearby" }] };
    else if (path === "/api/flights" && options.historyUnavailable) body = { success: true, airport: "LFPG", airport_meta: airport, airport_name: airport.name, mode: "departure", date: "2026-07-10", date_basis: "UTC", count: 0, summary: { total: 0, live_airborne: 0, live_on_ground: 0, unique_airlines: 0 }, flights: [], source: "unavailable", notice: "OpenSky history is temporarily unavailable. Live traffic remains available on the map." };
    else if (path === "/api/flights") body = { success: true, airport: "LFPG", airport_meta: airport, airport_name: airport.name, mode: "departure", date: "2026-07-10", date_basis: "UTC", count: 1, summary: { total: 1, live_airborne: 1, live_on_ground: 0, unique_airlines: 1 }, flights: [{ icao24: "39abcd", callsign: "AFR123", airline_name: "Air France", departure_airport: "LFPG", departure_airport_name: airport.name, arrival_airport: "EGLL", arrival_airport_name: "London Heathrow", first_seen: 1_752_000_000, last_seen: 1_752_004_000, primary_time: 1_752_000_000, latitude: 49.1, longitude: 2.7, baro_altitude: 8400, velocity: 220, true_track: 72, on_ground: false, status: "airborne" }] };
    else if (path === "/api/airport-conditions") body = { success: true, airport: { ...airport, elevation_ft: 392 }, weather: { station: "LFPG", observed_at: Math.floor(Date.now() / 1000) - 600, raw: "METAR LFPG 101000Z 25006KT CAVOK 18/09 Q1021", flight_category: "VFR", wind_dir: 250, wind_kt: 6, visibility: { meters: 10000, at_least: true }, cover: "CAVOK", clouds: [], temperature_c: 18, dewpoint_c: 9, qnh_hpa: 1021 }, runways: [], favoured_runways: [], runway_basis: "no-geometry", frequencies: [], delays: null, unavailable: [], generated_at: new Date().toISOString() };
    else if (path === "/api/airport-board") body = { success: true, airport: "LFPG", time: Math.floor(Date.now() / 1000), radius_nm: 150, aircraft_scanned: 1, routes_pending: 0, generated_at: new Date().toISOString(), arrivals: [], departures: [{ icao24: "39abcd", callsign: "AFR123", airline_name: "Air France", latitude: 49.1, longitude: 2.7, baro_altitude: 8400, velocity: 220, true_track: 72, on_ground: false, phase: "departed", origin: null, destination: { icao: "EGLL", iata: "LHR", city: "London" }, distance_km: 18, route_known: true }] };
    else if (path === "/api/aircraft-history") body = { success: true, icao24: "39abcd", found: true, registration: "F-HABC", linked_icao24: [], sources: ["OpenSky aircraft database snapshots"], snapshots: { first: "2020-11", last: "2025-08", count: 11 }, airframe: { manufacturer: "Airbus", model: "A350-941", serial: "0123", built: "2020", country: "France" }, registry: { owner: "Air France", owner_country: "France" }, history: [{ source: "opensky", icao24: "39abcd", registration: "F-HABC", from: "2021-06", to: null, precision: "month", owner: "Air France", operator: "Air France", private: false, current: true }, { source: "opensky", icao24: "39abcd", registration: "F-HABC", from: "2020-11", to: "2020-11", precision: "month", owner: "Airbus Sas", operator: null, private: false, current: false }] };
    else if (path === "/api/aircraft-lookup") body = { success: true, icao24: "39abcd", registration: "F-HABC", registry: { owner: "Air France", type: "A350-941" } };
    else if (path === "/api/aircraft-flights") body = { success: true, registration: "FHABC", provider: "FlightAware AeroAPI", available: true, flights: [{ fa_flight_id: "x1", ident: "AFR23", ident_iata: "AF23", origin: { code_iata: "CDG" }, destination: { code_iata: "ICN" }, actual_out: "2026-10-08T10:00:00Z", status: "Arrived / Gate Arrival" }] };
    else if (path === "/api/flight-info") body = { success: true, icao24: "39abcd", callsign: "AFR123", airline_code: "AFR", airline_name: "Air France", departure_airport: "LFPG", departure_airport_name: airport.name, arrival_airport: "RKSI", arrival_airport_name: "Incheon International Airport", route_source: "callsign", route_provider: "ADSBDB", registration: "F-HABC", aircraft_type: "A359", aircraft_description: "AIRBUS A-350-941", aircraft_owner: "Air France", aircraft_year: "2020", aircraft_category: "A5", messages: 12345, rssi: -12.5, seen_seconds: 0.7, seen_position_seconds: 1.2, nav_modes: ["autopilot", "althold"], flightaware: { provider: "FlightAware", ident: "AFR123", actual_out: new Date(Date.now()-3600_000).toISOString(), status: "En Route", origin: { code_icao: "LFPG", name: airport.name }, destination: { code_icao: "RKSI", name: "Incheon International Airport" }, progress_percent: 64, scheduled_out: "2026-07-10T08:00:00Z", estimated_in: "2026-07-10T17:00:00Z", departure_delay: 0, route: "DCT" } };
    else if (path === "/api/track") {
      const start = Number(new URL(route.request().url()).searchParams.get("time")) || Math.floor(Date.now() / 1000) - 2000;
      body = { success: true, path_count: 3, track: { path: [[start, 49.0, 2.55, 1000, 60, false], [start + 1000, 49.1, 2.7, 5000, 70, false], [start + 1990, 49.3, 3.0, 8400, 72, false]] } };
    }
    else return route.fulfill({ status: 404, json: { success: false, error: "Not found" } });
    await route.fulfill({ json: body });
  });
}

/** Phones start map-first with the traffic panel collapsed; open it where a test reads the board. */
async function openTrafficPanel(page: Page) {
  const reopen = page.getByRole("button", { name: "Open traffic panel" });
  if (await reopen.isVisible()) await reopen.click();
}

test.beforeEach(async ({ page }) => {
  await mockApi(page);
  await page.goto("/");
});

test("searches an airport and opens a shareable flight detail", async ({ page }) => {
  await page.getByRole("combobox", { name: "Search flights and airports" }).fill("Paris");
  await page.getByRole("option", { name: /Paris Charles de Gaulle/ }).click();
  const board = page.getByRole("region", { name: "Live departures" });
  await expect(board).toBeVisible();
  const traffic = page.getByRole("complementary", { name: "Traffic" });
  await traffic.getByRole("button", { name: "Info", exact: true }).click();
  await expect(traffic.getByText("VFR", { exact: true })).toBeVisible();
  await traffic.getByRole("button", { name: /^Departures/ }).click();
  await board.locator(".board-row").filter({ hasText: "AFR123" }).click();
  await expect(page.getByRole("complementary", { name: "Selected flight details" })).toBeVisible();
  await expect(page).toHaveURL(/airport=LFPG.*icao24=39abcd/);
  const photoLink = page.locator(".aircraft-photo-link");
  await expect(photoLink).toHaveAttribute("href", "https://www.planespotters.net/photo/1/f-habc");
  await expect(page.getByText("© Test Photographer")).toBeVisible();
  await expect(page.getByText("Altitude profile")).toBeVisible();
  // The profile chart carries its own axis, so the map needs no altitude legend.
  await expect(page.locator(".altitude-legend")).toHaveCount(0);
  await page.locator(".altitude-hover-target").hover({ position: { x: 24, y: 12 } });
  await expect(page.locator(".altitude-hover-readout")).toContainText("altitude");
});

for (const [language, label] of [
  ["en", "Partial trace from SkyTrace history"],
  ["fr", "Trace partielle, historique SkyTrace"],
] as const) {
  test(`labels a SkyTrace history trace in ${language}`, async ({ page }) => {
    await page.route("**/api/track?*", (route) => {
      const now = Math.floor(Date.now() / 1000);
      return route.fulfill({ json: { success: true, path_count: 2, track: {
        icao24: "39abcd", callsign: "AFR123", source: "skytrace-history", trace_kind: "recent",
        path: [[now - 310, 49.0, 2.55, 5000, 60, false], [now - 10, 49.1, 2.7, 8400, 70, false]],
      } } });
    });
    await page.evaluate(lang => localStorage.setItem("skytrace-language", lang), language);
    await page.goto("/?view=49.1,2.7,7&icao24=39abcd");
    await expect(page.getByText(label, { exact: true })).toBeVisible();
    await expect(page.locator(".altitude-hover-target")).toBeVisible();
  });
}

test("shows the live flight and its partial trace while the recorded trace is pending", async ({ page }) => {
  let releaseRecorded = () => {};
  const recordedReady = new Promise<void>(resolve => { releaseRecorded = resolve; });
  let recordedRequested = false;
  await page.route("**/api/flight-info?*", async (route) => {
    await recordedReady;
    await route.fallback();
  });
  await page.route("**/api/track?*", async (route) => {
    const historyOnly = new URL(route.request().url()).searchParams.get("source") === "history";
    if (!historyOnly) {
      recordedRequested = true;
      await recordedReady;
    }
    const now = Math.floor(Date.now() / 1000);
    const path = [
      [now - 310, 49.0, 2.55, 5000, 60, false],
      [now - 10, 49.1, 2.7, 8400, 70, false],
    ];
    if (!historyOnly) path.unshift([now - 610, 48.9, 2.4, 3000, 55, false]);
    await route.fulfill({ json: { success: true, path_count: path.length, track: {
      icao24: "39abcd", callsign: "AFR123",
      source: historyOnly ? "skytrace-history" : "theairtraffic.com",
      trace_kind: historyOnly ? "recent" : "full",
      path,
    } } });
  });

  try {
    await page.locator(".aircraft-marker-wrap").first().dispatchEvent("click");
    await expect(page.getByRole("heading", { name: "AFR123" })).toBeVisible();
    await expect(page.locator(".live-readouts strong").first()).toBeVisible();
    await expect.poll(() => recordedRequested).toBe(true);
    await expect(page.getByText("Partial trace from SkyTrace history")).toBeVisible();
    await expect(page.locator(".altitude-hover-target")).toBeVisible();
    // A partial history trace begins wherever recording started, so it gets no origin flag.
    await expect(page.locator(".route-endpoint-start")).toHaveCount(0);
  } finally {
    releaseRecorded();
  }

  await expect(page.getByRole("link", { name: "TheAirTraffic", exact: true })).toBeVisible();
  await expect(page.getByText("Partial trace from SkyTrace history")).toHaveCount(0);
  await expect(page.locator(".route-endpoint-start")).toBeVisible();
});

for (const pointCount of [0, 1]) {
  test(`draws the history trace when the recorded request quickly returns ${pointCount} points`, async ({ page }) => {
    const now = Math.floor(Date.now() / 1000);
    await page.route("**/api/track?*", route => {
      const history = new URL(route.request().url()).searchParams.get("source") === "history";
      const path = [[now - 310, 49.0, 2.55, 5000, 60, false], [now - 10, 49.1, 2.7, 8400, 70, false]];
      return route.fulfill({ json: { success: true, track: {
        icao24: "39abcd", callsign: "AFR123",
        source: history ? "skytrace-history" : "theairtraffic.com",
        path: history ? path : path.slice(0, pointCount),
      } } });
    });

    await page.locator(".aircraft-marker-wrap").first().dispatchEvent("click");
    await expect(page.getByText("Partial trace from SkyTrace history")).toBeVisible({ timeout: 2_500 });
    await expect(page.locator(".altitude-hover-target")).toBeVisible();
  });
}

test("keeps observing a flight selected from the world snapshot and draws the browser trail", async ({ page }) => {
  const now = Math.floor(Date.now() / 1000);
  await page.route("**/api/global-snapshot*", route => route.fulfill({ json: {
    success: true, provider: "opensky", time: now, count: 1,
    fields: ["icao24", "callsign", "latitude", "longitude", "baro_altitude", "on_ground", "fix_age"],
    aircraft: [["39abcd", "AFR123", 49.1, 2.7, 8400, false, 10]],
  } }));
  await page.route("**/api/live-flights?*", route => route.fulfill({ json: {
    success: true, time: now, count: 1, states: [{
      icao24: "39abcd", callsign: "AFR123", latitude: 49.11, longitude: 2.71, baro_altitude: 8500,
      on_ground: false, time_position: now, source: "adsb.fi", data_source: "live-nearby",
    }],
  } }));
  await page.route("**/api/track?*", route => route.fulfill({ json: { success: true, track: {} } }));
  await page.goto("/?at=49.1,2.7,5");

  const selectedRefresh = page.waitForRequest(request => {
    const url = new URL(request.url());
    return url.pathname === "/api/live-flights" && url.searchParams.get("fallback") === "1"
      && Number(url.searchParams.get("lamin")) === 48.6;
  }, { timeout: 4_000 });
  await page.locator(".aircraft-marker-wrap").first().dispatchEvent("click");
  await selectedRefresh;
  await expect(page.getByText("Partial trace recorded by this browser")).toBeVisible();
  await expect(page.locator(".altitude-hover-target")).toBeVisible();
});

test("collapses the traffic panel and brings it back", async ({ page }) => {
  const panel = page.getByRole("complementary", { name: "Traffic" });
  if (!(await panel.isVisible())) await page.getByRole("button", { name: "Open traffic panel" }).click();
  await expect(panel).toBeVisible();
  await panel.getByRole("button", { name: "Collapse traffic panel" }).click();
  await expect(panel).toHaveCount(0);
  await page.getByRole("button", { name: "Open traffic panel" }).click();
  await expect(panel).toBeVisible();
});

test("closing a shared flight keeps it closed", async ({ page }) => {
  await page.goto('/?airport=LFPG&date=2026-07-10&mode=departure&icao24=39abcd');
  await expect(page.getByRole('complementary', {name: 'Selected flight details'})).toBeVisible();
  await page.getByRole('button', {name: 'Close flight details'}).click();
  await expect(page.getByRole('complementary', {name: 'Selected flight details'})).toHaveCount(0);
  await expect(page).not.toHaveURL(/icao24=/);
});

test("search suggestions dismiss when leaving the field", async ({ page }) => {
  await page.getByRole("combobox", { name: "Search flights and airports" }).click();
  await expect(page.getByRole("listbox")).toBeVisible();
  await page.locator(".flight-map").click({ position: { x: 10, y: 300 } });
  await expect(page.getByRole("listbox")).toHaveCount(0);
});

test("resolves origin and destination for a selected live aircraft", async ({ page }) => {
  // Click the hit target a user interacts with. The inner plane SVG is
  // rotated and can move under WebKit while a progressive sector settles.
  await page.locator(".aircraft-marker-wrap").first().dispatchEvent("click");
  await expect(page.getByRole("complementary", { name: "Selected flight details" })).toBeVisible();
  await expect(page.getByText("Incheon", { exact: true })).toBeVisible();
  await expect(page.getByText("F-HABC", { exact: true }).first()).toBeVisible();
  // Aircraft and Operations start collapsed to keep the panel short.
  await page.locator("summary", { hasText: /^Aircraft$/ }).click();
  await expect(page.getByText("AIRBUS A-350-941")).toBeVisible();
  await page.locator("summary", { hasText: /^Operations$/ }).click();
  await expect(page.getByText("64% complete")).toBeVisible();
});

test("draws the trace from its start up to the selected aircraft", async ({ page }) => {
  await page.locator(".aircraft-marker-wrap").first().dispatchEvent("click");
  await expect(page.locator(".route-endpoint-start")).toHaveCount(1);
  await expect(page.locator(".aircraft-marker.active")).toHaveCount(1);
  await expect(page.getByRole("button", { name: "Show full route" })).toBeEnabled();
});

test("selecting an aircraft moves the map once and then leaves it alone", async ({ page, isMobile }) => {
  test.skip(isMobile, "Desktop camera behaviour is the focus of this change.");
  await page.route("**/api/live-flights**", (route) => route.fulfill({ json: {
    success: true, time: 1_752_000_000, count: 1,
    // Inside the view below but off-centre (the list only shows visible aircraft, B62), so the camera has to travel.
    states: [{ icao24: "39abcd", callsign: "AFR123", latitude: 47.6, longitude: 5.2, baro_altitude: 8400, velocity: 220, true_track: 72, on_ground: false }],
  } }));
  await page.goto("/?at=47.6,8.5,7");
  // The settled camera is reported in the shared link.
  const centre = () => new URL(page.url()).searchParams.get("at");
  await page.getByRole("complementary", { name: "Traffic" }).getByRole("button", { name: /AFR123/ }).click();
  await expect(page.getByRole("complementary", { name: "Selected flight details" })).toBeVisible();
  await page.waitForTimeout(1_400);
  const settled = centre();
  // The route arrives after the aircraft is framed; it must not trigger a second flight.
  await page.waitForTimeout(1_500);
  expect(centre()).toBe(settled);
});

test("keeps airport results populated from the live map snapshot when history is unavailable", async ({ page }) => {
  await page.unroute("**/api/**");
  await mockApi(page, { historyUnavailable: true });
  await page.goto("/?airport=LFPG&date=2026-07-10&mode=departure&view=history");
  await expect(page.getByRole("heading", { name: "Live traffic around CDG" })).toBeVisible();
  await openTrafficPanel(page);
  await expect(page.locator(".flight-card").filter({ hasText: "AFR123" })).toBeVisible();
});

test("shows a location marker after the user grants geolocation", async ({ page, context }) => {
  await context.grantPermissions(["geolocation"]);
  await context.setGeolocation({ latitude: 49.2, longitude: 2.6, accuracy: 35 });
  await page.getByRole("button", { name: "Locate me" }).click();
  await expect(page.locator(".user-location-marker")).toHaveCount(1);
  await expect(page.locator(".maplibregl-marker").filter({ has: page.locator(".user-location-marker") })).toHaveCount(1);

  // A selected aircraft then says where it is from the visitor.
  const reopen = page.getByRole("button", { name: "Open traffic panel" });
  if (await reopen.isVisible()) await reopen.click();
  await page.getByRole("complementary", { name: "Traffic" }).getByRole("button", { name: /AFR123/ }).click();
  await expect(page.getByRole("complementary", { name: "Selected flight details" }).getByText(/ from you$/)).toBeVisible();
});

test("follows the selected aircraft until the map is dragged", async ({ page, isMobile }) => {
  test.skip(isMobile, "Dragging the map is covered on desktop pointers.");
  await page.locator(".aircraft-marker-wrap").first().dispatchEvent("click");
  const follow = page.getByRole("button", { name: "Follow selected aircraft" });
  await follow.click();
  await expect(page.getByRole("button", { name: "Stop following aircraft" })).toHaveAttribute("aria-pressed", "true");
  // Let the follow fly-in settle before grabbing the map.
  await expect(page.locator(".flight-map.map-camera-moving")).toHaveCount(0);
  await page.waitForTimeout(1_000);
  const map = page.locator(".flight-map");
  const box = (await map.boundingBox())!;
  // Grab open map away from the centred aircraft, clear of the panels.
  const start = { x: box.x + box.width / 2 + 100, y: box.y + 110 };
  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  await page.mouse.move(start.x + 120, start.y + 60, { steps: 6 });
  await page.mouse.up();
  await expect(page.getByRole("button", { name: "Follow selected aircraft" })).toHaveAttribute("aria-pressed", "false");
});

test("flags an emergency squawk above the board and on the map", async ({ page }) => {
  await page.unroute("**/api/**");
  await mockApi(page);
  await page.route("**/api/live-flights**", (route) => route.fulfill({ json: {
    success: true, time: 1_752_000_000, count: 1,
    states: [{ icao24: "3c1234", callsign: "DLH7AB", latitude: 49.05, longitude: 2.6, baro_altitude: 3000, velocity: 150, true_track: 120, on_ground: false, squawk: "7700", data_source: "live-nearby" }],
  } }));
  await page.reload();
  const alert = page.getByRole("alert").filter({ hasText: "Squawk 7700" });
  await expect(alert).toContainText("DLH7AB: General emergency");
  await expect(page.locator(".aircraft-marker.emergency")).toHaveCount(1);
  await alert.getByRole("button").click();
  await expect(page.getByRole("complementary", { name: "Selected flight details" })).toBeVisible();
});

test("filters live aircraft by registration and type, then sorts by altitude", async ({ page, isMobile }) => {
  await page.route("**/api/live-flights**", (route) => route.fulfill({ json: {
    success: true, time: 1_752_000_000, count: 2,
    states: [
      { icao24: "39abcd", callsign: "AFR123", registration: "F-HABC", aircraft_type: "A359", latitude: 49.1, longitude: 2.7, baro_altitude: 8400, velocity: 220, on_ground: false },
      { icao24: "39abce", callsign: "EZY456", registration: "G-EZAB", aircraft_type: "A320", latitude: 49.2, longitude: 2.8, baro_altitude: 10000, velocity: 240, on_ground: false },
    ],
  } }));
  await page.reload();
  await openTrafficPanel(page);
  const results = page.getByRole("region", { name: "Flight results", exact: true });
  await expect(results.getByRole("button", { name: /AFR123/ })).toBeVisible();
  await results.getByRole("textbox", { name: "Filter flights" }).fill("a359 f-habc");
  await expect(results.getByText("1 of 2 shown")).toBeVisible();
  await expect(results.getByRole("button", { name: /EZY456/ })).toHaveCount(0);
  await results.getByRole("button", { name: "Clear", exact: true }).click();
  await results.getByRole("combobox", { name: "Sort order" }).selectOption("altitude_desc");
  await expect(results.locator(".flight-card").first()).toContainText("EZY456");
  await expect(results.locator(".flight-card").last()).toContainText("AFR123");
  if (isMobile) await expect(page.locator("body")).toHaveJSProperty("scrollWidth", await page.locator("body").evaluate((body) => body.clientWidth));
});

test("recovers from an airport search error without losing the query", async ({ page }) => {
  let failed = true;
  await page.route("**/api/search-airports**", (route) => failed
    ? route.fulfill({ status: 503, json: { error: "Temporarily unavailable" } })
    : route.fulfill({ json: [airport] }));
  const input = page.getByRole("combobox", { name: "Search flights and airports" });
  await input.fill("Paris");
  await expect(page.getByText("Airport search is unavailable right now.")).toBeVisible({ timeout: 15000 });
  await expect(input).toHaveValue("Paris");
  failed = false;
  await input.fill("Charles");
  await page.getByRole("option", { name: /Paris Charles/ }).click();
  await expect(page.getByRole("region", { name: "Live departures" })).toBeVisible();
});

test("one search field serves aircraft and airports, reachable from the keyboard", async ({ page, isMobile }) => {
  test.skip(isMobile, "Keyboard shortcuts are a desktop affordance.");
  const search = page.getByRole("combobox", { name: "Search flights and airports" });
  // The shortcut listener is installed once the app has rendered; wait for that, not just for the page load.
  await expect(search).toBeVisible();
  await expect(page.locator(".map-status")).toBeVisible();
  await page.keyboard.press("ControlOrMeta+k");
  await expect(search).toBeFocused();
  await search.fill("afr");
  await expect(page.getByRole("option", { name: /AFR123/ })).toBeVisible();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("complementary", { name: "Selected flight details" })).toBeVisible();
});

test("filters hide aircraft on the map and say how many", async ({ page }) => {
  await page.route("**/api/live-flights**", (route) => route.fulfill({ json: {
    success: true, time: 1_752_000_000, count: 2,
    states: [
      { icao24: "39abcd", callsign: "AFR123", latitude: 49.1, longitude: 2.7, baro_altitude: 11000, velocity: 220, true_track: 72, on_ground: false },
      { icao24: "39abce", callsign: "EZY456", latitude: 49.2, longitude: 2.8, baro_altitude: 1000, velocity: 80, true_track: 72, on_ground: false },
    ],
  } }));
  await page.reload();
  await expect(page.locator(".aircraft-marker")).toHaveCount(2);
  await page.getByRole("button", { name: /^Filters/ }).click();
  await page.getByRole("searchbox", { name: /Airline, type or registration/ }).fill("afr");
  await expect(page.locator(".aircraft-marker")).toHaveCount(1);
  await expect(page.locator(".map-status")).toContainText("1 hidden by filters");
  await page.getByRole("button", { name: "Reset filters" }).click();
  await expect(page.locator(".aircraft-marker")).toHaveCount(2);
});

test("switching units updates the readouts", async ({ page }) => {
  await page.locator(".aircraft-marker-wrap").first().dispatchEvent("click");
  const readouts = page.getByLabel("Last reported flight readouts");
  await expect(readouts).toContainText("kt");
  await page.getByRole("button", { name: /^Settings/ }).click();
  await page.getByRole("button", { name: "m, km/h" }).click();
  await expect(readouts).toContainText("km/h");
});

test("replaces the flight drawer cleanly when another aircraft is selected", async ({ page, isMobile }) => {
  test.skip(isMobile, "Desktop flight transitions are the focus of this change.");
  await page.route("**/api/live-flights**", (route) => route.fulfill({ json: {
    success: true, time: Math.floor(Date.now() / 1000), count: 2,
    states: [
      { icao24: "39abcd", callsign: "AFR123", latitude: 49.1, longitude: 2.7, baro_altitude: 8400, velocity: 220, on_ground: false },
      { icao24: "39abce", callsign: "EZY456", latitude: 49.2, longitude: 2.8, baro_altitude: 10000, velocity: 240, on_ground: false },
    ],
  } }));
  await page.route(/\/api\/flight-info\?[^#]*icao24=39abce/, route => route.fulfill({
    json: { success: true, icao24: "39abce", callsign: "EZY456" },
  }));
  await page.reload();
  await openTrafficPanel(page);
  const board = page.getByRole("region", { name: "Flight results", exact: true });
  await board.getByRole("button", { name: /AFR123/ }).click();
  const drawer = page.getByRole("complementary", { name: "Selected flight details" });
  await expect(drawer.getByRole("heading", { name: "AFR123" })).toBeVisible();
  await page.getByRole("button", { name: "Follow selected aircraft" }).click();
  await expect(page.getByRole("button", { name: "Stop following aircraft" })).toHaveAttribute("aria-pressed", "true");
  // Follow mode can reorder the distance-sorted rows while the camera settles.
  await board.getByRole("button", { name: /EZY456/ }).press("Enter");
  await expect(drawer).toHaveCount(1);
  await expect(drawer.getByRole("heading", { name: "EZY456" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Follow selected aircraft" })).toHaveAttribute("aria-pressed", "false");
  await expect(page).toHaveURL(/icao24=39abce/);
});


test("shows who owned and operated the selected airframe, and recent flights on request", async ({ page }) => {
  await page.locator(".aircraft-marker-wrap").first().dispatchEvent("click");
  const drawer = page.getByRole("complementary", { name: "Selected flight details" });
  await expect(drawer.getByText("Aircraft history")).toBeVisible();
  await drawer.locator("summary").filter({ hasText: "Aircraft history" }).click();
  const section = drawer.locator(".airframe");
  await expect(section.locator(".airframe-registration")).toHaveText("F-HABC");
  await expect(section.getByText("Airbus A350-941")).toBeVisible();
  await expect(section.getByText("Owner today")).toBeVisible();
  await expect(section.getByText("Seen Jun 2021 – Aug 2025")).toBeVisible();
  await expect(section.getByText("Airbus Sas")).toBeVisible();
  await section.getByRole("button", { name: "Show recent flights of F-HABC" }).click();
  await expect(section.getByText("CDG → ICN")).toBeVisible();
});

test("a registration typed in the search opens that airframe's history", async ({ page, isMobile }) => {
  test.skip(isMobile, "Keyboard search is a desktop affordance.");
  const search = page.getByRole("combobox", { name: "Search flights and airports" });
  await search.fill("F-HABC");
  const option = page.getByRole("option", { name: /F-HABC/ }).filter({ hasText: "History" });
  await expect(option).toBeVisible();
  await option.click();
  const drawer = page.getByRole("complementary", { name: "Selected flight details" });
  await expect(drawer.locator(".airframe-registration")).toHaveText("F-HABC");
  await expect(page).toHaveURL(/icao24=39abcd/);
});

test('recovers approach charts after a transient outage without leaving airport Info', async ({ page }) => {
  let calls = 0;
  await page.route('**/api/airport-charts**', route => ++calls === 1
    ? route.fulfill({ status: 503, json: { error: 'temporarily unavailable' } })
    : route.fulfill({ json: [{ name: 'RNP 08L', url: 'https://example.org/RNP.pdf' }] }));
  await page.getByRole('combobox', { name: 'Search flights and airports' }).fill('Paris');
  await page.getByRole('option', { name: /Paris Charles de Gaulle/ }).click();
  await page.getByRole('complementary', { name: 'Traffic' }).getByRole('button', { name: 'Info', exact: true }).click();
  await expect(page.getByText('Approach charts (1)')).toBeVisible({ timeout: 10000 });
  expect(calls).toBe(2);
});

test('keeps the weather guide separate from actual reports and readable on mobile', async ({ page }) => {
  await page.route('**/api/airport-charts**', route => route.fulfill({ json: [
    { name: 'ILS 08L', url: 'https://example.org/08L.pdf' },
  ] }));
  await page.getByRole('combobox', { name: 'Search flights and airports' }).fill('Paris');
  await page.getByRole('option', { name: /Paris Charles de Gaulle/ }).click();
  await page.getByRole('complementary', { name: 'Traffic' }).getByRole('button', { name: 'Info', exact: true }).click();
  await page.getByText('Approach charts (1)').click();
  await expect(page.getByRole('link', { name: /ILS 08L/ })).toHaveAttribute('href', 'https://example.org/08L.pdf');
  const guide = page.locator('.weather-guide');
  await expect(guide).not.toHaveAttribute('open', '');
  await guide.locator('summary').click();
  await expect(guide.getByRole('heading', { name: 'Read a METAR' })).toBeVisible();
  await expect(guide.locator('dt').getByText('25006KT')).toBeVisible();
  await expect(guide).not.toContainText('24012G22KT');
  await expect(guide).not.toContainText("Weather badges and runway hints");
  await expect(guide.getByRole('heading', { name: 'Read a TAF' })).toBeVisible();
  await expect.poll(() => guide.evaluate(element => element.scrollWidth <= element.clientWidth + 1)).toBe(true);
  await guide.locator('summary').click();
  await expect(guide.getByRole('heading', { name: 'Read a TAF' })).not.toBeVisible();
});

test('does not request or draw a previous path for a scheduled flight without live detection', async ({ page }) => {
  const calls: string[] = [];
  page.on('request', request => calls.push(new URL(request.url()).pathname));
  await page.route('**/api/airport-schedule**', route => route.fulfill({ json: {
    success: true, airport: 'LFPG', direction: 'departure', available: true,
    flights: [{ provider: 'FlightAware', ident: 'AFR990', ident_iata: 'AF990', atc_ident: 'AFR990', registration: 'F-HABC', scheduled_out: new Date(Date.now()+20*60_000).toISOString(), origin: {code_icao:'LFPG'}, destination: {code_icao:'FAOR',city:'Johannesburg'} }],
  } }));
  await page.route('**/api/callsign-lookup**', route => route.fulfill({ json: { success:true, found:false, aircraft:null } }));
  await page.getByRole('combobox', { name: 'Search flights and airports' }).fill('Paris');
  await page.getByRole('option', { name: /Paris Charles de Gaulle/ }).click();
  await page.getByRole('button', { name: /AF990/ }).click();
  await expect(page.getByRole('heading', { name: 'AFR990' })).toBeVisible();
  await expect(page.getByText('No live position yet')).toBeVisible();
  expect(calls).not.toContain('/api/track');
  expect(calls).not.toContain('/api/flight-info');
  await expect(page.locator('.aircraft-marker-selected .aircraft-label')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Show route', exact: true })).not.toBeVisible();
});

test("watches an aircraft, finds it in the alerts tab, and stops watching", async ({ page }) => {
  await openTrafficPanel(page);
  await page.getByRole("complementary", { name: "Traffic" }).getByRole("button", { name: /AFR123/ }).click();
  await page.getByRole("button", { name: "Watch this aircraft" }).click();
  await expect(page.getByRole("button", { name: "Stop watching this aircraft" })).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: "Close flight details" }).click();
  await openTrafficPanel(page);
  await page.getByRole("tab", { name: /Alerts/ }).click();
  const watching = page.getByRole("region", { name: "Watched aircraft" });
  await expect(watching.getByText("AFR123")).toBeVisible();
  await expect(watching.getByText(/^In view/)).toBeVisible();
  await page.reload();
  await openTrafficPanel(page);
  await page.getByRole("tab", { name: /Alerts/ }).click();
  await expect(watching.getByText("AFR123")).toBeVisible();
  await watching.getByRole("button", { name: "Stop watching AFR123" }).click();
  await expect(watching.getByText(/Tap an aircraft/)).toBeVisible();
  const undo = watching.getByRole("button", { name: "Undo" });
  await expect(undo).toBeFocused();
  await undo.press("Enter");
  await expect(watching.getByRole("button", { name: /^AFR123/ })).toBeFocused();
  await page.reload();
  await openTrafficPanel(page);
  await page.getByRole("tab", { name: /Alerts/ }).click();
  await expect(watching.getByText("AFR123")).toBeVisible();
});

test("the live status lines up with the panels and stays clear of them", async ({ page, isMobile }) => {
  test.skip(isMobile, "Phones place the status above the sheet.");
  await openTrafficPanel(page);
  await page.getByRole("complementary", { name: "Traffic" }).getByRole("button", { name: /AFR123/ }).click();
  const box = async (selector: string) => (await page.locator(selector).boundingBox())!;
  await expect.poll(async () => Math.abs((await box(".map-status")).y - (await box(".details-drawer")).y)).toBeLessThanOrEqual(1);
  await expect.poll(async () => { const dock = await box(".details-drawer"); return (await box(".map-status")).x - dock.x - dock.width; }).toBeGreaterThanOrEqual(4);
});
