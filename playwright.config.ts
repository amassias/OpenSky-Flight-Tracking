import { defineConfig, devices } from "@playwright/test";

export default defineConfig({
  testDir: "./e2e",
  fullyParallel: true,
  // Browser animation and first-frame timing checks need an uncontended CPU in CI.
  workers: process.env.CI ? 1 : undefined,
  retries: process.env.CI ? 2 : 0,
  // A browser that cannot run the app fails every test and, with retries, used to hit the job
  // timeout (reported as "cancelled"). Stop early so the failure is visible and quick.
  maxFailures: process.env.CI ? 8 : 0,
  reporter: process.env.CI ? "github" : "list",
  use: {
    baseURL: "http://127.0.0.1:4173",
    trace: "on-first-retry",
    screenshot: "only-on-failure",
    // The first-visit tour is covered by its own spec; skip it elsewhere.
    storageState: { cookies: [], origins: [{ origin: "http://127.0.0.1:4173", localStorage: [{ name: "skytrace-onboarded", value: "true" }] }] },
  },
  projects: [
    { name: "chromium", use: { ...devices["Desktop Chrome"] } },
    {
      name: "firefox",
      use: {
        ...devices["Desktop Firefox"],
        // Headless Firefox has no WebGL on a CI runner (measured: no context under any preference),
        // and the map needs one. CI runs it headed under xvfb, where Mesa provides software WebGL.
        headless: !process.env.CI,
      },
    },
    { name: "webkit-mobile", use: { ...devices["iPhone 13"] } },
  ],
  webServer: {
    command: "npm run dev -- --host 127.0.0.1 --port 4173",
    url: "http://127.0.0.1:4173",
    reuseExistingServer: !process.env.CI,
  },
});
