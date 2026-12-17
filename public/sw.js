// SkyTrace serves the last application shell during an offline navigation.
const SHELL = "skytrace-shell-v2";
const ASSETS = "skytrace-assets-v1";

function isHtml(response) {
  return response.ok && /^text\/html(?:;|$)/i.test(response.headers.get("content-type") || "");
}

self.addEventListener("install", (event) => {
  event.waitUntil((async () => {
    const response = await fetch("/", { cache: "reload" });
    if (!isHtml(response)) throw new Error("Application shell unavailable");
    const cache = await caches.open(SHELL);
    await cache.put("/", response);
    await self.skipWaiting();
  })());
});

self.addEventListener("activate", (event) => {
  event.waitUntil(caches.delete("skytrace-shell-v1").then(() => self.clients.claim()));
});

async function navigate(request, key) {
  let response;
  try {
    response = await fetch(request);
  } catch {
    const cache = await caches.open(SHELL);
    return await cache.match(key) || Response.error();
  }
  if (isHtml(response) && !response.redirected) {
    try {
      const cache = await caches.open(SHELL);
      await cache.put(key, response.clone());
    } catch { /* A storage failure should not interrupt an online navigation. */ }
  }
  return response;
}

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  if (request.mode === "navigate") {
    if (url.pathname === "/" || url.pathname === "/embed") event.respondWith(navigate(request, url.pathname));
    return;
  }

  // Hashed build files never change under their name: keep the first copy.
  if (url.pathname.startsWith("/assets/")) {
    event.respondWith(
      caches.open(ASSETS).then((cache) =>
        cache.match(request).then((cached) => cached || fetch(request).then((response) => {
          if (response.ok) cache.put(request, response.clone());
          return response;
        })),
      ),
    );
  }
});
