import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { chromium } from "@playwright/test";
import { inspectCapture } from "./real-tile-check.mjs";

const origin = "http://skytrace.test";
const policy = "default-src 'self'; style-src 'unsafe-inline'; img-src data:; connect-src https://tile.openstreetmap.org";
const tileUrl = "https://tile.openstreetmap.org/0/0/0.png";
let browser;
before(async () => { browser = await chromium.launch(); });
after(async () => { await browser.close(); });

async function checkFixture({ blocked = false, paint = false, cspViolation = false } = {}) {
  const page = await browser.newPage();
  try {
    await page.route(tileUrl, (route) => blocked ? route.abort() : route.fulfill({
      contentType: "image/png",
      headers: { "Access-Control-Allow-Origin": "*" },
      body: Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZsAAAAASUVORK5CYII=", "base64"),
    }));
    await page.route(`${origin}/fixture.js`, (route) => route.fulfill({
      contentType: "application/javascript",
      body: `fetch(${JSON.stringify(tileUrl)}).then((response) => {
        if (${paint} && response.ok) {
          const context = document.querySelector("canvas").getContext("2d");
          context.fillStyle = "silver";
          context.fillRect(0, 0, 300, 75);
        }
      }).catch(() => {});`,
    }));
    await page.route(`${origin}/`, (route) => route.fulfill({
      contentType: "text/html",
      headers: { "Content-Security-Policy": policy },
      body: `<header class="topbar" style="height:120px;background:linear-gradient(to right,red,yellow,green,cyan,blue,purple)">SkyTrace</header>
        <canvas class="maplibregl-canvas" style="background:#111"></canvas>
        <script src="/fixture.js"></script>
        ${cspViolation ? "<script>document.body.dataset.inline = 'executed';</script>" : ""}`,
    }));
    return await inspectCapture(page, `${origin}/`, undefined, { tileTimeout: 1_000, settleTime: 50 });
  } finally {
    await page.close();
  }
}

test("a colorful interface cannot hide blocked tiles", async () => {
  assert.match((await checkFixture({ blocked: true })).join("\n"), /No OpenStreetMap tile/);
});

test("successful tile requests require evidence of a painted canvas", async () => {
  assert.match((await checkFixture()).join("\n"), /canvas looks blank/);
  assert.deepEqual(await checkFixture({ paint: true }), []);
});

test("an enforced CSP violation fails an otherwise healthy capture", async () => {
  assert.match((await checkFixture({ paint: true, cspViolation: true })).join("\n"), /Content Security Policy/i);
});
