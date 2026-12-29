import type { Page } from "@playwright/test";

const tile = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAABQAAAAUCAIAAAAC64paAAAALElEQVR4nGNkCN3NQC5gIlsnw6hmkgET6VoQYFQziYCJVA3IYFQziYCiAAMAccQBOL5InQcAAAAASUVORK5CYII=", "base64");

/** Without its vector tiles the map falls back to the images, which are answered here: no test needs the network for its background. */
export async function stubBasemap(page: Page) {
  await page.route("https://tiles.openfreemap.org/**", route => route.abort());
  await page.route("https://tile.openstreetmap.org/**", route => route.fulfill({ contentType: "image/png", body: tile }));
}
