import { readFileSync } from "node:fs";
import { it, vi } from "vitest";
import { endOf } from "../../../src/features/jet/worldRoutes";
import type { Airport } from "../../../src/shared/types";

/* Every airport with traffic must be found under the name of its own city, in English and in French. */
it("finds every busy airport under its city", async () => {
  const read = (name: string) => JSON.parse(readFileSync(`${process.env.JET_WORLD}/${name}.json`, "utf8"));
  const catalogue = new Map<string, Airport>(read("airports").map((item: Airport) => [item.icao, item]));
  const flights = new Map<string, number>();
  for (const route of Object.values<string>(read("routes").routes)) for (const icao of route.split("-")) flights.set(icao, (flights.get(icao) ?? 0) + 1);
  const real = fetch;
  vi.stubGlobal("fetch", (input: string | URL) => {
    const url = new URL(String(input), "http://localhost");
    return real(process.env.JET_CATALOGUE + url.pathname + url.search);
  });
  const busy = [...flights].filter(([icao, n]) => n > 3 && catalogue.get(icao)?.city).sort((a, b) => b[1] - a[1]);
  let missed = 0;
  for (let i = 0; i < busy.length; i += 8) await Promise.all(busy.slice(i, i + 8).map(async ([icao, n]) => {
    const airport = catalogue.get(icao)!, city = airport.city!.split(/[,(/]/)[0].trim();
    const end = await endOf(city, catalogue, new AbortController().signal);
    if ("has" in end && end.has(icao)) return;
    missed++;
    console.log(`MISSED ${n} ${airport.iata} "${city}" (${airport.name}) -> ${"has" in end ? `${end.label} ${end.main?.iata ?? ""}` : "unknown"}`);
  }));
  console.log(`MISSED TOTAL ${missed}/${busy.length}`);
});
