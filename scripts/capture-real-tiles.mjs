// Captures the production build against real OpenStreetMap tiles and the live API.
// Each capture checks the basemap, interface and CSP. Screenshot artifacts remain
// available for human comparison because traffic and real tiles change over time.
// Locally: `npm run build && npm run capture:real`.
import { chromium } from "@playwright/test";
import { mkdirSync, readFileSync } from "node:fs";
import { preview } from "vite";
import { inspectCapture } from "./real-tile-check.mjs";

const externalUrl = process.env.SKYTRACE_CAPTURE_URL;
const port = 4174;
const origin = externalUrl || `http://127.0.0.1:${port}`;
const out = "test-results/real-tiles";
const shots = [
  { name: "desktop-overview", viewport: { width: 1440, height: 900 }, url: "/?at=48.85,2.35,8" },
  { name: "desktop-airport", viewport: { width: 1440, height: 900 }, url: "/?airport=LFPG&mode=departure" },
  { name: "mobile-overview", viewport: { width: 390, height: 844 }, url: "/?at=51.47,-0.45,9" },
];

async function startPreview() {
  const config = JSON.parse(readFileSync(new URL("../vercel.json", import.meta.url), "utf8"));
  const appHeaders = config.headers.find(({ source }) => source === "/((?!embed$).*)").headers;
  const csp = appHeaders.find(({ key }) => key.toLowerCase() === "content-security-policy");
  return preview({
    preview: {
      host: "127.0.0.1",
      port,
      strictPort: true,
      headers: { [csp.key]: csp.value },
      proxy: { "/api": { target: "https://opensky-flight-tracking.vercel.app", changeOrigin: true } },
    },
  });
}

mkdirSync(out, { recursive: true });
const server = externalUrl ? null : await startPreview();
let browser;
try {
  browser = await chromium.launch();
  for (const shot of shots) {
    const page = await browser.newPage({ viewport: shot.viewport });
    try {
      const path = `${out}/${shot.name}.png`;
      const problems = await inspectCapture(page, origin + shot.url, path);
      if (problems.length) {
        process.exitCode = 1;
        console.error("FAIL", shot.name, problems.join("; "));
      } else {
        console.log("OK", path);
      }
    } catch (error) {
      process.exitCode = 1;
      console.error("FAIL", shot.name, error);
    } finally {
      await page.close();
    }
  }
} finally {
  await browser?.close();
  await server?.close();
}
