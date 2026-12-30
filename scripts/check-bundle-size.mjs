// Fails when the gzip size of the entry, vendor, MapLibre or aircraft drawing JS passes its budget (docs/adr/0001, docs/adr/0010, backlog B70).
import { readdirSync, readFileSync } from "node:fs";
import { gzipSync } from "node:zlib";

// bytes gzip, ~10% above the 2026-10-18 measurement of #24 (index 77.0, vendor 113.5, maplibre 256.2 kB).
// maplibre is the map itself (ADR 0010): its own chunk, fetched beside the page (ADR 0027).
// 2026-12-11: index raised from 85 to 90 kB for French translations, filter presets, trace export,
// radar and watch alerts (86.1 kB measured; was 79.4 kB before them).
// 2026-12-11: index raised from 90 to 93 kB for the military filter and the satellite, relief and
// cloud layer controls (90.0 kB measured). Map layers themselves load with the map chunk.
// 2026-12-12: index raised from 93 to 96 kB for the airport hourly chart, emergency log and flight
// comparison (92.9 kB measured). Next candidates to split out: the airport and flight-detail panels.
// 2026-12-12: raised to 100 kB (95.8 measured) for the airspace and airport-layout controls.
// The flight panel is fetched when the page is idle, so a selected flight still opens within 200 ms.
// 2026-12-17: lowered to 95 kB (#56) after compacting the logo catalogue and deferring rare panels.
// 2026-12-30: the aircraft drawings are their own chunk (48.9 kB measured, ADR 0026).
const budgets = { index: 95_000, vendor: 125_000, maplibre: 282_000, aircraft: 54_000 };
const dir = "dist/assets";
let failed = false;
for (const [prefix, limit] of Object.entries(budgets)) {
  const file = readdirSync(dir).find(name => name.startsWith(`${prefix}-`) && name.endsWith(".js"));
  if (!file) { console.error(`No ${prefix} chunk found in ${dir}`); failed = true; continue; }
  const size = gzipSync(readFileSync(`${dir}/${file}`)).length;
  const ok = size <= limit;
  console.log(`${ok ? "ok  " : "FAIL"} ${prefix}: ${(size / 1000).toFixed(1)} kB gzip (budget ${(limit / 1000).toFixed(0)} kB)`);
  if (!ok) failed = true;
}
process.exit(failed ? 1 : 0);
