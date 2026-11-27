// The outpost never splits: every building stays connected to the rest.
// docs/PHYSICS.md § Validation, "Connectivity".

import test from "node:test";
import assert from "node:assert/strict";
import { addOutpost, buildNow, home } from "./helpers.mjs";
import { loadSim } from "./load-sim.mjs";
import { hexDistance } from "./bot.mjs";

// An independent check: flood-fill over hex distance 1, not the game's neighbors().
function connected(tiles) {
  const built = tiles.filter((t) => t.building);
  const seen = new Set([built[0]]);
  const stack = [built[0]];
  while (stack.length) {
    const t = stack.pop();
    for (const n of built) if (!seen.has(n) && hexDistance(t, n) === 1) { seen.add(n); stack.push(n); }
  }
  return seen.size === built.length;
}

for (const seed of [1, 2, 3, 4, 5]) {
  test(`random building and demolition never splits the outpost (seed ${seed})`, () => {
    const sim = loadSim();
    sim.createState(sim.missionById("the-outpost"), seed, "normal");
    const { state, BUILD_ORDER } = sim;
    const rng = sim.createRng(seed * 7919);
    const pick = (list) => list[Math.floor(sim.rngNext(rng) * list.length)];
    let demolished = 0, refused = 0;
    for (let i = 0; i < 400; i++) {
      state.outposts[0].resources.materials = state.credits = 1e6;
      const built = state.sites[0].tiles.filter((t) => t.building);
      if (sim.rngNext(rng) < 0.6 || built.length < 3) {
        const type = pick(BUILD_ORDER);
        const free = state.sites[0].tiles.filter((t) => !sim.buildBlocker(home(sim).site, type, t));
        if (free.length) sim.build(home(sim).site, type, pick(free));
      } else {
        const t = pick(built);
        // A construction site is cancelled rather than demolished; both must keep the outpost whole.
        if (t.building.construct > 0 ? sim.cancel(home(sim).site, t) : sim.demolish(home(sim).site, t)) demolished++;
        else refused++;
      }
      assert.ok(state.sites[0].tiles.some((t) => t.building), "the last building was demolished");
      assert.ok(connected(state.sites[0].tiles), `split after move ${i}`);
    }
    assert.ok(demolished > 20 && refused > 0, `demolished ${demolished}, refused ${refused}`);
  });
}

test("a building whose removal would split the outpost can't be demolished", () => {
  const sim = loadSim();
  sim.createState(sim.missionById("first-night"), 1101, "normal");
  const { state } = sim;
  state.outposts[0].resources.materials = state.credits = 1e6;
  // Grow a line east from the outpost, then try to remove its middle.
  const line = [];
  for (let i = 0; i < 3; i++) {
    const tip = line.length ? line[line.length - 1] : state.sites[0].tiles.find((t) => t.building && t.building.type === "solar");
    const next = sim.neighbors(home(sim).site, tip).find((n) => !n.building && n.col > tip.col && !sim.buildBlocker(home(sim).site, "battery", n));
    assert.ok(next, "no room to grow east");
    buildNow(sim, "battery", next);
    line.push(next);
  }
  assert.equal(sim.demolishBlocker(home(sim).site, line[1]), "Would disconnect the outpost");
  assert.equal(sim.demolish(home(sim).site, line[1]), false);
  assert.equal(sim.demolishBlocker(home(sim).site, line[2]), null);
});

test("an outpost's last building can't go, and says that's why", () => {
  const sim = loadSim();
  sim.createState(sim.missionById("outpost-two"), 1, "normal");
  const camp = addOutpost(sim, [[50, 10, "solar"]]);
  const site = sim.state.sites[camp.site];
  const only = sim.tileAt(site, 50, 10);
  assert.equal(sim.demolishBlocker(site, only), "It's the outpost's last building");
  only.building.construct = 1;   // still being built: the same for cancelling
  assert.equal(sim.cancelBlocker(site, only), "It's the outpost's last building");
});

test("demolishing or cancelling bare ground is refused with a reason, not an exception", () => {
  const sim = loadSim();
  sim.createState(sim.missionById("first-night"), 1, "normal");
  const { site } = home(sim);
  const bare = site.tiles.find((t) => !t.building);
  assert.equal(sim.demolishBlocker(site, bare), "Nothing here to remove");
  assert.equal(sim.cancelBlocker(site, bare), "Not under construction");
});
