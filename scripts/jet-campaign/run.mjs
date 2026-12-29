// Types the campaign into Jet in a real browser and records what came back. See README.md.
import { appendFileSync, existsSync, mkdirSync, readFileSync } from "node:fs";
import { dirname } from "node:path";
import { parseArgs } from "node:util";
import { chromium } from "@playwright/test";
import { budget } from "./budget.mjs";
import { corpus } from "./corpus.mjs";
import { score } from "./evaluate.mjs";

const { values: options } = parseArgs({
  options: {
    live: { type: "boolean" },
    offline: { type: "boolean" },
    base: { type: "string" },
    out: { type: "string", default: "test-results/jet-campaign/results.jsonl" },
    "stub-model": { type: "boolean" },
    "providers": { type: "boolean" },
    only: { type: "string" },
    reserve: { type: "string" },
    interval: { type: "string", default: "11000" },
    workers: { type: "string", default: "1" },
    // Reads that can bill FlightAware pages. Past the cap they are answered "unavailable" and counted.
    "aero-cap": { type: "string", default: "120" },
  },
});
const WORKER = "https://skytrace-jet.arthur-massias.workers.dev/ask";
const VIEWS = { paris: "?at=49.000,2.500,8" };

const offline = options.offline ? (await import("./offline.mjs")).offlineFeeds() : null;
if (offline || !options.live) options["stub-model"] = true;
const slots = options["stub-model"] ? null : budget(".cache/jet-live");
if (slots && Number(options.workers) !== 1) throw Error("Use one worker for live tests");
let server;
let base = options.base;
if (!base) {
  const { createServer } = await import("vite");
  if (!offline) process.env.SKYTRACE_API_ORIGIN = "https://opensky-flight-tracking.vercel.app";
  server = await createServer({ server: { port: 5187, strictPort: true, host: "127.0.0.1" }, logLevel: "error" });
  await server.listen();
  base = "http://127.0.0.1:5187";
}

// One case in five is held back from the fix cycle: --reserve skip leaves them out, --reserve only runs them.
const held = (item) => Number(item.id.split("-").pop()) % 5 === 0;
const { singles, chats } = corpus();
const cases = [...singles.map((item) => ({ ...item, turns: [{ q: item.q, expect: item.expect }] })), ...chats]
  .filter((item) => !options.only || new RegExp(options.only).test(item.id))
  .filter((item) => !options.reserve || (options.reserve === "only") === held(item));

mkdirSync(dirname(options.out), { recursive: true });
const done = new Map();
if (existsSync(options.out)) {
  for (const line of readFileSync(options.out, "utf8").split("\n").filter(Boolean)) {
    const row = JSON.parse(line);
    done.set(`${row.id}#${row.turn}`, row.status);
  }
}
// A chat is replayed whole when any of its messages is still missing or was blocked: context matters.
const todo = cases.filter((item) => item.turns.some((_, i) => !["pass", "fail", "unscored"].includes(done.get(`${item.id}#${i}`))));

/** Identical reads within a minute are answered once, so 900 messages do not become 900 feed requests. */
const cache = new Map();
const aero = { sent: 0, refused: 0 };
async function api(route) {
  const url = route.request().url();
  const billed = /\/api\/(?:flight-info|airport-schedule|aircraft-flights|airline-flights)\b/.test(url);
  if (billed && !cache.has(url)) {
    if (aero.sent >= Number(options["aero-cap"])) {
      aero.refused++;
      return route.fulfill({ status: 503, json: { success: false, available: false, flights: [] } });
    }
    aero.sent++;
  }
  let entry = cache.get(url);
  if (!entry || Date.now() - entry.at > (billed ? 30 * 60_000 : 60_000)) {
    entry = { at: Date.now(), response: route.fetch().then(async (response) => ({ status: response.status(), headers: response.headers(), body: await response.body() })) };
    cache.set(url, entry);
  }
  try {
    await route.fulfill(await entry.response);
  } catch {
    cache.delete(url);
    await route.abort().catch(() => {});
  }
}

let nextCall = 0;

/** One call every `interval` ms: the Worker allows six a minute. No address rotation, no retry storm. */
async function model(route, calls) {
  const sent = route.request().postDataJSON();
  const call = { question: sent.question, context: Object.keys(sent.context ?? {}).filter((key) => sent.context[key] !== undefined) };
  calls.push(call);
  if (options["stub-model"]) {
    call.stubbed = true;
    return route.fulfill({ json: { answer: "[model]" } });
  }
  if (!slots.reserve()) {
    call.skipped = true;
    return route.fulfill({ status: 429, json: { reason: "quota" } });
  }
  const wait = Math.max(0, nextCall - Date.now());
  nextCall = Math.max(Date.now(), nextCall) + Number(options.interval);
  await new Promise((resolve) => setTimeout(resolve, wait));
  const started = Date.now();
  try {
    const response = await route.fetch({ timeout: 40_000, maxRedirects: 0, maxRetries: 0 });
    if (response.status() === 429) slots.stop();
    const body = await response.text();
    call.ms = Date.now() - started;
    call.status = response.status();
    const frames = body.split("\n").filter(Boolean).map((line) => JSON.parse(line));
    const last = frames.at(-1) ?? {};
    Object.assign(call, { reason: last.reason, answer: last.answer, action: last.action });
    if (["quota", "busy"].includes(last.reason)) slots.stop();
    await route.fulfill({ response, body });
  } catch (error) {
    call.reason = "unavailable";
    call.error = String(error.message).slice(0, 200);
    await route.abort().catch(() => {});
  }
}

