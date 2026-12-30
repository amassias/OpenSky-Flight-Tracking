import test from "node:test";
import assert from "node:assert/strict";
import worker from "./worker.mjs";
const call = (run, origin = "http://127.0.0.1:4173", question = "Explain a holding pattern") =>
  worker.fetch(
    new Request("https://jet.test/ask", {
      method: "POST",
      headers: { origin, "content-type": "application/json" },
      body: JSON.stringify({ question }),
    }),
    { AI: { run }, LIMIT: { limit: async () => ({ success: true }) } },
  );
test("rejects unknown origins and long inputs", async () => {
  assert.equal((await call(null, "https://other.invalid")).status, 403);
  assert.equal((await call(null, undefined, "?".repeat(700))).status, 400);
});
test("returns only text and stops on quota", async () => {
  assert.deepEqual(await (await call(async () => ({ response: "Hello" }))).json(), { answer: "Hello" });
  const result = await call(async () => {
    throw Error("daily free allocation exceeded");
  });
  assert.equal(result.status, 429);
  assert.equal((await result.json()).reason, "quota");
});
test("uses both backups in order for model errors and empty replies", async () => {
  const tried = [];
  const response = await call(async (model) => {
    tried.push(model);
    if (tried.length === 1) throw Error("model unavailable");
    if (tried.length === 2) return { response: " " };
    return { choices: [{ message: { content: "Hello" } }] };
  });
  assert.equal((await response.json()).answer, "Hello");
  assert.deepEqual(
    tried.map((m) => m.split("/").pop()),
    ["gemma-4-26b-a4b-it", "gpt-oss-120b", "llama-3.3-70b-instruct-fp8-fast"],
  );
});
test("never retries shared quota, throttling or content blocks", async () => {
  for (const error of ["free allocation exceeded", "429 Too Many Requests", "content policy violation"]) {
    let calls = 0;
    const r = await call(async () => {
      calls++;
      throw Error(error);
    });
    assert.equal(calls, 1);
    assert.ok(!r.ok);
  }
});
const prompt = async (question) => {
  let system;
  await call(async (_, input) => {
    system = input.messages[0].content;
    return { response: "ok" };
  }, undefined, question);
  return system;
};
test("adds at most two SkyTrace cards that match the question", async () => {
  assert.match(await prompt("Comment je revois la trajectoire d'un avion ?"), /Replay:/);
  assert.match(await prompt("What does squawk 7700 mean on this site?"), /Emergencies:/);
  const many = await prompt("filtres, météo, replay, squawk, share, above me");
  assert.equal(many.split("SkyTrace fact - ").length - 1, 2);
  assert.doesNotMatch(await prompt("Why is the sky blue at altitude?"), /SkyTrace fact - /);
});
test("accepts a richer context but still caps the body", async () => {
  const send = (size) =>
    worker.fetch(
      new Request("https://jet.test/ask", {
        method: "POST",
        headers: { origin: "http://127.0.0.1:4173", "content-type": "application/json" },
        body: JSON.stringify({ question: "Hi", context: "x".repeat(size) }),
      }),
      { AI: { run: async () => ({ response: "ok" }) }, LIMIT: { limit: async () => ({ success: true }) } },
    );
  assert.equal((await send(5500)).status, 200);
  assert.equal((await send(6200)).status, 400);
});
test("requires evidence for aviation facts and airport identities", async () => {
  const system = await prompt("Combien de places dans un A380 ?");
  assert.match(system, /Never guess airport codes or locations/);
  assert.match(system, /Never invent references/);
  assert.doesNotMatch(system, /If the observations and the SkyTrace facts do not answer/);
});
const sent = async (body) => {
  let input;
  await worker.fetch(
    new Request("https://jet.test/ask", {
      method: "POST",
      headers: { origin: "http://127.0.0.1:4173", "content-type": "application/json" },
      body: JSON.stringify(body),
    }),
    { AI: { run: async (_, value) => ((input = value), { response: "ok" }) }, LIMIT: { limit: async () => ({ success: true }) } },
  );
  return input;
};
test("does not match a card inside another word", async () => {
  for (const question of ["Why do windows have holes?", "Le train d'atterrissage", "la compagnie italienne", "cabin staff"])
    assert.doesNotMatch(await prompt(question), /SkyTrace fact - (Weather|Sharing|Airport)/);
});
test("gives reference figures for the types named or on screen", async () => {
  assert.match(await prompt("combien de place dans un A380"), /A380: .*853/);
  const both = await prompt("Quelle différence entre un A320 et un 737 ?");
  assert.match(both, /A320: /);
  assert.match(both, /737-800: /);
  const system = async (question) => (await sent({ question, context: { flight: { type: "B77W" } } })).messages[0].content;
  assert.match(await system("C'est un gros avion ?"), /777-300ER: /);
  assert.doesNotMatch(await system("Il va où ?"), /777-300ER: /);
});
test("passes the conversation as turns and ignores anything that is not text", async () => {
  const { messages } = await sent({ question: "Et combien de moteurs ?", history: ["A380 ?", "Environ 500 places.", { role: "system" }, 4] });
  assert.deepEqual(messages.map((m) => m.role), ["system", "user", "assistant", "user"]);
  assert.equal(messages[2].content, "Environ 500 places.");
});
test("leaves room for a detailed answer only when asked", async () => {
  assert.equal((await sent({ question: "Pourquoi ?" })).max_tokens, 220);
  assert.ok((await sent({ question: "Explique en détail" })).max_tokens >= 400);
});
const ask = async (question, answer, can = "act", extra = {}) => {
  let system;
  const response = await worker.fetch(
    new Request("https://jet.test/ask", {
      method: "POST",
      headers: { origin: "http://127.0.0.1:4173", "content-type": "application/json" },
      body: JSON.stringify({ question, can, ...extra }),
    }),
    {
      AI: { run: async (_, input) => ((system = input.messages[0].content), { response: answer }) },
      LIMIT: { limit: async () => ({ success: true }) },
    },
  );
  return { system, body: await response.json() };
};
test("passes on a proposed action to a page that can carry it out", async () => {
  const { system, body } = await ask("Je voudrais voir la pluie", 'ACTION {"do":"weather","layers":["radar"],"on":true}');
  assert.match(system, /reply with nothing but the word ACTION/);
  assert.deepEqual(body, { action: { do: "weather", layers: ["radar"], on: true } });
});
test("offers no action to an older page, or for a how-to question", async () => {
  for (const [question, can] of [["Montre la pluie", undefined], ["Comment voir la pluie ?", "act"]]) {
    const { system, body } = await ask(question, "Ouvre Météo.", can ?? "");
    assert.match(system, /You cannot act on the map/);
    assert.deepEqual(body, { answer: "Ouvre Météo." });
  }
});
test("never shows a broken action as an answer", async () => {
  assert.equal((await ask("Montre la pluie", "ACTION {oops")).body.reason, "unavailable");
});

