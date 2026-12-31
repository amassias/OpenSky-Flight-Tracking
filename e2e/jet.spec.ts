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
  const ask = async (q: string) => {
    const box = panel.getByRole("textbox");
    await box.fill(q);
    await box.press("Enter");
  };
  await ask("Show A380s");
  await expect(panel.locator(".jet-answer p").last()).toContainText("shows one aircraft: A380");
  await expect(page.locator(".map-clear")).toContainText("A380");
  await panel.getByRole("button", { name: "Undo" }).click();
  await expect(page.locator(".map-clear")).toHaveCount(0);
  await ask("Open AFR123");
  await expect(panel).toBeHidden();
  await jet.click();
  await panel.getByText("What it’s doing").click();
  await expect(panel.locator(".jet-answer p").last()).toContainText("descending");
  // Read from the positions: no model needed.
  expect(calls).toBe(0);
  await ask("What is a winglet?");
  await expect(panel.getByRole("link", { name: "NASA" })).toBeVisible();
  await ask("What is a flap?");
  await expect(panel.locator(".jet-answer p").last()).toContainText("Online AI is unavailable");
  await ask("What is a contrail?");
  await expect(panel).toHaveAttribute("data-scene", "sleep");
  expect(calls).toBe(1);
  await ask("Speed in km/h");
  await expect(panel.locator(".jet-answer p").last()).toContainText("720");
});

test("Jet opens compactly, reacts to typing and keeps AI controls out of history", async ({ page }) => {
  await stubBasemap(page);
  const time = Math.floor(Date.now() / 1000);
  const plane = { icao24: "abc123", callsign: "AFR123", latitude: 48.5, longitude: 2.2, time_position: time };
  await page.route("**/api/**", (route) => route.fulfill({ json: route.request().url().includes("airports") ? [] : { states: [plane], count: 1, time, live_available: true } }));
  await page.goto("/?at=48.5,2.2,10");
  await page.getByRole("button", { name: "Jet", exact: true }).click();
  const panel = page.locator(".jet-panel");
  await expect(panel.locator(".jet-choice")).toHaveCount(3);
  await expect(panel.getByRole("switch")).toHaveCount(0);
  await panel.getByRole("textbox").fill("Why");
  await expect(panel).toHaveAttribute("data-scene", "listen");
  await panel.getByRole("button", { name: "History", exact: true }).click();
  await expect(panel.locator(".jet-history")).toBeVisible();
  await expect(panel.getByRole("switch")).toHaveCount(0);
  await expect(panel).not.toContainText("Cloudflare");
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
    return route.fulfill({ json: url.pathname.includes("airports") ? [] : { states: [], count: 0, time: 1, live_available: true } });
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
  await expect(panel.locator(".jet-answer p").last()).toHaveText("14 degrees in Nice.");
  await expect(panel.locator(".jet-thinking")).toHaveCount(0);
  expect(sent).toHaveProperty("fallback", true);
  expect(sent?.context.airport).toMatchObject({ code: "NCE", weather: { temperatureC: 14 } });
  await expect(panel.getByRole("button", { name: "Open NCE" })).toBeVisible();
  await expect(panel.locator(".jet-title small")).toHaveText("0 aircraft in view");
  await box.fill("Show A380s");
  await box.press("Enter");
  await expect(panel.locator(".jet-answer p").last()).toContainText("left the map as it was");
});

