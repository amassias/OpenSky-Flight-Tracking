import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { describe, expect, it, vi } from "vitest";

const source = readFileSync("public/sw.js", "utf8");
const origin = "https://skytrace.example";

function worker() {
  const handlers = new Map<string, (event: unknown) => void>();
  const cache = { add: vi.fn(async () => undefined), put: vi.fn(async () => undefined), match: vi.fn(async () => new Response("Saved page")) };
  const caches = {
    open: vi.fn(async () => cache), match: cache.match,
    keys: vi.fn(async () => ["skytrace-shell-v1", "skytrace-assets-v1", "other-app"]),
    delete: vi.fn(async () => true),
  };
  const fetch = vi.fn(async () => new Response("{}", { headers: { "content-type": "application/json" } }));
  runInNewContext(source, {
    self: { addEventListener: (key: string, handler: (event: unknown) => void) => handlers.set(key, handler), location: { origin }, clients: { claim: vi.fn() } },
    caches, fetch, Response, URL,
  });
  function navigation(path: string) {
    const respondWith = vi.fn<(response: Promise<Response>) => void>();
    handlers.get("fetch")?.({ request: { url: origin + path, method: "GET", mode: "navigate" }, respondWith });
    return respondWith.mock.calls[0]?.[0];
  }
  return { cache, caches, fetch, handlers, navigation };
}

describe("offline application shell", () => {
  it("leaves direct API and non-app navigations to the browser", () => {
    const { navigation, fetch } = worker();
    expect(navigation("/api/health")).toBeUndefined();
    expect(navigation("/manifest.webmanifest")).toBeUndefined();
    expect(fetch).not.toHaveBeenCalled();
  });

  it("only caches HTML and keeps a separate key for the embedded page", async () => {
    const { navigation, fetch, cache } = worker();
    await navigation("/?at=0,0,2");
    expect(cache.put).not.toHaveBeenCalled();
    fetch.mockResolvedValueOnce(new Response("Map", { headers: { "content-type": "text/html; charset=utf-8" } }));
    await navigation("/embed?panel=1");
    expect(cache.put).toHaveBeenCalledWith("/embed", expect.any(Response));
    fetch.mockRejectedValueOnce(new Error("Offline"));
    expect(await (await navigation("/embed"))?.text()).toBe("Saved page");
    expect(cache.match).toHaveBeenCalledWith("/embed");
  });

  it("removes the old shell cache and leaves unrelated caches intact", async () => {
    const { handlers, caches } = worker();
    const waitUntil = vi.fn<(promise: Promise<unknown>) => void>();
    handlers.get("activate")?.({ waitUntil });
    await waitUntil.mock.calls[0][0];
    expect(caches.delete.mock.calls).toEqual([["skytrace-shell-v1"]]);
  });
});
