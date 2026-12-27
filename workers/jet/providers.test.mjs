import test from "node:test";
import assert from "node:assert/strict";
import worker from "./worker.mjs";

const send = (env, body = {}) => worker.fetch(new Request("https://jet.test/ask", {
  method: "POST",
  headers: { origin: "http://127.0.0.1:4173", "content-type": "application/json" },
  body: JSON.stringify({ question: "What is QNH?", fallback: true, ...body }),
}), { LIMIT: { limit: async () => ({ success: true }) }, ...env });
const quota = { run: async () => { throw Error("daily free allocation exceeded"); } };

test("uses Groq when Cloudflare's daily allocation is exhausted", async (t) => {
  const calls = [];
  t.mock.method(globalThis, "fetch", async (url, options) => {
    calls.push([String(url), options]);
    return Response.json({ choices: [{ message: { content: "QNH is the altimeter setting." } }] });
  });
  const result = await send({ AI: quota, GROQ_API_KEY: "test-key" });
  assert.deepEqual(await result.json(), { answer: "QNH is the altimeter setting." });
  assert.equal(calls.length, 1);
  assert.match(calls[0][0], /^https:\/\/api\.groq\.com\//);
  assert.equal(calls[0][1].headers.Authorization, "Bearer test-key");
});

test("never sends data to secondary providers without permission", async (t) => {
  const fetch = t.mock.method(globalThis, "fetch", async () => { throw Error("unexpected"); });
  const result = await send({ AI: quota, GROQ_API_KEY: "test-key" }, { fallback: false });
  assert.equal((await result.json()).reason, "quota");
  assert.equal(fetch.mock.callCount(), 0);
});

test("tries SambaNova after Groq throttles, including for streaming clients", async (t) => {
  const calls = [];
  t.mock.method(globalThis, "fetch", async (url, options) => {
    calls.push([String(url), options]);
    if (String(url).includes("groq.com")) return new Response("", { status: 429 });
    return Response.json({ choices: [{ message: { content: "QNH is pressure." } }] });
  });
  const response = await send({ AI: quota, GROQ_API_KEY: "test", SAMBANOVA_API_KEY: "test" }, { stream: true });
  assert.deepEqual(JSON.parse((await response.text()).trim()), { answer: "QNH is pressure." });
  assert.equal(calls.length, 2);
  assert.match(calls[1][0], /api\.sambanova\.ai/);
  const input = JSON.parse(calls[1][1].body);
  assert.ok(input.messages[0].content.includes("You are Jet"));
  assert.equal(input.messages.at(-1).role, "user");
});

test("does not bypass a safety refusal", async (t) => {
  const fetch = t.mock.method(globalThis, "fetch", async () => { throw Error("unexpected"); });
  const response = await send({ AI: { run: async () => { throw Error("content policy violation"); } }, GROQ_API_KEY: "test" });
  assert.equal((await response.json()).reason, "blocked");
  assert.equal(fetch.mock.callCount(), 0);
});

test("Ollama requires a configured HTTPS server and model", async (t) => {
  const calls = [];
  t.mock.method(globalThis, "fetch", async (url, options) => {
    calls.push([String(url), options]);
    return Response.json({ message: { content: "QNH is pressure." }, done: true });
  });
  const base = { AI: quota, OLLAMA_MODEL: "qwen2.5:3b" };
  const invalid = await send({ ...base, OLLAMA_BASE_URL: "http://127.0.0.1:11434" });
  assert.equal((await invalid.json()).reason, "quota");
  assert.equal(calls.length, 0);
  const response = await send({ ...base, OLLAMA_BASE_URL: "https://ollama.example", OLLAMA_API_KEY: "secret" });
  assert.equal((await response.json()).answer, "QNH is pressure.");
  assert.equal(calls[0][0], "https://ollama.example/api/chat");
  assert.equal(JSON.parse(calls[0][1].body).model, "qwen2.5:3b");
  assert.equal(calls[0][1].headers.Authorization, "Bearer secret");
  assert.equal(calls[0][1].redirect, "manual");
});

test("stops on an explicit secondary safety refusal", async (t) => {
  const calls = [];
  t.mock.method(globalThis, "fetch", async (url) => {
    calls.push(String(url));
    return Response.json({ error: { code: "content_policy_violation", message: "Content policy violation" } }, { status: 400 });
  });
  const response = await send({ AI: quota, GROQ_API_KEY: "test", SAMBANOVA_API_KEY: "test" });
  assert.equal((await response.json()).reason, "blocked");
  assert.equal(calls.length, 1);
});

test("can use a secondary when Cloudflare authentication fails", async (t) => {
  t.mock.method(globalThis, "fetch", async () => Response.json({ choices: [{ message: { content: "Answer" } }] }));
  const response = await send({ AI: { run: async () => { throw Error("unauthorized"); } }, GROQ_API_KEY: "test" });
  assert.deepEqual(await response.json(), { answer: "Answer" });
});