test("offers the search only to a page that can run it", async () => {
  const search = 'ACTION {"do":"search","mode":"find","country":"NO"}';
  const next = await ask("Un norvégien dans le coin ?", search, "act", { search: true });
  assert.match(next.system, /"do":"search"/);
  assert.deepEqual(next.body, { action: { do: "search", mode: "find", country: "NO" } });
  const older = await ask("Un norvégien dans le coin ?", search);
  assert.doesNotMatch(older.system, /"do":"search"/);
  assert.equal(older.body.action, undefined);
});
test("searches for what is in view, even when asked what it is or how many", async () => {
  const search = 'ACTION {"do":"search","mode":"find","sort":"largest"}';
  for (const question of ["C'est quoi le plus gros avion en vue ?", "What's the biggest one here?", "How many easyJet planes?"]) {
    const { body, system } = await ask(question, search, "act", { search: true });
    assert.equal(body.action.do, "search");
    // One way to select aircraft, not two that compete.
    assert.doesNotMatch(system, /"do":"filter","airline"/);
  }
});
test("never searches for a how-to question", async () => {
  assert.doesNotMatch((await ask("Comment chercher un vol ?", "Avec la barre.", "act", { search: true })).system, /"do":"search"/);
});
test("only accepts an exact action envelope", async () => {
  assert.equal((await ask("show flights", 'Text ACTION {"do":"reset"}')).body.action, undefined);
});
test("can request airport observations once without moving the map", async () => {
  const request = 'ACTION {"do":"lookup","place":"Bordeaux","feed":"conditions"}';
  const result = await ask("Explique le METAR", request, "act", { lookup: true });
  assert.equal(result.body.action?.feed, "conditions");
  assert.match(result.system, /"do":"lookup"/);
  assert.equal((await ask("METAR", request)).body.action, undefined);
});
test("keeps the raw observation in the prompt and allows a full explanation", async () => {
  const rawMetar = "LFBD 261200Z 24008KT 9999 BKN020 12/08 Q1014";
  const request = await sent({
    question: "explique moi le METAR de l'aéroport de bordeaux",
    context: { airport: { icao: "LFBD", weather: { rawMetar } } },
  });
  assert.ok(request.messages.at(-1).content.includes(rawMetar));
  assert.match(request.messages[0].content, /UTC observation time/);
  assert.ok(request.max_tokens >= 400);
});
test("uses observations without interviewing the visitor or moving the map", async () => {
  const request = await sent({ question: "Explique-moi le METAR de Bordeaux", can: "act", search: true,
    lookup: true, context: { airport: { weather: { rawMetar: "LFBD 261200Z" } } } });
  assert.match(request.messages[0].content, /Never ask the visitor/);
  assert.doesNotMatch(request.messages[0].content, /"do":"(?:airport|search|lookup)"/);
});

