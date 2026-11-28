// Exploring the fog (D12, D13): a crewed rover plans through fog as if it
// were passable, reveals the ground within ROVER.reveal tiles of every tile it
// enters, and re-plans when what it sees blocks the way. A robotic rover does
// neither.

import test from "node:test";
import assert from "node:assert/strict";
import { home, roverWorld, addRover } from "./helpers.mjs";
import { loadSim } from "./load-sim.mjs";

// The rover crewed by Watney with supplies to spare, at Acidalia with every
// tile regolith and only the starting area discovered.
function expedition() {
  const sim = roverWorld(loadSim, { open: true });
  const v = addRover(sim);
  v.cargo = { water: 40, food: 40, oxygen: 40 };
  assert.equal(sim.act({ kind: "board", vehicle: 0, member: 0 }), null);
  const { site } = home(sim);
  const at = sim.vehicleTile(v);
  return { sim, v, site, col: at.col, row: at.row };
}

// Drive to a tile and record each tile the rover enters, and what's said.
function driveTo(sim, v, t, { saveAt = -1 } = {}) {
  const site = home(sim).site;
  const refused = sim.act({ kind: "drive", vehicle: v.id, site: 0, tile: sim.tileIndex(site, t) });
  assert.equal(refused, null);
  const trail = [], said = [];
  for (let i = 0; i < 4000 && sim.state.vehicles[v.id].route; i++) {
    if (i === saveAt) sim.restore(sim.serialize(sim.state));
    const before = sim.state.vehicles[v.id].tile;
    sim.updateGame();
    if (sim.state.vehicles[v.id].tile !== before) trail.push(sim.state.vehicles[v.id].tile);
    said.push(...sim.state.outbox.map((m) => m.text || ""));
    sim.state.outbox.length = 0;
  }
  return { trail, said };
}

const discoveredInColumn = (sim, site, col) => site.tiles.filter((t) => t.col === col && sim.isDiscovered(site, t)).map((t) => t.row);

test("a crewed rover drives into the fog and leaves a revealed swath 11 tiles wide", () => {
  const { sim, v, site, col, row } = expedition();
  const target = sim.tileAt(site, col + 18, row);
  assert.ok(!sim.isDiscovered(site, target));
  const plan = sim.planRoute(v, site, target);
  assert.equal(plan.blocker, null);
  assert.ok(plan.estimate, "a path into fog is an estimate");
  assert.equal(plan.path.length, 18);
  driveTo(sim, v, target);
  assert.equal(v.tile, sim.tileIndex(site, target));
  const rows = [...discoveredInColumn(sim, site, col + 12)].sort((a, b) => a - b);
  assert.deepEqual(rows, Array.from({ length: 2 * sim.ROVER.reveal + 1 }, (_, i) => row - sim.ROVER.reveal + i));
});

test("a robotic rover can't head into the fog, and reveals nothing as it drives", () => {
  const sim = roverWorld(loadSim, { open: true });
  const v = addRover(sim);
  const { site } = home(sim);
  const at = sim.vehicleTile(v);
  assert.equal(sim.routeBlocker(v, site, sim.tileAt(site, at.col + 18, at.row)), "A robotic rover can't drive into unexplored ground");
  const known = site.tiles.filter((t) => sim.isDiscovered(site, t) && !sim.routeBlocker(v, site, t))
    .sort((a, b) => sim.hexDistance(b, at) - sim.hexDistance(a, at))[0];
  const fog = [...site.fog];
  driveTo(sim, v, known);
  assert.equal(v.tile, sim.tileIndex(site, known));
  assert.deepEqual([...site.fog], fog);
});

// A ridge of rock hidden in the fog across the straight way east, with a way
// round below it.
function hiddenRidge() {
  const e = expedition();
  const { sim, site, col, row } = e;
  for (let r = row - 8; r <= row + 6; r++) sim.tileAt(site, col + 10, r).terrain = "rocky";
  return { ...e, target: sim.tileAt(site, col + 18, row) };
}

