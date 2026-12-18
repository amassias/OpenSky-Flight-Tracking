export const config = { runtime: "edge" };

const TRACE_HOST = "https://globe.theairtraffic.com";

function json(status: number, body: unknown) {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" } });
}

/**
 * Fetches one aircraft trace file from a different network path than the Python functions use,
 * for when the trace provider answers those with a web page. Only SkyTrace's own backend may call it.
 */
export default async function handler(request: Request) {
  const secret = process.env.OPEN_SKY_PROXY_SECRET;
  if (!secret || request.headers.get("x-skytrace-proxy-secret") !== secret) return json(401, { success: false, error: "Unauthorized" });
  const params = new URL(request.url).searchParams;
  const code = (params.get("icao24") ?? "").toLowerCase();
  const kind = params.get("kind") ?? "";
  if (!/^[0-9a-f]{6}$/.test(code) || !["full", "recent"].includes(kind)) return json(400, { success: false, error: "Invalid request" });
  try {
    const upstream = await fetch(`${TRACE_HOST}/data/traces/${code.slice(-2)}/trace_${kind}_${code}.json`, {
      headers: { "User-Agent": "SkyTrace/2.0 (+https://github.com/amassias/OpenSky-Flight-Tracking)" },
    });
    const contentType = upstream.headers.get("content-type") ?? "";
    if (upstream.status === 404) return json(404, { success: false, error: "No trace" });
    if (upstream.status !== 200 || !contentType.includes("json")) {
      return json(502, { success: false, error: "The trace provider did not answer with a trace.", upstream_status: upstream.status, content_type: contentType });
    }
    return new Response(await upstream.text(), { status: 200, headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" } });
  } catch {
    return json(502, { success: false, error: "The trace provider could not be reached." });
  }
}
