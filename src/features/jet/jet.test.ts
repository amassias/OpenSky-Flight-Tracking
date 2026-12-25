import { expect, it } from "vitest";
import { local, askModel } from "./jet";
import { vi } from "vitest";
it("recognizes requests without running commands for explanations", () => {
  expect(local("Montre-moi les A380 près de Paris", null, [], true)).toMatchObject({
    query: "A388",
    airport: "CDG",
  });
  expect(local("Pourquoi cet A380 tourne ?", null, [], true)?.query).toBeUndefined();
  expect(local("Show A320", null, [], false)?.query).toBe("A320");
  expect(local("Masque les avions au sol", null, [], true)?.ground).toBe(true);
});
it("uses SI measurements and distinguishes unknown routes", () => {
  const flight = { callsign: "RAM800F", icao24: "123abc", velocity: 200 };
  expect(local("Vitesse ?", flight, [], true)?.text).toContain("720");
  expect(local("Il va où ?", flight, [], true)?.text).toContain("inconnue");
});
it("stays local after daily exhaustion and recovers at UTC midnight", async () => {
  const fetcher = vi
    .fn()
    .mockResolvedValueOnce(Response.json({ reason: "quota" }, { status: 429 }))
    .mockResolvedValue(Response.json({ answer: "ok" }));
  vi.stubGlobal("fetch", fetcher);
  vi.useFakeTimers();
  try {
    const ask = () => askModel("Q", {}, [], new AbortController().signal);
    await ask();
    await ask();
    expect(fetcher).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(86400000);
    expect(await ask()).toBe("ok");
  } finally {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  }
});
it("recognizes a graph question without leaking positions", async () => {
  const { profile } = await import("./jet");
  const observations = profile([
    [100, 12.567, 72, 3100, 90, false],
    [140, 12.6, 72, 3200, 90, false],
  ]);
  expect(observations).toEqual([
    [100, 3100],
    [140, 3200],
  ]);
});
it("keeps informational questions out of search and respects type codes", () => {
  expect(local("What is an A380?", null, [], false)).toBeNull();
  expect(local("A380", null, [], false)?.query).toBe("A388");
  expect(local("ouvre l’aéroport de Paris", null, [], true)?.airport).toBe("CDG");
  expect(local("Montre-moi les vols Air France", null, [], true)?.query).toBe("air france");
});

it("does not mistake proximity for an arrival or select an unrelated aircraft", () => {
  const unknown = { callsign: "BAW777", icao24: "c34567", aircraft_type: "A388" };
  const ask = (flights: (typeof unknown)[]) =>
    local("Trouve-moi un A380 qui arrive à Londres", null, flights, true);
  expect(ask([unknown])?.text).toContain("confirmer");
  const inbound = { ...unknown, arrival_airport: "EGLL", route_source: "flightaware" };
  expect(ask([inbound])?.flight).toBe(inbound);
});
it("handles common French thousands separators", () => {
  expect(local("35 000 pieds", null, [], true)?.text).toContain("10 668");
});
