import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

// Create a slot before each POST, including lookups and failed sends. Never store user data.
export function budget(dir) {
  mkdirSync(dir, { recursive: true });
  const stopped = join(dir, "stopped");
  return {
    stop: () => writeFileSync(stopped, new Date().toISOString()),
    reserve() {
      if (existsSync(stopped)) return false;
      for (let i = 1; i <= 6; i++) {
        try {
          writeFileSync(join(dir, String(i)), new Date().toISOString(), { flag: "wx" });
          return true;
        } catch (error) {
          if (error.code !== "EEXIST") throw error;
        }
      }
      return false;
    },
  };
}