test("Jet changes the weather, the filters and the open flight when asked", async ({ page }) => {
  await stubBasemap(page);
  await page.route("**/api/**", (route) => {
    const url = new URL(route.request().url());
    if (url.pathname.endsWith("callsign-lookup"))
      return route.fulfill({ json: { success: true, found: true, aircraft: { icao24: "39abcd", callsign: "AFR1234", latitude: 48, longitude: 2, time_position: Date.now() / 1000, on_ground: false, origin_country: "France" } } });
    return route.fulfill({ json: url.pathname.includes("airports") || url.pathname.includes("search") ? [] : { states: [], count: 0, time: 1, live_available: true } });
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
  await expect(panel.locator(".jet-answer p").last()).toContainText("Lightning");
  await expect.poll(stored).toContain('"lightning":true');
  // The question was in French, so is what comes with its answer.
  await panel.getByRole("button", { name: "Annuler" }).click();
  await expect.poll(stored).toContain('"lightning":false');
  // A free phrasing goes to the model, which proposes the action the page then carries out.
  await say("it would be nice to see where the sky is covered");
  await expect(panel.locator(".jet-answer p").last()).toContainText("Clouds");
  await say("show planes above 30000 ft");
  await expect(panel.locator(".jet-answer p").last()).toContainText("left the map");
  await say("open flight AF1234");
  await expect(panel).toBeHidden();
  await expect(page.getByText("AFR1234").first()).toBeVisible();
});

test("Jet finds French operators locally, saves a thread and clears filters under search",async({page})=>{
  await stubBasemap(page);
  const time=Math.floor(Date.now()/1000);
  const states=["AFR123","DLH150","ZZZ007","AFR999"].map((callsign,i)=>({
    callsign,icao24:"abc12"+i,latitude:i===3?10:48.5,longitude:2.2+i*.05,time_position:time,aircraft_type:"A320",departure_airport:"LFPG"
  }));
  await page.route("**/api/**",route=>route.fulfill({json:route.request().url().includes("airports")?[]:{states,time,count:4,live_available:true,success:true}}));
  let calls=0;
  await page.route("**/ask",route=>{calls++;return route.abort()});
  await page.goto("/?at=48.5,2.2,10");
  const jet=page.getByRole("button",{name:"Jet",exact:true});
  await expect(page.locator('[data-icao24="abc120"]').first()).toBeAttached();
  await jet.click();
  const panel=page.locator(".jet-panel");
  const ask=async(q:string)=>{
    const input=panel.getByRole("textbox");
    await input.fill(q);
    await input.press("Enter");
  };
  await ask("tu peux trouver un vol d'une comapgnie française ici");
  await expect(panel.locator(".jet-result").last()).toContainText("AFR123");
  await expect(panel.locator(".jet-result").last()).toContainText("Air France");
  await expect(panel.locator(".jet-answer")).not.toContainText("AFR999");
  await ask("Et les allemandes ?");
  await expect(panel.locator(".jet-result").last()).toContainText("DLH150");
  await ask("Montre les compagnies françaises");
  await expect(page.locator(".map-clear")).toBeVisible();
  await page.locator(".map-clear").click();
  await expect(page.locator(".map-clear")).toHaveCount(0);
  await page.reload();
  await jet.click();
  await expect(panel.locator(".jet-result")).toHaveCount(2);
  await panel.getByRole("button",{name:"New conversation"}).click();
  await expect(panel.locator(".jet-result")).toHaveCount(0);
  await panel.getByRole("button",{name:"History",exact:true}).click();
  await panel.locator(".jet-resume").first().click();
  await expect(panel.locator(".jet-result")).toHaveCount(2);
  await panel.getByRole("button",{name:"History",exact:true}).click();
  await panel.getByRole("button",{name:"Delete conversation"}).first().click();
  await expect(panel.locator(".jet-resume")).toHaveCount(0);
  await page.reload();
  await jet.click();
  await expect(panel.getByRole("textbox")).toBeEnabled();
  await expect(panel.locator(".jet-result")).toHaveCount(0);
  expect(calls).toBe(0);
});

test("Jet works without browser storage and discards a late action after a map change",async({page})=>{
  await stubBasemap(page);
  await page.emulateMedia({reducedMotion:"reduce"});
  await page.addInitScript(()=>Object.defineProperty(window,"indexedDB",{get(){throw new Error("disabled")}}));
  await page.route("**/api/**",route=>route.fulfill({json:route.request().url().includes("airports")?[]:{states:[],count:0,time:1,live_available:true}}));
  let release=()=>{};
  const held=new Promise<void>(resolve=>{release=resolve});
  await page.route("**/ask",async route=>{
    await held;
    await route.fulfill({json:{action:{do:"weather",layers:["radar"],on:true}}});
  });
  await page.goto("/?at=48.5,2.2,10");
  await page.getByRole("button",{name:"Jet",exact:true}).click();
  const panel=page.locator(".jet-panel");
  await expect(panel.getByRole("alert")).toContainText("Storage unavailable");
  const input=panel.getByRole("textbox");
  await input.fill("it would be nice to see where rain is falling");
  await input.press("Enter");
  await expect(panel.locator(".jet-thinking")).toBeVisible();
  await expect(panel.locator(".jet-dots")).toHaveCount(0);
  await page.evaluate(()=>{
    const map=(window as unknown as {__skytraceMap:{jumpTo:(view:{center:number[]})=>void}}).__skytraceMap;
    map.jumpTo({center:[4,48]});
  });
  await expect.poll(()=>new URL(page.url()).searchParams.get("at")).toMatch(/^48\.000,4\.000,/);
  release();
  await expect(panel.locator(".jet-answer")).toContainText("view changed");
});

test("Jet runs a search the model proposes and answers a destination from the airport board",async({page})=>{
  await stubBasemap(page);
  const time=Math.floor(Date.now()/1000);
  const states=["AFR123","NOZ150"].map((callsign,i)=>({callsign,icao24:"abc12"+i,latitude:48.5,longitude:2.2+i*.05,time_position:time,aircraft_type:"A320",on_ground:false}));
  const airport=(icao:string,iata:string,city:string)=>({icao,iata,city,name:city,latitude:43.6,longitude:7.2,match:"name"});
  await page.route("**/api/**",route=>{
    const path=new URL(route.request().url()).pathname;
    return route.fulfill({json:path.endsWith("search-airports")?[airport("LFMN","NCE","Nice")]
      :path.endsWith("airport-board")?{success:true,departures:[],arrivals:[{...states[0],origin:airport("LFPO","ORY","Paris")}]}
      :path.includes("airports")?[]:{states,time,count:2,live_available:true,success:true}});
  });
  let sent:{can:string;search:boolean}|undefined;
  await page.route("**/ask",route=>{sent=route.request().postDataJSON();return route.fulfill({json:{action:{do:"search",mode:"find",country:"NO"}}})});
  await page.goto("/?at=48.5,2.2,10");
  await expect(page.locator('[data-icao24="abc120"]').first()).toBeAttached();
  await page.getByRole("button",{name:"Jet",exact:true}).click();
  const panel=page.locator(".jet-panel");
  const ask=async(q:string)=>{await panel.getByRole("textbox").fill(q);await page.keyboard.press("Enter")};
  await ask("y aurait pas un truc scandinave du nord qui passe");
  await expect(panel.locator(".jet-result").last()).toContainText("NOZ150");
  expect(sent).toMatchObject({can:"act",search:true});
  await ask("Which planes are going to Nice?");
  await expect(panel.locator(".jet-result").last()).toContainText("AFR123");
  await expect(panel.locator(".jet-result").last()).toContainText("ORY");
  await expect(panel.locator(".jet-answer p").last()).toContainText("heading to Nice");
  await panel.locator(".jet-result").last().click();
  await expect(panel).toBeHidden();
});

test("Jet keeps the conversations of two tabs",async({context})=>{
  await context.route("**/ask", route => route.fulfill({ json: { answer: "Hello" } }));
  const open=async()=>{
    const page=await context.newPage();
    await stubBasemap(page);
    await page.route("**/api/**",route=>route.fulfill({json:route.request().url().includes("airports")?[]:{states:[],count:0,time:1,live_available:true}}));
    await page.goto("/?at=48.5,2.2,10");
    await page.getByRole("button",{name:"Jet",exact:true}).click();
    const panel=page.locator(".jet-panel");
    await expect(panel.getByRole("textbox")).toBeEnabled();
    return {panel,ask:async(q:string)=>{await panel.getByRole("textbox").fill(q);await panel.getByRole("textbox").press("Enter");await expect(panel.locator(".jet-answer p").last()).toBeVisible()}};
  };
  const first=await open();
  const second=await open();
  await first.ask("hello");
  await second.ask("thanks");
  await first.panel.getByRole("button",{name:"History",exact:true}).click();
  await expect(first.panel.locator(".jet-resume")).toHaveCount(2);
});

test("Jet grounds a French METAR explanation and a follow-up in the named airport", async ({ page }) => {
  await stubBasemap(page);
  const raw = "LFBD 261200Z 24008KT 9999 BKN020 12/08 Q1014";
  await page.route("**/api/**", (route) => {
    const url = new URL(route.request().url());
    if (url.pathname.endsWith("search-airports")) return route.fulfill({ json: url.searchParams.get("q") === "bordeaux"
      ? [{ icao: "LFBD", iata: "BOD", name: "Bordeaux", match: "name" }] : [] });
    if (url.pathname.endsWith("airport-conditions") && url.searchParams.get("airport") === "LFBD")
      return route.fulfill({ json: { weather: { station: "LFBD", raw, qnh_hpa: 1014, clouds: [] } } });
    return route.fulfill({ json: url.pathname.includes("airports") ? [] : { states: [], count: 0, time: 1, live_available: true } });
  });
  const calls: object[] = [];
  await page.route("**/ask", route => {
    const body = route.request().postDataJSON();
    calls.push(body.context);
    return route.fulfill({ json: calls.length === 2 ? { action: { do: "lookup", feed: "conditions" } }
      : { answer: "Observation de Bordeaux. Vent du sud-ouest. Pression 1014 hPa." } });
  });
  await page.goto("/");
  await page.getByRole("button", { name: "Jet", exact: true }).click();
  const box = page.locator(".jet-panel").getByRole("textbox");
  for (const [i, question] of ["explique moi le METAR de l'aéroport de bordeaux", "Et ce dernier chiffre ?"].entries()) {
    await box.fill(question);
    await box.press("Enter");
    await expect(page.getByText(/Pression 1014 hPa/)).toHaveCount(i + 1);
    expect(calls.at(-1)).toMatchObject({ airport: { icao: "LFBD", weather: { rawMetar: raw, qnhHpa: 1014 } } });
  }
  expect(calls).toHaveLength(3);
});

test("Jet resolves Techo after a topic change and cites contrail evidence without a map action", async ({ page }) => {
  await stubBasemap(page);
  const techo = { icao: "VDTI", iata: "KTI", name: "Techo International Airport", city: "Phnom Penh", country: "KH", match: "name", latitude: 11.36, longitude: 104.92 };
  await page.route("**/api/**", route => {
    const url = new URL(route.request().url());
    if (url.pathname.endsWith("/airport-schedule") && url.searchParams.get("airport") === "VDTI") {
      return route.fulfill({ json: { success: true, available: true, flights: [
        { ident_iata: "K6592", destination: { city: "Fuzhou" }, scheduled_out: new Date(Date.now() + 3600000).toISOString() },
      ] } });
    }
    const place = url.searchParams.get("q")?.toLowerCase();
    const json = url.pathname.includes("airports")
      ? (["techo", "kti", "vdti"].includes(place ?? "") ? [techo] : [])
      : { states: [], time: Date.now() / 1000, live_available: true };
    return route.fulfill({ json });
  });
  await page.route("**/ask", route => route.fulfill({ json: { answer: "Seoul" } }));
  await page.goto("/");
  await page.getByRole("button", { name: "Jet", exact: true }).click();
  const panel = page.locator(".jet-panel");
  const box = panel.getByRole("textbox");
  for (const q of ["Techo au Cambodge, IATA code please", "What is the IATA code for Techo International Airport?", "Quel est le code OACI de Techo ?", "Techo International Airport", "Aéroport international Techo", "Airport kti in Cambodia", "trouve cette aéroport Aéroport international Techo", "Aéroport international Techo au cambodge"]) {
    await box.fill(q);
    await box.press("Enter");
    await expect(panel.locator("article").last()).toContainText("KTI / VDTI");
    await expect(panel.locator("article").last()).toContainText("Phnom Penh");
  }
  await box.fill("Ses prochains départs ?");
  await box.press("Enter");
  await expect(panel.locator("article").last()).toContainText("K6592");
  await box.fill("Open flight ZZZ99999");
  await box.press("Enter");
  await expect(panel.locator("article").last().locator("p")).toContainText("find flight ZZZ99999");
  await box.fill("Quelle est son altitude ?");
  await box.press("Enter");
  await expect(panel.locator("article").last().locator("p")).toContainText("vol ZZZ99999");
  await box.fill("Selon toi, pourquoi les avions laissent-ils des traînées blanches ? Cite une source.");
  await box.press("Enter");
  await expect(panel.getByRole("link", { name: "FAA" })).toHaveAttribute("href", "https://www.faa.gov/contrails");
  await expect(panel.locator(".jet-undo")).toHaveCount(0);
});