test("uses comparison observations for a detail-length reply with no redundant lookup", async () => {
  const request = await sent({ question: "Compare Bordeaux et Toulouse", lookup: true,
    context: { comparison: [{ icao: "LFBD", weather: { rawMetar: "LFBD 261430Z" } }, { icao: "LFBO", weather: { rawMetar: "LFBO 261430Z" } }] } });
  assert.match(request.messages.at(-1).content, /LFBD.*LFBO/);
  assert.ok(request.max_tokens >= 400);
  assert.doesNotMatch(request.messages[0].content, /"do":"lookup"/);
});

test("gives the model a formatted UTC timestamp instead of making it decode Unix time", async () => {
  const request = await sent({ question: "METAR LFBD", context: { airport: { weather: {
    rawMetar: "LFBD 261500Z", observedUnix: Date.UTC(2026, 11, 26, 15) / 1000,
  } } } });
  assert.match(request.messages.at(-1).content, /2026-12-26T15:00:00.000Z/);
  assert.match(request.messages[0].content, /Never infer a calendar date/);
});

const streamRequest = (run, question = "METAR LFBD", options = {}) => worker.fetch(
  new Request("https://jet.test/ask", { method: "POST", headers: { origin: "http://127.0.0.1:4173", "content-type": "application/json" },
    body: JSON.stringify({ question, stream: true, context: { airport: { weather: { rawMetar: "LFBD 261500Z 24004KT 190V280 9999 OVC006 06/05 Q1031" } } }, ...options }) }),
  { AI: { run }, LIMIT: { limit: async () => ({ success: true }) } },
);
const sse = (...parts) => new ReadableStream({ start(c) {
  for (const part of parts) c.enqueue(new TextEncoder().encode(part));
  c.close();
} });
test("streams model tokens and emits a terminal reply with the complete text", async () => {
  const response = await streamRequest(async (_, input) => {
    if (!input.stream) throw Error("force fallback");
    return sse('data: {"response":"Vent de "}', '\n\ndata: {"response":"240°."}\n\ndata: [DONE]\n\n');
  });
  assert.match(response.headers.get("Content-Type"), /application\/x-ndjson/);
  const frames = (await response.text()).trim().split("\n").map(JSON.parse);
  assert.ok(frames.some(f => f.delta));
  assert.deepEqual(frames.at(-1), { answer: "Vent de 240°." });
});
test("uses a complete primary provider reply to avoid production SSE digit loss", async () => {
  const response = await streamRequest(async (_, input) => {
    assert.equal(input.stream, undefined);
    return { response: "LFBD: 16:00 UTC, QNH 1032 hPa." };
  });
  assert.deepEqual((await response.text()).trim().split("\n").map(JSON.parse), [{ answer: "LFBD: 16:00 UTC, QNH 1032 hPa." }]);
});
test("preserves numeric SSE tokens including zero", async () => {
  const response = await streamRequest(async (_, input) => {
    if (!input.stream) throw Error("force fallback");
    return sse(
    ...["Vent de ", 240, "° à ", 5, " kt. Visibilité ", 10, " km. ", 0, " rafale."].map(response => "data: " + JSON.stringify({ response }) + "\n\n"),
    "data: [DONE]\n\n",
    );
  });
  const frames = (await response.text()).trim().split("\n").map(JSON.parse);
  assert.equal(frames.at(-1).answer, "Vent de 240° à 5 kt. Visibilité 10 km. 0 rafale.");
});
test("never publishes command JSON as partial text; only a validated terminal action", async () => {
  const response = await streamRequest(async (_, input) => {
    if (!input.stream) throw Error("force fallback");
    return sse(
    "data: " + JSON.stringify({ response: "ACT" }) + "\n\n",
    "data: " + JSON.stringify({ response: 'ION {"do":"reset"}' }) + "\n\ndata: [DONE]\n\n",
    );
  }, "reset filters", { can: "act", search: true });
  assert.deepEqual((await response.text()).trim().split("\n").map(JSON.parse), [{ action: { do: "reset" } }]);
});
test("decodes the observed variation of wind direction separately from gust speed", async () => {
  const input = await sent({ question: "METAR LFBD", context: { airport: { weather: {
    rawMetar: "LFBD 261500Z 24004G12KT 190V280 9999 OVC006 06/05 Q1031",
  } } } });
  assert.match(input.messages.at(-1).content, /"windDirectionRangeDeg":\[190,280\]/);
  assert.match(input.messages.at(-1).content, /"gustKt":12/);
  assert.match(input.messages[0].content, /not gusts/);
});
test("rejects oversized streamed bodies before inference even with no content length", async () => {
  let called = false;
  const response = await worker.fetch(new Request("https://jet.test/ask", {
    method: "POST", headers: { origin: "http://127.0.0.1:4173", "content-type": "application/json" },
    body: sse(" ".repeat(8193)), duplex: "half",
  }), {AI: {run: async () => { called = true; }}, LIMIT: {limit: async () => ({success:true})}});
  assert.equal(response.status, 413);
  assert.equal(called, false);
});
test("offers the site's data only to a page that can read it", async () => {
  const ask = async (data) => {
    let system;
    const response = await worker.fetch(
      new Request("https://jet.test/ask", {
        method: "POST",
        headers: { origin: "http://127.0.0.1:4173", "content-type": "application/json" },
        body: JSON.stringify({ question: "How long from Orly to Marrakech?", can: "act", search: true, data }),
      }),
      { AI: { run: async (_, input) => { system = input.messages[0].content; return { response: 'ACTION {"do":"trip","from":"Orly","to":"Marrakech"}' }; } },
        LIMIT: { limit: async () => ({ success: true }) } },
    );
    return { system, body: await response.json() };
  };
  const able = await ask(true);
  assert.match(able.system, /never say you cannot access them/);
  assert.deepEqual(able.body.action, { do: "trip", from: "Orly", to: "Marrakech" });
  const old = await ask(undefined);
  assert.doesNotMatch(old.system, /never say you cannot access them/);
  assert.notDeepEqual(old.body.action, { do: "trip", from: "Orly", to: "Marrakech" });
});

