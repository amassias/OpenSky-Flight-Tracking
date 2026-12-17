import { describe, expect, it } from "vitest";
import vercel from "../../vercel.json";

const policy = (vercel.headers.flatMap(rule => rule.headers).find(header => header.key === "Content-Security-Policy")?.value) ?? "";
const allowed = (directive: string) => policy.split(";").map(part => part.trim().split(/\s+/)).find(([name]) => name === directive) ?? [];
const sources = import.meta.glob(["../**/*.{ts,tsx}", "!../**/*.test.*"], { query: "?raw", import: "default", eager: true }) as Record<string, string>;

describe("content security policy", () => {
  it("lets the browser call every service the code requests", () => {
    const hosts = Object.values(sources).flatMap(code => [...code.matchAll(/(?:new URL|fetch)\(\s*[`"'](https:\/\/[a-z0-9.-]+)/g)].map(match => match[1]));
    expect(hosts).toContain("https://commons.wikimedia.org");
    for (const host of hosts) expect(allowed("connect-src"), host).toContain(host);
  });

  it("lets the Commons thumbnails show", () => {
    expect(allowed("img-src")).toContain("https://thumb.wikimedia.org");
  });
});
