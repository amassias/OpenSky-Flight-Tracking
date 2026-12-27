import test from "node:test";
import assert from "node:assert/strict";
import { airportCodeQuestion, airportCodeReply } from "./airportFacts.mjs";
import worker from "./worker.mjs";

const techo = { name: "Techo International Airport", city: "Phnom Penh", country: "KH", iata: "KTI", icao: "VDTI", match: "name" };
const incheon = { name: "Incheon International Airport", city: "Seoul", country: "KR", iata: "ICN", icao: "RKSI", match: "name" };
const response = (hits) => Response.json(hits);

test("recognises code questions in French and English without turning flight queries into airport facts", () => {
  assert.deepEqual(airportCodeQuestion("Quel est le code IATA de l’aéroport international Techo au Cambodge ?"),
    { kind: "iata", place: "techo", country: "KH", fr: true });
  assert.deepEqual(airportCodeQuestion("What is the ICAO code for Incheon International Airport?"),
    { kind: "icao", place: "incheon", country: undefined, fr: false });
  assert.equal(airportCodeQuestion("Find a flight from Techo airport"), undefined);
  assert.equal(airportCodeQuestion("What is the difference between IATA and ICAO codes?"), undefined);
});

test("uses matching records from the airport catalogue and never invents a code", async () => {
  const query = airportCodeQuestion("Code IATA de l'aéroport Techo au Cambodge ?");
  let requested;
  const reply = await airportCodeReply(query, async (url) => { requested = String(url); return response([techo, incheon]); });
  assert.match(requested, /^https:\/\/opensky-flight-tracking\.vercel\.app\/api\/search-airports\?/);
  assert.match(reply, /KTI/);
  assert.match(reply, /VDTI/);
  assert.match(reply, /https:\/\//);
  assert.doesNotMatch(reply, /TEH/);
  const missing = await airportCodeReply({ ...query, country: "KR" }, async () => response([techo]));
  assert.match(missing, /vérifier|trouver/);
  assert.doesNotMatch(missing, /KTI/);
});

test("asks for clarification when several airports match, and handles unavailable data", async () => {
  const query = airportCodeQuestion("What is the IATA code for Seoul?");
  const gimpo = { name: "Gimpo International Airport", city: "Seoul", country: "KR", iata: "GMP", icao: "RKSS", match: "name" };
  assert.match(await airportCodeReply(query, async () => response([incheon, gimpo])), /which airport|multiple/i);
  assert.match(await airportCodeReply(query, async () => { throw Error("offline"); }), /cannot verify|couldn.t verify/i);
});

test("answers identically for JSON and streaming even when model quota is exhausted", async (t) => {
  t.mock.method(globalThis, "fetch", async () => response([techo]));
  const ask = (stream) => worker.fetch(new Request("https://jet.test/ask", { method: "POST",
    headers: { origin: "http://127.0.0.1:4173", "content-type": "application/json" },
    body: JSON.stringify({ question: "Code IATA de l’aéroport Techo au Cambodge ?", stream }),
  }), { LIMIT: { limit: async () => ({ success: true }) }, AI: { run: async () => { throw Error("should not call model"); } } });
  const json = await (await ask(false)).json();
  const frame = JSON.parse((await (await ask(true)).text()).trim());
  assert.match(json.answer, /KTI/);
  assert.deepEqual(frame, json);
});

const hit = (icao, iata, name, type = "medium_airport", city = name, country = "ES") => ({ icao, iata, name, city, country, airport_type: type, scheduled_service: true, match: "name" });

test("a city with one large airport gets that airport, and the others are named", async () => {
  const hits = [hit("LEMD", "MAD", "Madrid Barajas", "large_airport", "Madrid"), hit("LETO", "TOJ", "Madrid Torrejon", "medium_airport", "Madrid")];
  const reply = await airportCodeReply(airportCodeQuestion("IATA code for Madrid"), async () => response(hits));
  assert.match(reply, /IATA MAD/);
  assert.match(reply, /TOJ/);
});

test("a metropolitan area is never narrowed to the only airport that carries its name", async () => {
  const reply = await airportCodeReply(airportCodeQuestion("IATA code for Tokyo"), async () => { throw Error("not needed"); });
  assert.match(reply, /HND/);
  assert.match(reply, /NRT/);
});

test("retired region codes do not hide today's country", () => {
  assert.equal(airportCodeQuestion("code IATA de Nice en France").country, "FR");
});

test("a city said before the airport name still finds it", async () => {
  const hits = [hit("RJTT", "HND", "Haneda Airport", "large_airport", "Tokyo", "JP")];
  const reply = await airportCodeReply(airportCodeQuestion("What is the IATA code of Tokyo Haneda?"), async () => response(hits));
  assert.match(reply, /IATA HND/);
});
