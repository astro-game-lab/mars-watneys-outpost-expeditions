// Every mission is winnable at every difficulty, and the strategy its
// briefing warns against loses. docs/PHYSICS.md § Validation, "Mission balance".
// Chapters 1 and 2 here; chapter 3 and the sandbox in balance-flying.test.mjs.

import test from "node:test";
import assert from "node:assert/strict";
import { STRATEGIES } from "./strategies.mjs";
import { loadSim } from "./load-sim.mjs";
import { balanceTests } from "./balance-run.mjs";

const { MISSIONS } = loadSim();

test("every mission has a strategy", () => {
  // MISSIONS lives in the simulation's realm, so copy its ids into a local array.
  assert.deepEqual(Object.keys(STRATEGIES).sort(), [...MISSIONS.map((m) => m.id)].sort());
});

balanceTests((m) => (m.chapter || 1) <= 2);
