// A scripted player. A strategy is a list of moves, done in order. The next
// move waits until it's allowed and affordable, the way a player saves up, so a
// strategy reads like a build order rather than a timetable.
//
//   { build: "solar" }                       any tile next to the outpost
//   { build: "water", prefer: ["ice"] }      the best tile of these terrains, if any is free
//   { build: "mine", toward: [9, 3] }        the free tile closest to a target tile
//   { build: "water", toward: "ice" }        ... closest to the discovered tile of
//                                            this terrain nearest the start
//   { build: "lab", at: [5, 3] }             exactly this tile
//   { reinforce: "habitat" }                 the first unreinforced building of a type
//   { priority: "lab", to: "off" }           every building of a type, as built so far
//   { clean: "solar" }                       clean every array that can be cleaned now
//   { wait: 1200 }                           do nothing until this tick
//
// A move may also carry `after: tick` to hold it back until that tick.
// Moves are a script; each one turns into commands through act(), exactly as
// the UI's clicks do, so a bot's run is in state.log.
// Tile choice is deterministic: the same strategy on the same seed makes the
// same moves, so a strategy is a reproducible playthrough.

import { home } from "./helpers.mjs";
import { loadSim } from "./load-sim.mjs";

// Odd-r offset to cube coordinates, for hex distance.
function cube(col, row) {
  const x = col - (row - (row & 1)) / 2;
  return [x, row, -x - row];
}
export function hexDistance(a, b) {
  const [ax, ay, az] = cube(a.col, a.row);
  const [bx, by, bz] = cube(b.col, b.row);
  return Math.max(Math.abs(ax - bx), Math.abs(ay - by), Math.abs(az - bz));
}

// Where the mission's outpost started: its start, or a home map's centre.
function startOf(sim, site) {
  const m = sim.state.mission;
  const [col, row] = m.sites ? (m.start && m.start.at) || sim.SITES[site.id].start
    : [Math.floor(site.cols / 2) - 1, Math.floor(site.rows / 2)];
  return { col, row };
}

// The discovered tile of a terrain nearest `from`, or null if none is.
function nearestOf(sim, site, terrain, from) {
  let best = null;
  for (const t of site.tiles) {
    if (t.terrain !== terrain || !sim.isDiscovered(site, t)) continue;
    if (!best || hexDistance(t, from) < hexDistance(best, from)) best = t;
  }
  return best;
}

function chooseTile(sim, site, move) {
  const { BUILDINGS } = sim;
  const type = move.build;
  if (move.at) {
    const t = sim.tileAt(site, move.at[0], move.at[1]);
    return t && !sim.buildBlocker(site, type, t) ? t : null;
  }
  // Only a tile next to the outpost can be built on, so look only there, in
  // tile order (ties keep the earlier tile).
  const near = new Set();
  for (const b of sim.buildings(home(sim).outpost)) for (const n of sim.neighbors(site, b)) near.add(sim.tileIndex(site, n));
  const free = [...near].sort((a, b) => a - b).map((i) => site.tiles[i]).filter((t) => !sim.buildBlocker(site, type, t));
  if (!free.length) return null;
  const bonus = BUILDINGS[type].bonus || {};
  const centre = startOf(sim, site);
  const target = typeof move.toward === "string" ? nearestOf(sim, site, move.toward, centre)
    : move.toward && { col: move.toward[0], row: move.toward[1] };
  const score = (t) => [
    move.prefer && move.prefer.includes(t.terrain) ? 0 : 1,
    -(bonus[t.terrain] || 1),
    target ? hexDistance(t, target) : 0,
    hexDistance(t, centre),
  ];
  const better = (a, b) => {
    const sa = score(a), sb = score(b);
    for (let i = 0; i < sa.length; i++) if (sa[i] !== sb[i]) return sa[i] < sb[i];
    return false; // ties keep the earlier tile
  };
  return free.reduce((best, t) => (better(t, best) ? t : best));
}

// Try the move now. Returns true once it's done.
function tryMove(sim, move) {
  const { state } = sim;
  const { site } = home(sim);
  const at = (t) => ({ site: state.sites.indexOf(site), tile: sim.tileIndex(site, t) });
  if (move.after !== undefined && state.tick < move.after) return false;
  if (move.wait !== undefined) return state.tick >= move.wait;
  if (move.build) {
    if (!sim.canAfford(home(sim).outpost, move.build)) return false;
    const t = chooseTile(sim, site, move);
    return !!t && sim.act({ kind: "build", ...at(t), type: move.build }) === null;
  }
  if (move.clean) {
    for (const t of site.tiles) if (t.building && t.building.type === move.clean) sim.act({ kind: "clean", ...at(t) });
    return true;
  }
  if (move.priority) {
    const list = site.tiles.filter((t) => t.building && t.building.type === move.priority);
    for (const t of list) {
      const refused = sim.act({ kind: "priority", ...at(t), to: move.to });
      if (refused) throw new Error(refused);
    }
    return true;
  }
  if (move.reinforce) {
    const t = site.tiles.find((t) => t.building && t.building.type === move.reinforce && !t.building.reinforced);
    return !!t && sim.act({ kind: "reinforce", ...at(t) }) === null;
  }
  throw new Error(`unknown move ${JSON.stringify(move)}`);
}

// Play a mission to its end, or until maxTicks. `override` replaces fields of
// the mission (say, `{ events: null }`). `beforeStep` and `afterStep` are called
// around every simulation step. Returns the simulation, so the caller can read
// its final state. `resume` is a save to carry on from instead of starting
// afresh; pass it the moves not yet done (`movesDone` from the run that saved).
export function play({
  mission, seed, difficulty = "normal", moves = [], maxTicks = 20000,
  override, beforeStep, afterStep, sim = loadSim(), resume,
}) {
  if (resume) sim.restore(resume);
  else {
    const base = sim.missionById(mission);
    const m = override ? { ...base, ...override } : base;
    sim.createState(m, seed ?? m.seed ?? 1, difficulty);
  }
  const { state } = sim;
  let next = 0;
  while (!state.over && state.tick < maxTicks) {
    while (next < moves.length && tryMove(sim, moves[next])) next++;
    beforeStep?.(sim);
    sim.updateGame();
    afterStep?.(sim);
    state.outbox.length = 0;
  }
  return { sim, state, movesDone: next };
}
