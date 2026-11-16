// Pathfinding for rovers (js/paths.js): A* over the hex grid finds a shortest
// drive, never crosses what blocks a rover, and breaks ties the same way
// every time.

import test from "node:test";
import assert from "node:assert/strict";
import { loadSim } from "./load-sim.mjs";

// A simulation with a handmade site of its own, fully discovered. Rows use
// the map characters (. regolith, r rocky, i ice, $ high-resource,
// # impassable), plus B for a building.
function grid(rows) {
  const sim = loadSim();
  sim.createState({ ...sim.missionById("the-outpost"), sites: undefined, map: null, events: null }, 1, "normal");
  const site = { id: "test", cols: rows[0].length, rows: rows.length, tiles: [], fog: [] };
  rows.forEach((line, row) => [...line].forEach((ch, col) => {
    site.tiles.push({ col, row, terrain: ch === "B" ? "regolith" : sim.TERRAIN_CHARS[ch], building: ch === "B" ? sim.makeBuilding("solar") : null });
    site.fog.push(1);
  }));
  sim.state.sites.push(site);
  return { sim, site, at: (col, row) => sim.tileAt(site, col, row) };
}

// The number of steps on a shortest drive, by breadth-first search: an
// independent check on A*. null if there's no way.
function bfsSteps(sim, site, from, to, opts = {}) {
  const dist = new Map([[from, 0]]);
  const queue = [from];
  while (queue.length) {
    const t = queue.shift();
    if (t === to) return dist.get(t);
    for (const n of sim.neighbors(site, t)) {
      if (dist.has(n) || !sim.passable(site, n, opts)) continue;
      dist.set(n, dist.get(t) + 1);
      queue.push(n);
    }
  }
  return null;
}

// A path is a chain of neighbours from `from`, each passable, ending at `to`.
function assertDrivable(sim, site, from, to, path, opts = {}) {
  let prev = from;
  for (const i of path) {
    const t = site.tiles[i];
    assert.ok(sim.neighbors(site, prev).includes(t), `${prev.col},${prev.row} → ${t.col},${t.row} isn't one step`);
    assert.ok(sim.passable(site, t, opts), `${t.col},${t.row} isn't passable`);
    prev = t;
  }
  assert.equal(prev, to);
}

test("on open ground, the path is as long as the hex distance", () => {
  const { sim, site, at } = grid(["..........", "..........", "..........", "..........", ".........."]);
  const from = at(0, 0), to = at(9, 4);
  const path = sim.findPath(site, from, to);
  assertDrivable(sim, site, from, to, path);
  assert.equal(path.length, sim.hexDistance(from, to));
});

test("rocky ground, impassable ground, buildings and other rovers block the way; ice and high-resource ground don't", () => {
  for (const wall of ["r", "#", "B"]) {
    const { sim, site, at } = grid([`..${wall}..`, `..${wall}..`, `..${wall}..`, `..${wall}..`]);
    assert.equal(sim.findPath(site, at(0, 1), at(4, 1)), null, `a wall of ${wall}`);
  }
  for (const ground of ["i", "$"]) {
    const { sim, site, at } = grid([`..${ground}..`, `..${ground}..`, `..${ground}..`]);
    assert.equal(sim.findPath(site, at(0, 1), at(4, 1)).length, 4, `straight across ${ground}`);
  }
  const { sim, site, at } = grid(["..r..", ".....", "..r.."]);
  assert.equal(sim.findPath(site, at(0, 1), at(4, 1)).length, 4, "through the gap");
  sim.state.vehicles.push({ id: 0, site: sim.state.sites.indexOf(site), tile: sim.tileIndex(site, at(2, 1)), route: null });
  assert.equal(sim.findPath(site, at(0, 1), at(4, 1)), null, "a parked rover fills the gap");
});

test("a rover can start on rock, but not end on it", () => {
  const { sim, site, at } = grid(["r....", "....r"]);
  assert.equal(sim.findPath(site, at(0, 0), at(3, 0)).length, 3);
  assert.equal(sim.findPath(site, at(0, 0), at(4, 1)), null);
});

test("fogged ground blocks a rover planning over known ground", () => {
  const { sim, site, at } = grid(["..r..", ".....", "..r.."]);
  site.fog[sim.tileIndex(site, at(2, 1))] = 0;
  assert.equal(sim.findPath(site, at(0, 1), at(4, 1), { fog: "block" }), null);
});

test("the shortest path is found around obstacles, and ties always break the same way", () => {
  const { sim, site, at } = grid([
    "..........",
    ".rrrrrr...",
    ".....r....",
    "...r.r.r..",
    "...r...r..",
    "...rrrrr..",
  ]);
  const from = at(0, 5), to = at(6, 3);
  const path = sim.findPath(site, from, to);
  assertDrivable(sim, site, from, to, path);
  assert.equal(path.length, bfsSteps(sim, site, from, to));
  const again = sim.findPath(site, from, to);
  assert.deepEqual([...again], [...path]);
  // Two equally short ways round a single rock: always the same one.
  const two = grid(["...", ".r.", "..."]);
  const p = (g) => [...g.sim.findPath(g.site, g.at(1, 0), g.at(1, 2))];
  assert.deepEqual(p(two), p(grid(["...", ".r.", "..."])));
});

test("walled in, there's no path", () => {
  const { sim, site, at } = grid(["#####", "#...#", "#####", "....."]);
  assert.equal(sim.findPath(site, at(2, 1), at(2, 3)), null);
});

test("on random maps, every path found is drivable and as short as breadth-first search says", () => {
  const gen = loadSim();
  const rng = gen.createRng(77), rngNext = gen.rngNext;
  const chars = [".", ".", ".", ".", "r", "#", "i", "$", "B"];
  for (let n = 0; n < 150; n++) {
    const rows = Array.from({ length: 9 }, () => Array.from({ length: 12 }, () => chars[Math.floor(rngNext(rng) * chars.length)]).join(""));
    const { sim, site } = grid(rows);
    const tiles = site.tiles;
    const from = tiles[Math.floor(rngNext(rng) * tiles.length)], to = tiles[Math.floor(rngNext(rng) * tiles.length)];
    if (from === to) continue;
    const path = sim.findPath(site, from, to);
    const steps = sim.passable(site, to) ? bfsSteps(sim, site, from, to) : null;
    if (steps === null) { assert.equal(path, null, `map ${n}: found a path BFS didn't`); continue; }
    assert.ok(path, `map ${n}: no path, but BFS found one of ${steps}`);
    assertDrivable(sim, site, from, to, path);
    assert.equal(path.length, steps, `map ${n}`);
  }
});