const browser = await chromium.launch();

async function run(item) {
  const context = await browser.newContext({ locale: item.lang === "fr" ? "fr-FR" : "en-GB", serviceWorkers: "block" });
  await context.addInitScript(([lang, providers]) => {
    if (window.sessionStorage.getItem("campaign")) return;
    window.sessionStorage.setItem("campaign", "1");
    window.localStorage.setItem("skytrace-onboarded", "true");
    window.localStorage.setItem("skytrace-language", lang);
    if (providers) window.localStorage.setItem("skytrace-jet-providers", "true");
  }, [item.lang, !!options.providers]);
  const page = await context.newPage();
  let calls = [];
  if (offline) await context.route("**/*", route => {
    const url = new URL(route.request().url());
    return url.origin === new URL(base).origin && ["localhost", "127.0.0.1"].includes(url.hostname)
      ? route.continue() : route.abort();
  });
  await page.route("**/api/**", offline ? offline.route : api);
  await page.route("**/_vercel/**", (route) => route.abort());
  await page.route(WORKER, (route) => (route.request().method() === "POST" ? model(route, calls) : offline ? route.abort() : route.continue()));
  const panel = page.locator(".jet-panel");
  const open = async () => {
    if (!(await panel.isVisible())) await page.getByRole("button", { name: "Jet", exact: true }).click();
    await panel.getByRole("textbox").waitFor();
  };
  const rows = [];
  try {
    await page.goto(base + "/" + (VIEWS[item.view] ?? ""), { waitUntil: "domcontentloaded" });
    await page.locator("[data-icao24]").first().waitFor({ state: "attached", timeout: 12_000 }).catch(() => {});
    for (const [turn, message] of item.turns.entries()) {
      calls = [];
      const row = { id: item.id, turn, intent: item.intent, lang: item.lang, q: message.q, at: new Date().toISOString(), calls };
      const started = Date.now();
      try {
        await open();
        const before = await panel.locator(".jet-answer article").count();
        await panel.getByRole("textbox").fill(message.q);
        await panel.getByRole("textbox").press("Enter");
        await page.waitForTimeout(250);
        await page.waitForFunction(() => {
          const box = document.querySelector(".jet-composer");
          return !box || !box.getClientRects().length || !box.querySelector('button[type="button"]');
        }, undefined, { timeout: 100_000, polling: 100 });
        await page.waitForTimeout(350);
        row.ms = Date.now() - started;
        row.closed = !(await panel.isVisible());
        row.expanded = await page.evaluate(() => [...document.querySelectorAll('[aria-expanded="true"], [role="dialog"]')]
          .map((node) => node.getAttribute("aria-label") || node.textContent?.slice(0, 60) || ""));
        row.chip = (await page.locator(".map-clear").allTextContents()).join(" ");
        row.params = Object.fromEntries(new URL(page.url()).searchParams);
        row.storage = await page.evaluate(() => Object.fromEntries(Object.entries(window.localStorage).filter(([key]) => key.startsWith("skytrace-") && !/history|recent|jet$/.test(key))));
        await open();
        const added = (await panel.locator(".jet-answer article").count()) > before;
        const reply = added ? await panel.locator(".jet-answer article").last().evaluate((article) => {
          const text = article.querySelector("p")?.cloneNode(true);
          text?.querySelectorAll("button, a").forEach((node) => node.remove());
          const card = [...article.children].filter((node) => !node.matches("p, .jet-asked")).map((node) => node.textContent).join(" ");
          return { answer: text?.textContent?.trim() ?? "", card: card.slice(0, 300), link: article.querySelector("p a")?.getAttribute("href") ?? undefined };
        }) : { answer: "" };
        Object.assign(row, reply);
      } catch (error) {
        row.error = String(error.message).split("\n")[0].slice(0, 200);
        row.answer = "";
      }
      Object.assign(row, score(message.expect, row));
      rows.push(row);
    }
  } catch (error) {
    console.error(item.id, String(error.message).split("\n")[0]);
  } finally {
    await context.close();
  }
  for (const row of rows) appendFileSync(options.out, JSON.stringify(row) + "\n");
}

let index = 0;
const tally = {};
await Promise.all(Array.from({ length: Number(options.workers) }, async () => {
  while (index < todo.length) {
    const item = todo[index++];
    await run(item);
    if (index % 25 === 0) console.log(`${new Date().toISOString().slice(11, 19)} ${index}/${todo.length}`);
  }
}));
for (const line of existsSync(options.out) ? readFileSync(options.out, "utf8").split("\n").filter(Boolean) : []) {
  const row = JSON.parse(line);
  tally[`${row.id}#${row.turn}`] = row.status;
}
const counts = Object.values(tally).reduce((all, status) => ({ ...all, [status]: (all[status] ?? 0) + 1 }), {});
console.log("done", todo.length, "cases", JSON.stringify(counts), "FlightAware-backed reads", JSON.stringify(aero));
offline?.close();
await browser.close();
await server?.close();
