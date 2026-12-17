import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import { loadEnv } from "vite";
import { readFileSync } from "node:fs";

// The logo catalogue records when each image was checked and why some are off. The app only needs
// the enabled codes and their addresses, so the bundle gets those and the JSON stays the source.
const compactLogoCatalogue = {
  name: "compact-logo-catalogue",
  enforce: "pre" as const,
  // A virtual id, so that Vite's own JSON plugin does not parse the generated module.
  resolveId(source: string) {
    return source.endsWith("/data/airline-logos.json") ? "\0airline-logos" : null;
  },
  load(id: string) {
    if (id !== "\0airline-logos") return null;
    const assets = (JSON.parse(readFileSync(new URL("./data/airline-logos.json", import.meta.url), "utf8")) as { iata: string; url: string; disabled_reason?: string }[])
      .filter(asset => !asset.disabled_reason);
    const cdn = (iata: string) => `https://images.kiwi.com/airlines/64x64/${iata}.png`;
    const standard = assets.filter(asset => asset.url === cdn(asset.iata)).map(asset => asset.iata);
    const others = assets.filter(asset => asset.url !== cdn(asset.iata)).map(({ iata, url }) => ({ iata, url }));
    return { code: `export default ${JSON.stringify(standard.join(" "))}.split(" ").map(iata => ({ iata, url: "https://images.kiwi.com/airlines/64x64/" + iata + ".png" })).concat(${JSON.stringify(others)});`, map: null };
  },
};

export default defineConfig(({ mode }) => {
  const environment = loadEnv(mode, process.cwd(), "");
  const apiOrigin = environment.SKYTRACE_API_ORIGIN || "http://localhost:8000";

  return {
    plugins: [compactLogoCatalogue, react(), {
      name: "aircraft-sprite",
      // One shared vector sprite in the initial document: no model requests,
      // duplicated path geometry per marker, or geometry in the JS entry.
      transformIndexHtml(html) {
        const sprite = readFileSync(new URL("./src/assets/aircraft/models/sprites.svg", import.meta.url), "utf8");
        return html.replace("</body>", `${sprite}</body>`);
      },
    }],
    server: {
      port: 5173,
      proxy: {
        "/api": { target: apiOrigin, changeOrigin: true },
        "/aircraft.svg": { target: apiOrigin, changeOrigin: true },
      },
    },
    build: {
      outDir: "dist",
      sourcemap: true,
      chunkSizeWarningLimit: 1000, // the maplibre chunk is about 940 kB raw (ADR 0010)
      rollupOptions: {
        output: {
          // Libraries change far less often than the app, so they ship in one
          // chunk that stays cached across deploys. A single vendor chunk
          // cannot form an import cycle between library chunks (splitting
          // React from its consumers broke module initialisation order).
          //
          // MapLibre GL is the one exception (ADR 0010): it is about as large
          // as everything else together and imports nothing from the other
          // libraries, so it loads as its own chunk right after the first
          // paint instead of delaying it.
          manualChunks(id) {
            if (id.includes("/node_modules/maplibre-gl/") || id.includes("/node_modules/@mapbox/") || id.includes("/node_modules/@maplibre/")) return "maplibre";
            return id.includes("/node_modules/") ? "vendor" : undefined;
          },
        },
      },
    },
    test: {
      environment: "jsdom",
      setupFiles: "./src/test/setup.ts",
      include: ["src/**/*.test.{ts,tsx}"],
      css: true,
      testTimeout: 15_000,
    },
  };
});
