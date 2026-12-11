// Diagnostic: which Firefox preferences give a WebGL context on this machine.
import { firefox } from "@playwright/test";

const sets = {
  "default": {},
  "force-enabled": { "webgl.force-enabled": true },
  "force+software": { "webgl.force-enabled": true, "webgl.disabled": false, "gfx.webrender.software": true },
  "force+angle-off": { "webgl.force-enabled": true, "webgl.disable-angle": true },
  "force+sw+nocaveat": { "webgl.force-enabled": true, "gfx.webrender.software": true, "webgl.disable-fail-if-major-performance-caveat": true, "layers.acceleration.disabled": true },
};
for (const [name, prefs] of Object.entries(sets)) {
  const browser = await firefox.launch({ headless: process.env.HEADFUL !== "1", firefoxUserPrefs: prefs });
  const page = await browser.newPage();
  await page.goto("about:blank");
  const result = await page.evaluate(() => {
    const out = {};
    for (const type of ["webgl2", "webgl"]) {
      const gl = document.createElement("canvas").getContext(type);
      out[type] = gl ? (gl.getExtension("WEBGL_debug_renderer_info") ? gl.getParameter(gl.getExtension("WEBGL_debug_renderer_info").UNMASKED_RENDERER_WEBGL) : "ok") : null;
    }
    return out;
  });
  console.log(name, JSON.stringify(result));
  await browser.close();
}