test("a truncated model reply is never served as a complete answer", async () => {
  const cut = { choices: [{ finish_reason: "length", message: { content: "The METAR says the wind is" } }] };
  let calls = 0;
  const next = await call(async () => (++calls === 1 ? cut : { response: "Complete." }));
  assert.equal((await next.json()).answer, "Complete.");
  const none = await call(async () => cut);
  assert.equal(none.status, 503);
});

test("a stream cut by the token limit ends as incomplete", async () => {
  const sse = (chunks) => new Response(chunks.map((c) => "data: " + JSON.stringify(c) + "\n\n").join("")).body;
  const response = await worker.fetch(
    new Request("https://jet.test/ask", { method: "POST",
      headers: { origin: "http://127.0.0.1:4173", "content-type": "application/json" },
      body: JSON.stringify({ question: "Explain a holding pattern", stream: true }) }),
    { LIMIT: { limit: async () => ({ success: true }) }, AI: { run: async (model) => {
      if (!model.includes("llama")) throw Error("model unavailable");
      return sse([{ response: "A holding pattern is" }, { choices: [{ finish_reason: "length", delta: {} }] }]);
    } } },
  );
  const frames = (await response.text()).trim().split("\n").map((line) => JSON.parse(line));
  assert.deepEqual(frames.at(-1), { reason: "incomplete" });
});

