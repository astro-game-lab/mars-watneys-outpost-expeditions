// An outpost keeps a list of its buildings' tiles, so nothing has to scan the
// whole site to find them. The list must always match the site, and stay
// sorted by tile index: loops over it then run in the same order a scan would,
// which keeps the simulation's arithmetic and random draws in order.

import test from "node:test";
import assert from "node:assert/strict";
import { home } from "./helpers.mjs";
import { loadSim, snapshot } from "./load-sim.mjs";

// The building tiles a scan of the site finds, by index.
const scan = (site) => site.tiles.flatMap((t, i) => (t.building ? [i] : []));

for (const seed of [1, 2, 3, 4, 5]) {
  test(`an outpost's tile list matches its site through random building, demolition and cancelling (seed ${seed})`, () => {
    const sim = loadSim();
    sim.createState(sim.missionById("the-outpost"), seed, "normal");
    const { state, BUILD_ORDER } = sim;
    const { site, outpost } = home(sim);
    const rng = sim.createRng(seed * 104729);
    const pick = (list) => list[Math.floor(sim.rngNext(rng) * list.length)];
    const moves = { build: 0, demolish: 0, cancel: 0 };
    for (let i = 0; i < 400; i++) {
      outpost.resources.materials = state.credits = 1e6;
      const built = site.tiles.filter((t) => t.building);
      if (sim.rngNext(rng) < 0.6 || built.length < 3) {
        const type = pick(BUILD_ORDER);
        const free = site.tiles.filter((t) => !sim.buildBlocker(site, type, t));
        if (free.length && sim.build(site, type, pick(free))) moves.build++;
      } else {
        const t = pick(built);
        if (t.building.construct > 0) { if (sim.cancel(site, t)) moves.cancel++; }
        else if (sim.demolish(site, t)) moves.demolish++;
      }
      // Finish a construction site now and then, so there's something to demolish.
      if (sim.rngNext(rng) < 0.3) {
        const sites = site.tiles.filter((t) => t.building && t.building.construct > 0);
        if (sites.length) pick(sites).building.construct = 0;
      }
      assert.equal(snapshot(outpost.tiles), snapshot(scan(site)), `after move ${i}`);
    }
    assert.ok(moves.build > 50 && moves.demolish > 10 && moves.cancel > 10, snapshot(moves));
  });
}

test("buildings() returns the outpost's tiles in tile order, whatever order they were built in", () => {
  const sim = loadSim();
  sim.createState(sim.missionById("the-outpost"), 1, "normal");
  const { site, outpost } = home(sim);
  outpost.resources.materials = sim.state.credits = 1e6;
  // Build outwards, picking the highest free index each time, so the build
  // order runs against tile order.
  for (let i = 0; i < 6; i++) {
    const free = site.tiles.filter((t) => !sim.buildBlocker(site, "solar", t));
    assert.ok(sim.build(site, "solar", free[free.length - 1]));
  }
  const indices = sim.buildings(outpost).map((t) => sim.tileIndex(site, t));
  assert.deepEqual([...indices], [...indices].sort((a, b) => a - b));
  assert.equal(snapshot(indices), snapshot(scan(site)));
});

test("each building belongs to the outpost it was built onto", () => {
  const sim = loadSim();
  sim.createState(sim.missionById("the-outpost"), 1, "normal");
  const { site, outpost } = home(sim);
  outpost.resources.materials = sim.state.credits = 1e6;
  const t = site.tiles.find((t) => !sim.buildBlocker(site, "solar", t));
  assert.equal(sim.outpostOf(site, t), null);
  assert.equal(sim.outpostNear(site, t), outpost);
  assert.ok(sim.build(site, "solar", t));
  assert.equal(sim.outpostOf(site, t), outpost);
});

test("a shortage warning names the outpost it's about, with several", async () => {
  const { addOutpost, moveTo } = await import("./helpers.mjs");
  const { loadUi } = await import("./load-ui.mjs");
  const ui = loadUi();
  ui.createState({ ...ui.missionById("the-outpost"), events: null }, 1, "normal");
  const { state } = ui;
  const camp = addOutpost(ui, [[2, 2, "solar"]], { oxygen: 1, water: 500, food: 500 });
  moveTo(state.crewMembers[0], camp);
  ui.refreshFlows(camp);
  state.outbox.length = 0;
  state.lastSaid = {};
  ui.checkWarnings();
  const line = state.outbox.find((m) => m.kind === "line" && m.key === "lowOxygen");
  assert.ok(line, "the camp is short of oxygen");
  assert.equal(JSON.stringify(line.where), JSON.stringify({ site: camp.site, tile: camp.tiles[0] }));
  ui.run("globalThis.said = []; say = (text) => said.push(text);");
  ui.drainOutbox();
  assert.ok(ui.run("said").some((t) => t.includes(`${camp.name}:</span> Oxygen is dropping`)), "the message names the camp");
});
