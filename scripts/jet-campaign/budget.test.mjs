import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { budget } from "./budget.mjs";

test("the sixth reservation exhausts the campaign across restarts", () => {
  const dir = mkdtempSync(join(tmpdir(), "jet-budget-"));
  for (let i=0; i<6; i++) assert.ok(budget(dir).reserve());
  assert.equal(budget(dir).reserve(), false);
});
test("a throttle prevents further sends even after restarting", () => {
  const dir = mkdtempSync(join(tmpdir(), "jet-stop-"));
  budget(dir).stop();
  assert.equal(budget(dir).reserve(), false);
});
