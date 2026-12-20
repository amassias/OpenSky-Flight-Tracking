const TRACE_HOST = "https://globe.theairtraffic.com";

function json(status, body) {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" } });
}

/**
 * Fetches one aircraft trace file for the SkyTrace backend. The trace provider answers Vercel's network
 * with a web page; it answers Cloudflare's with the file. Only requests carrying the shared secret are served.
 */
export default {
  async fetch(request, env) {
    if (!env.RELAY_SECRET || request.headers.get("x-skytrace-proxy-secret") !== env.RELAY_SECRET) return json(401, { success: false, error: "Unauthorized" });
    const params = new URL(request.url).searchParams;
    const code = (params.get("icao24") ?? "").toLowerCase();
    const kind = params.get("kind") ?? "";
    if (!/^[0-9a-f]{6}$/.test(code) || !["full", "recent"].includes(kind)) return json(400, { success: false, error: "Invalid request" });
    try {
      const upstream = await fetch(`${TRACE_HOST}/data/traces/${code.slice(-2)}/trace_${kind}_${code}.json?r=${Date.now()}`, {
        headers: { "User-Agent": "SkyTrace/2.0 (+https://github.com/amassias/OpenSky-Flight-Tracking)", "Cache-Control": "no-cache" },
        // Never serve a cached answer: a refusal must not stick.
        cf: { cacheTtl: 0 },
      });
      const contentType = upstream.headers.get("content-type") ?? "";
      if (upstream.status === 404) return json(404, { success: false, error: "No trace" });
      if (upstream.status !== 200 || !contentType.includes("json")) {
        // Where this Worker runs (colo) and what the provider answered, so a refusal can be diagnosed.
        return json(502, { colo: request.cf?.colo ?? null, status: upstream.status, server: upstream.headers.get("server"), ray: upstream.headers.get("cf-ray"), type: contentType, success: false, error: "The trace provider did not answer with a trace." });
      }
      return new Response(await upstream.text(), { status: 200, headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" } });
    } catch {
      return json(502, { success: false, error: "The trace provider could not be reached." });
    }
  },
};
