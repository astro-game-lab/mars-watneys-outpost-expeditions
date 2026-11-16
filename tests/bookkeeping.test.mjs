// Each step, every resource changes by rate × SIM_STEP and is then clamped:
// at zero, and power at the battery capacity. That holds for the outpost's
// stores and for the global credits. docs/PHYSICS.md § Validation,
// "Resource bookkeeping". Events are switched off, because a supply drop adds
// resources outside the flows.

import test from "node:test";
import assert from "node:assert/strict";
import { home, stores } from "./helpers.mjs";
import { play } from "./bot.mjs";
import { loadSim } from "./load-sim.mjs";
import { STRATEGIES } from "./strategies.mjs";

const { MISSIONS, RESOURCES, SIM_STEP } = loadSim();

for (const m of MISSIONS) {
  test(`${m.name}: resources follow the rates`, () => {
    let before, jobsBefore, checked = 0;
    play({
      mission: m.id, seed: m.seed ?? 7, moves: STRATEGIES[m.id].win, maxTicks: 6000,
      override: { events: null },
      beforeStep: (sim) => { before = stores(sim); jobsBefore = sim.state.vehicles.reduce((n, v) => n + v.jobs.length, 0); },
      afterStep: (sim) => {
        const { state } = sim;
        // A load or unload finishing moves stores outright, outside the rates.
        if (state.vehicles.reduce((n, v) => n + v.jobs.length, 0) !== jobsBefore) return;
        const { outpost } = home(sim);
        const after = stores(sim);
        for (const { key } of RESOURCES) {
          // Credits are one purse: their rate is the sum over every outpost.
          const rate = key === "credits"
            ? state.outposts.reduce((sum, o) => sum + o.rates.credits, 0)
            : outpost.rates[key];
          let expected = Math.max(0, before[key] + rate * SIM_STEP);
          if (key === "power") expected = Math.min(outpost.powerCapacity, expected);
          assert.equal(after[key], expected, `${key} on tick ${state.tick}`);
        }
        checked++;
      },
    });
    assert.ok(checked > 1000, `only ${checked} steps checked`);
  });
}
