// Each step, every resource changes by rate × SIM_STEP and is then clamped:
// at zero, power at the battery capacity, and propellant at the tanks'. That
// holds for the outpost's stores and for the global credits. docs/PHYSICS.md § Validation,
// "Resource bookkeeping". Events are switched off, because a supply drop adds
// resources outside the flows; so does selling samples at the station.

import test from "node:test";
import assert from "node:assert/strict";
import { home, stores } from "./helpers.mjs";
import { play } from "./bot.mjs";
import { loadSim } from "./load-sim.mjs";
import { STRATEGIES } from "./strategies.mjs";

const { MISSIONS, RESOURCES, SIM_STEP } = loadSim();

for (const m of MISSIONS) {
  test(`${m.name}: resources follow the rates`, () => {
    let before, aboard, sold, checked = 0;
    const { state: end } = play({
      mission: m.id, seed: m.seed ?? 7, moves: STRATEGIES[m.id].win, maxTicks: 6000,
      override: { events: null },
      beforeStep: (sim) => { before = stores(sim); sold = sim.state.stats.samplesSold; aboard = Object.fromEntries(RESOURCES.map(({ key }) => [key, sim.holdStock(home(sim).outpost, key)])); },
      afterStep: (sim) => {
        const { state } = sim;
        const { outpost } = home(sim);
        const after = stores(sim);
        for (const { key } of RESOURCES) {
          // Credits are one purse: their rate is the sum over every outpost.
          const rate = key === "credits"
            ? state.outposts.reduce((sum, o) => sum + o.rates.credits, 0)
            : outpost.rates[key];
          // Run short, an outpost draws on the rovers docked at it instead of
          // stopping at zero: that step is outside this check.
          if (before[key] + rate * SIM_STEP < 0 && aboard[key] > 0) continue;
          // Samples sold at the station pay credits outside any rate.
          if (key === "credits" && state.stats.samplesSold !== sold) continue;
          let expected = Math.max(0, before[key] + rate * SIM_STEP);
          if (key === "power") expected = Math.min(outpost.powerCapacity, expected);
          if (key === "methane" || key === "lox") expected = Math.min(outpost.tankCapacity[key], expected);
          assert.equal(after[key], expected, `${key} on tick ${state.tick}`);
        }
        checked++;
      },
    });
    // A mission won quickly (Pad, First Hop) is checked for as long as it ran.
    assert.ok(checked > 1000 || end.over === "win", `only ${checked} steps checked`);
  });
}