test("when the fog lifts on a ridge across its way, a crewed rover finds a way round, the same way every time", () => {
  const run = () => {
    const { sim, v, site, target } = hiddenRidge();
    assert.equal(sim.planRoute(v, site, target).path.length, 18, "planned straight through the fog");
    const { trail } = driveTo(sim, v, target);
    assert.equal(v.tile, sim.tileIndex(site, target));
    assert.ok(trail.every((i) => site.tiles[i].terrain !== "rocky"), "never onto rock");
    assert.ok(trail.length > 18, `the way round is longer: ${trail.length}`);
    return trail;
  };
  assert.deepEqual([...run()], [...run()]);
});

// Found playing Sample Return at Oxia Planum: a rover at the edge of the
// explored ground planned its first step into fog. Setting off lifted that
// fog and showed boulders, and the rover stopped at once ("Something's in the
// rover's way") instead of going round them.
test("when setting off shows boulders on the very first step, a crewed rover goes round them", () => {
  const { sim, v, site, col, row } = expedition();
  const target = sim.tileAt(site, col + 10, row);
  const first = site.tiles[sim.planRoute(v, site, target).path[0]];
  site.fog[sim.tileIndex(site, first)] = 0;   // the next tile is still unexplored...
  first.terrain = "rocky";                     // ...and is boulders
  assert.equal(sim.planRoute(v, site, target).path[0], sim.tileIndex(site, first), "planned straight into the fog");
  const { trail, said } = driveTo(sim, v, target);
  assert.ok(!said.some((s) => /in the rover's way/.test(s)), `it stopped: ${said.join(" / ")}`);
  assert.equal(v.tile, sim.tileIndex(site, target));
  assert.ok(!trail.includes(sim.tileIndex(site, first)), "never onto the boulders");
});

test("a target walled off in the fog: the rover gets as close as it can, and says so", () => {
  const { sim, v, site, col, row } = expedition();
  const target = sim.tileAt(site, col + 18, row);
  for (const t of site.tiles) if (sim.hexDistance(t, target) === 2) t.terrain = "rocky";
  const { said } = driveTo(sim, v, target);
  assert.equal(v.route, null);
  assert.equal(sim.hexDistance(sim.vehicleTile(v), target), 3, "just outside the ring");
  assert.ok(said.some((t) => /as close as I can get/.test(t)), said.join(" | "));
});

test("a building put up on a rover's destination: it stops beside it, and says what's there", () => {
  const { sim, v, site, col, row } = expedition();
  const target = sim.tileAt(site, col + 6, row);
  assert.equal(sim.act({ kind: "drive", vehicle: v.id, site: 0, tile: sim.tileIndex(site, target) }), null);
  target.building = { type: "solar", construct: 0, level: 1, priority: "normal", queued: {} };   // as if built there meanwhile
  const said = [];
  for (let i = 0; i < 4000 && v.route; i++) {
    sim.updateGame();
    for (const m of sim.state.outbox.splice(0)) said.push(m.text);
  }
  assert.equal(sim.hexDistance(sim.vehicleTile(v), target), 1);
  assert.ok(said.some((t) => /Something's been built on that spot/.test(t)), said.join(" | "));
  assert.ok(!said.some((t) => /Rocks and ridges/.test(t)), said.join(" | "));
});

test("a detour can run the battery flat: the rover stops, says so, and never goes below zero", () => {
  const { sim, v, site, target } = hiddenRidge();
  v.charge = sim.planRoute(v, site, target).energy + 0.5;
  const { said } = driveTo(sim, v, target);
  assert.notEqual(v.tile, sim.tileIndex(site, target));
  assert.ok(v.charge >= 0 && v.charge < sim.ROVER.energyPerTile);
  assert.ok(said.some((t) => /battery is flat/.test(t)), said.join(" | "));
});

test("a save mid-exploration restores and carries on exactly as if it never stopped", () => {
  const run = (saveAt) => {
    const { sim, v, target } = hiddenRidge();
    driveTo(sim, v, target, { saveAt });
    // What the mission sets is rebuilt from its id on restore, so this test's
    // own changes to the mission don't survive it: compare what play changes.
    const { mission, events, specs, climate, outbox, ...played } = sim.state;
    return sim.canonicalJson(played);
  };
  assert.equal(run(57), run(-1));
});
