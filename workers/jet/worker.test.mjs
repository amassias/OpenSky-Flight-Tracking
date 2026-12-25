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
    ["mistral-small-3.1-24b-instruct", "llama-3.3-70b-instruct-fp8-fast", "llama-4-scout-17b-16e-instruct"],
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
  assert.equal((await send(4500)).status, 200);
  assert.equal((await send(5200)).status, 400);
});
test("lets general aviation questions be answered without screen data", async () => {
  const system = await prompt("Combien de places dans un A380 ?");
  assert.match(system, /general aviation knowledge/);
  assert.doesNotMatch(system, /If the observations and the SkyTrace facts do not answer/);
});
