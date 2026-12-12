const tileUrl = /^https:\/\/tile\.openstreetmap\.org\/\d+\/\d+\/\d+\.png$/;

export async function inspectCapture(page, url, path, { tileTimeout = 30_000, settleTime = 6_000 } = {}) {
  const problems = [];
  page.on("pageerror", (error) => problems.push(error.message));
  page.on("console", (message) => {
    if (/content security policy/i.test(message.text())) problems.push(message.text());
  });

  const tile = page.waitForResponse(
    (response) => tileUrl.test(response.url()) && response.ok()
      && response.headers()["content-type"]?.startsWith("image/"),
    { timeout: tileTimeout },
  ).catch(() => null);

  try {
    const response = await page.goto(url, { waitUntil: "domcontentloaded", timeout: 30_000 });
    if (!response?.ok()) throw new Error(`Navigation returned HTTP ${response?.status() ?? "unknown"}`);
    if (!response.headers()["content-security-policy"]) problems.push("Content-Security-Policy header missing");
  } catch (error) {
    problems.push(`Navigation failed: ${error.message}`);
    return problems;
  }

  const tileResponse = await tile;
  if (!tileResponse) problems.push("No OpenStreetMap tile returned a successful image response");
  // Allow the map renderer and first traffic request to settle before the artifact is captured.
  await page.waitForTimeout(settleTime);
  await page.screenshot({ path, timeout: 10_000 });

  if (!(await page.locator("header.topbar").isVisible())) problems.push("SkyTrace header is missing");
  const map = page.locator("canvas.maplibregl-canvas");
  if (!(await map.isVisible())) {
    problems.push("Map canvas is missing");
  } else if (tileResponse && !(await hasMapPixels(map))) {
    problems.push("Map canvas looks blank despite loading OpenStreetMap tiles");
  }
  return problems;
}

async function hasMapPixels(map) {
  // Hide HTML overlays and composite the WebGL canvas. Its drawing buffer can
  // be cleared after display, so extracting pixels directly is unreliable.
  const png = await map.screenshot({
    style: "body * { visibility: hidden !important; } canvas.maplibregl-canvas { visibility: visible !important; }",
    timeout: 10_000,
  });
  return map.page().evaluate(async (data) => {
    const image = new Image();
    image.src = "data:image/png;base64," + data;
    await image.decode();
    const copy = document.createElement("canvas");
    copy.width = 96;
    copy.height = 96;
    const context = copy.getContext("2d");
    context.drawImage(image, 0, 0, copy.width, copy.height);
    const pixels = context.getImageData(0, 0, copy.width, copy.height).data;
    const brightness = new Uint32Array(32);
    for (let i = 0; i < pixels.length; i += 4) {
      brightness[Math.floor((pixels[i] + pixels[i + 1] + pixels[i + 2]) / 24)] += 1;
    }
    const dominant = brightness.indexOf(Math.max(...brightness));
    const different = brightness.reduce((sum, count, bucket) => (Math.abs(bucket - dominant) > 1 ? sum + count : sum), 0);
    return different / (copy.width * copy.height) > 0.02;
  }, png.toString("base64"));
}
