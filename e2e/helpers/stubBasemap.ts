import type { Page } from "@playwright/test";

const tile = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAABQAAAAUCAIAAAAC64paAAAALElEQVR4nGNkCN3NQC5gIlsnw6hmkgET6VoQYFQziYCJVA3IYFQziYCiAAMAccQBOL5InQcAAAAASUVORK5CYII=", "base64");

export function stubBasemap(page: Page) {
  return page.route("https://tile.openstreetmap.org/**", route => route.fulfill({ contentType: "image/png", body: tile }));
}
