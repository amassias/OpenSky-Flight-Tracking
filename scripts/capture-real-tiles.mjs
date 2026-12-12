// Captures the app against real OpenStreetMap tiles and the live API, for a human to compare with
// docs/screenshots. Deliberately not part of CI: real tiles and live traffic change every minute,
// so a pixel diff would fail on its own. Run `npm run build && npm run capture:real` and review
// the PNGs written to test-results/real-tiles/.
import { chromium } from "@playwright/test";
import { mkdirSync } from "node:fs";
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

const browser = await chromium.launch();
try {
  for (const shot of shots) {
    const page = await browser.newPage({ viewport: shot.viewport });
    await page.goto(origin + shot.url, { waitUntil: "networkidle", timeout: 60_000 }).catch(() => {});
    await page.waitForTimeout(6000); // tiles and the first traffic poll
    await page.screenshot({ path: `${out}/${shot.name}.png` });
    console.log("wrote", `${out}/${shot.name}.png`);
    await page.close();
  }
} finally {
  await browser.close();
  preview?.kill();
}
