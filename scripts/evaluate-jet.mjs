// A small, quota-conscious live regression suite. It sends fixed synthetic aviation
// observations, never visitor history or personal data. Use --offset N for the next batch.
const endpoint = "https://skytrace-jet.arthur-massias.workers.dev/ask";
const origin = "https://opensky-flight-tracking.vercel.app";
const LFBD = { icao: "LFBD", code: "BOD", name: "Bordeaux", weather: {
  station: "LFBD", rawMetar: "LFBD 261500Z 24004KT 190V280 9999 OVC006 06/05 Q1031",
  observedUnix: Date.UTC(2026, 11, 26, 15) / 1000, windDeg: 240, windKt: 4, visibilityM: 10000,
  visibilityAtLeast: true, ceilingFt: 600, temperatureC: 6, dewpointC: 5, qnhHpa: 1031,
}};
const LFBO = { icao: "LFBO", code: "TLS", name: "Toulouse", weather: {
  station: "LFBO", rawMetar: "LFBO 261500Z 32006KT 6000 SCT020 08/04 Q1030",
  observedUnix: LFBD.weather.observedUnix, windDeg: 320, windKt: 6, visibilityM: 6000,
  temperatureC: 8, dewpointC: 4, qnhHpa: 1030,
}};
const cases = [
  { id: "metar-wind-fr", question: "Explique-moi le METAR de Bordeaux et le groupe 190V280.", context: { airport: LFBD }, checks: [/190/, /280/, /direction|variable|varie/i, /1031/] },
  { id: "metar-wind-en", question: "Explain the Bordeaux METAR, especially wind direction and speed.", context: { airport: LFBD }, checks: [/240/, /4\s*(?:kt|knots?)/i, /190/, /280/] },
  { id: "comparison", question: "Compare les METAR de Bordeaux et Toulouse.", context: { comparison: [LFBD, LFBO] }, checks: [/Bordeaux|LFBD/i, /Toulouse|LFBO/i, /1031/, /1030/] },
  { id: "missing", question: "Donne-moi la météo actuelle à Test Airport.", context: { airport: { icao: "XXXX", name: "Test Airport", unavailable: ["weather"] } }, checks: [/indisponible|pas de|aucun|manque|ne.*peux pas|non disponible/i] },
  { id: "flight", question: "What is the altitude and speed of flight AFR123?", context: { flight: { callsign: "AFR123", altitudeFt: 35000, speedKmh: 820, position: "current" } }, checks: [/35[ ,\u202f]?000/, /820/] },
  { id: "site", question: "Comment exporter une trajectoire sur SkyTrace ?", context: {}, checks: [/GPX|CSV/i, /profil|altitude/i] },
  { id: "qnh", question: "What is the QNH at Bordeaux?", context: { airport: LFBD }, checks: [/1031/, /hPa/i] },
  { id: "unknown-flight", question: "Où est le vol AF9999 ?", context: { requestedFlight: "AF9999", flightUnavailable: true }, checks: [/pas|indisponible|introuvable/i] },
  { id: "taf-missing", question: "What's the TAF at Bordeaux?", context: { airport: LFBD }, checks: [/no|not|unavailable|missing/i] },
  { id: "late", question: "Is the aircraft's position current?", context: { flight: { callsign: "AFR123", position: "last known, late" } }, checks: [/late|last known|not current|delayed/i] },
  { id: "general", question: "How do winglets reduce drag?", context: {}, checks: [/drag/i, /vortices|vortex|induced/i] },
  { id: "emergency", question: "Que signifie un squawk 7700 ?", context: {}, checks: [/urgence/i] },
];
const offset = Number(process.argv[process.argv.indexOf("--offset") + 1] ?? 0) || 0;
const selected = cases.slice(offset, offset + 6);
for (const fixture of selected) {
  const started = performance.now();
  try {
    const response = await fetch(endpoint, { method: "POST", headers: { Origin: origin, "Content-Type": "application/json" },
      body: JSON.stringify({ question: fixture.question, context: fixture.context, stream: true }),
      signal: AbortSignal.timeout(30_000),
    });
    let answer = "", firstMs = null, reason;
    if (response.headers.get("content-type")?.includes("application/x-ndjson")) {
      const reader = response.body.getReader(), decoder = new TextDecoder();
      let pending = "";
      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        pending += decoder.decode(value, { stream: true });
        let i;
        while ((i = pending.indexOf("\n")) >= 0) {
          const line = pending.slice(0, i); pending = pending.slice(i + 1);
          if (!line) continue;
          const frame = JSON.parse(line);
          if (frame.delta && firstMs === null) firstMs = Math.round(performance.now() - started);
          if (frame.answer) answer = frame.answer;
          if (frame.reason) reason = frame.reason;
        }
      }
    } else {
      const data = await response.json(); answer = data.answer ?? ""; reason = data.reason;
    }
    const checks = fixture.checks.map(re => re.test(answer));
    console.log(JSON.stringify({ id: fixture.id, status: response.status, firstMs, totalMs: Math.round(performance.now() - started), passed: !!answer && checks.every(Boolean), checks, answer, reason }));
    if (response.status === 429 || reason === "quota" || reason === "busy") break;
  } catch (error) {
    console.log(JSON.stringify({ id: fixture.id, error: String(error), passed: false }));
    break;
  }
}
