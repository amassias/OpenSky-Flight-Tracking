// Captures the app against real OpenStreetMap tiles and the live API. Real tiles and live traffic
// change every minute, so a pixel diff would fail on its own; instead each capture is checked for
// what must always hold (map tiles actually painted, the interface on top, no CSP/console errors)
// and the PNGs are kept for a human to compare with docs/screenshots. The weekly workflow
// .github/workflows/real-tiles.yml runs this and uploads test-results/real-tiles/ as an artifact.
// Locally: `npm run build && npm run capture:real`.
import { chromium } from "@playwright/test";
import { mkdirSync, readFileSync } from "node:fs";
import { spawn } from "node:child_process";

const origin = process.env.SKYTRACE_CAPTURE_URL || "http://127.0.0.1:4173";
const out = "test-results/real-tiles";
mkdirSync(out, { recursive: true });

let preview;
if (!process.env.SKYTRACE_CAPTURE_URL) {
  preview = spawn("npx", ["vite", "preview", "--port", "4173", "--host", "127.0.0.1"], { stdio: "ignore", env: { ...process.env, SKYTRACE_API_ORIGIN: "https://opensky-flight-tracking.vercel.app" } });
  await new Promise((resolve) => setTimeout(resolve, 4000));
}

const shots = [
  { name: "desktop-overview", viewport: { width: 1440, height: 900 }, url: "/?at=48.85,2.35,8" },
  { name: "desktop-airport", viewport: { width: 1440, height: 900 }, url: "/?airport=LFPG&mode=departure" },
  { name: "mobile-overview", viewport: { width: 390, height: 844 }, url: "/?at=51.47,-0.45,9" },
];

let failures = 0;
const browser = await chromium.launch();
try {
  for (const shot of shots) {
    const page = await browser.newPage({ viewport: shot.viewport });
    const problems = [];
    page.on("console", (message) => { if (/Content Security Policy|Refused to/.test(message.text())) problems.push(message.text().slice(0, 160)); });
    await page.goto(origin + shot.url, { waitUntil: "networkidle", timeout: 60_000 }).catch(() => {});
    await page.waitForTimeout(6000); // tiles and the first traffic poll
    await page.screenshot({ path: `${out}/${shot.name}.png` });
    // Tiles painted: read the screenshot back (a WebGL canvas cannot be sampled directly). A blank
    // or failed tile layer is near-uniform; real tiles, labels and traffic give many distinct colours.
    const png = readFileSync(`${out}/${shot.name}.png`).toString("base64");
    const colours = await page.evaluate(async (data) => {
      const image = new Image();
      image.src = "data:image/png;base64," + data;
      await image.decode();
      const copy = document.createElement("canvas");
      copy.width = 96; copy.height = 96;
      const context = copy.getContext("2d");
      context.drawImage(image, 0, 0, 96, 96);
      const pixels = context.getImageData(0, 0, 96, 96).data;
      const seen = new Set();
      for (let i = 0; i < pixels.length; i += 4) seen.add((pixels[i] >> 4) + "," + (pixels[i + 1] >> 4) + "," + (pixels[i + 2] >> 4));
      return seen.size;
    }, png).catch(() => 0);
    const ui = await page.locator("header, [role=banner]").count();
    if (colours < 8) problems.push(`map looks blank (${colours} distinct colours)`);
    if (!ui) problems.push("interface header missing");
    if (problems.length) { failures += 1; console.error("FAIL", shot.name, problems.join("; ")); }
    console.log("wrote", `${out}/${shot.name}.png`, `(${colours} colours)`);
    await page.close();
  }
} finally {
  await browser.close();
  preview?.kill();
}
if (failures) process.exitCode = 1;
