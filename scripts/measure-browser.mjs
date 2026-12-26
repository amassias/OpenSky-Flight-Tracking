// One cold navigation in a fresh browser context, followed by bounded map interactions.
// Usage: node scripts/measure-browser.mjs [http://127.0.0.1:4173 or production URL]
import { chromium } from "@playwright/test";
const url = process.argv[2] ?? "https://opensky-flight-tracking.vercel.app/";
const browser = await chromium.launch();
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  await page.addInitScript(() => {
    localStorage.setItem("skytrace-onboarded", "true");
    const metrics = { lcpMs: null, interactions: {}, frames: [], sampling: false };
    window.__skytraceMeasurement = metrics;
    if (PerformanceObserver.supportedEntryTypes.includes("largest-contentful-paint")) {
      new PerformanceObserver(list => {
        for (const entry of list.getEntries()) metrics.lcpMs = entry.startTime;
      }).observe({ type: "largest-contentful-paint", buffered: true });
    }
    if (PerformanceObserver.supportedEntryTypes.includes("event")) {
      new PerformanceObserver(list => {
        for (const entry of list.getEntries()) {
          if (entry.interactionId) metrics.interactions[entry.interactionId] = Math.max(metrics.interactions[entry.interactionId] ?? 0, entry.duration);
        }
      }).observe({ type: "event", buffered: true, durationThreshold: 16 });
    }
    let previous;
    const frame = timestamp => {
      if (metrics.sampling && previous != null) metrics.frames.push(timestamp - previous);
      previous = timestamp;
      requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
  });
  const start = Date.now();
  await page.goto(url, { waitUntil: "domcontentloaded" });
  await page.locator("canvas.maplibregl-canvas").waitFor({ timeout: 30_000 });
  const canvasReadyMs = Date.now() - start;
  await page.waitForTimeout(3000); // capture late first-paint candidates before input
  await page.evaluate(() => { window.__skytraceMeasurement.sampling = true; });
  const target = await page.locator("canvas.maplibregl-canvas").boundingBox();
  await page.mouse.move(target.x + target.width * .45, target.y + target.height * .45);
  await page.mouse.down();
  await page.mouse.move(target.x + target.width * .60, target.y + target.height * .50, { steps: 20 });
  await page.mouse.up();
  for (const name of ["Zoom in", "Zoom out", "Jet"]) {
    await page.getByRole("button", { name, exact: true }).click({ timeout: 5000 });
    await page.waitForTimeout(500);
  }
  await page.waitForTimeout(1000);
  const metrics = await page.evaluate(() => {
    const m = window.__skytraceMeasurement;
    m.sampling = false;
    const frames = m.frames.filter(x => Number.isFinite(x) && x > 0).sort((a, b) => a - b);
    const interactions = Object.values(m.interactions).sort((a, b) => a - b);
    return {
      lcpMs: m.lcpMs,
      // Local observed interaction latency, NOT field INP; only the scripted interactions count.
      maxObservedInteractionMs: interactions.at(-1) ?? null,
      measuredInteractions: interactions.length,
      frameP95Ms: frames[Math.max(0, Math.ceil(frames.length * .95) - 1)] ?? null,
      averageFps: frames.length ? 1000 / (frames.reduce((a, b) => a + b, 0) / frames.length) : null,
      sampledFrames: frames.length,
    };
  });
  console.log(JSON.stringify({ url, canvasReadyMs, ...metrics }, null, 2));
} finally {
  await browser.close();
}