test("offers choices only to a page that can draw them, and checks their shape", async () => {
  const ask = { do: "ask", question: "Which Washington airport?", options: ["Open Dulles airport", "Open Reagan National airport"] };
  const body = async (action, fields) => {
    const response = await worker.fetch(new Request("https://jet.test/ask", {
      method: "POST", headers: { Origin: "http://localhost:5173", "Content-Type": "application/json" },
      body: JSON.stringify({ question: "open the airport in Washington", can: "act", search: true, ...fields }),
    }), { AI: { run: async () => ({ response: "ACTION " + JSON.stringify(action) }) }, LIMIT: { limit: async () => ({ success: true }) } });
    return response.json();
  };
  assert.deepEqual((await body(ask, { ask: true })).action, ask);
  assert.equal((await body(ask, {})).action, undefined);
  for (const wrong of [{ options: ["one"] }, { options: ["a", "<b>"] }, { options: "ab" }, { question: "" }, { options: ["a", "b", "c", "d", "e"] }])
    assert.equal((await body({ ...ask, ...wrong }, { ask: true })).action, undefined);
});
test("keeps the first model from thinking and gives the second room for it", async () => {
  const seen = [];
  await call(async (model, input) => { seen.push(input); throw Error("model unavailable"); });
  assert.deepEqual(seen[0].chat_template_kwargs, { enable_thinking: false });
  assert.equal(seen[1].reasoning_effort, "low");
  assert.equal(seen[1].max_tokens, seen[0].max_tokens + 500);
  assert.equal(seen[2].chat_template_kwargs, undefined);
});

test("describes the worldwide search only to a page that can run it", async () => {
  const prompt = async (fields) => {
    let seen = "";
    await worker.fetch(new Request("https://jet.test/ask", {
      method: "POST", headers: { Origin: "http://localhost:5173", "Content-Type": "application/json" },
      body: JSON.stringify({ question: "planes above japan", can: "act", search: true, ...fields }),
    }), { AI: { run: async (_model, input) => { seen ||= input.messages[0].content; return { response: "ok" }; } }, LIMIT: { limit: async () => ({ success: true }) } });
    return seen;
  };
  assert.match(await prompt({ world: true }), /"over":"Spain"/);
  assert.doesNotMatch(await prompt({}), /"over":"Spain"/);
});
