import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";

// Apart from the test suite: this measures, on a frozen world, and needs files that are not in the repository.
export default defineConfig({
  plugins: [react()],
  root: process.cwd(),
  test: { environment: "jsdom", setupFiles: "./src/test/setup.ts", include: [`scripts/jet-campaign/world/${process.env.JET_RUN ?? "bench"}.tsx`], testTimeout: 600_000, hookTimeout: 60_000 },
});
