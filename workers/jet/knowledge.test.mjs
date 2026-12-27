import test from "node:test";
import assert from "node:assert/strict";
import { factsFor } from "./knowledge.mjs";

test("altimetry questions carry the reference definitions to the model", () => {
  for (const question of ["Pourquoi le QNH change avant l'atterrissage ?", "Is QFE used by airliners?", "what setting for a flight level?"]) {
    const facts = factsFor(question).join(" ");
    assert.match(facts, /QNH.*above mean sea level/);
    assert.match(facts, /QFE.*above (?:the )?aerodrome/);
  }
  assert.doesNotMatch(factsFor("Who builds the A320?").join(" "), /QNH/);
});
