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
//   { until: (sim) => … }                    do nothing until this holds
//
// Rovers (chapter 2), rover 0 unless the move says `rover: id`:
//   { build: "solar", near: "rover" }        beside the rover: founds an outpost if
//                                            it touches none, paid from the cargo
//   { build: "water", outpost: 1 }           next to that outpost, from its stores
//   { drive: [col, row] }                    drive there, and wait to arrive (or stop)
//   { drive: "home" } / { drive: { outpost: 1 } }  to a free tile beside that outpost
//   { drive: { beside: "ice" } }             to the nearest discovered tile beside that terrain
//   { board: 1 }                             that many crew from the dock, newest first
//   { leave: 1 } / { leave: "all" }          crew out, into the dock
//   { load: { water: 50 } } / { unload: { water: 50 } } / { unload: "all" }
//                                            (an unload takes what's aboard, up to that)
//   { fill: { food: 40 } }                   load what it takes to have that much aboard
//                                            (or a function of the sim giving that)
//                                            (instant: no crew needed)
//   { survey: true }                         run the radar, and wait till it's done
//   { automate: true }                       buy the Robotic upgrade (waits until it can)
//
// Ships (chapter 3), ship 0 unless the move says `ship: id`:
//   { order: { crate: 1 } }                  order from Earth (waits until it can)
//   { shipUnload: { materials: 200 } }       unload up to that, once the ship has landed
//   { shipLoad: { materials: 100 } }         load that into the ship
//   { shipSamples: "load" | "unload" }       move every sample between ship and dock
//   { fuel: true }                           switch the pump on (waits until it can)
//   { shipBoard: 1 } / { shipBoard: "retired" }  crew from the dock: newest first, or the retired
//   { shipLeave: "all" }                     crew out, into the dock
//   { loadRover: true } / { unloadRover: true }  rover 0 (or `rover`) into or out of the hold
//   { fly: "orbit" } / { fly: "ares-vallis" }  wait until it can, fly, and wait to land again
//   { build: "control", near: "ship" }       beside a ship on bare ground (a pioneer landing)
//   { build: "pad", under: "ship" }          under it
// Samples:
//   { drive: { beside: "outcrop" } }         to the tile nearest the rover beside an unsampled outcrop
//   { drive: "pad" }                         to a free tile beside ship 0's pad, to load the rover
//   { sample: true }                         take samples from the outcrop beside the rover, and wait
//   { analyse: true }                        switch every Science Lab's analysis on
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
  // Only a tile next to the outpost (or the rover) can be built on, so look
  // only there, in tile order (ties keep the earlier tile).
  const near = new Set();
  if (move.near === "rover") {
    for (const n of sim.neighbors(site, sim.vehicleTile(rover(sim, move)))) near.add(sim.tileIndex(site, n));
  } else {
    for (const b of sim.buildings(outpostFor(sim, move))) for (const n of sim.neighbors(site, b)) near.add(sim.tileIndex(site, n));
  }
  const free = [...near].sort((a, b) => a - b).map((i) => site.tiles[i]).filter((t) => !sim.buildBlocker(site, type, t));
  if (!free.length) return null;
  const bonus = BUILDINGS[type].bonus || {};
  const centre = move.near === "rover" ? sim.vehicleTile(rover(sim, move))
    : move.outpost !== undefined ? sim.buildings(outpostFor(sim, move))[0] : startOf(sim, site);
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

// The rover a move is about, and the outpost it builds at.
const rover = (sim, move) => sim.state.vehicles[move.rover ?? 0];
// An outpost by id, followed through any merge.
function outpostById(sim, id) {
  let o = sim.state.outposts[id];
  while (o && o.mergedInto !== null) o = sim.state.outposts[o.mergedInto];
  return o;
}
const outpostFor = (sim, move) => (move.outpost !== undefined ? outpostById(sim, move.outpost) : home(sim).outpost);

// A free tile beside an outpost a rover can drive to, nearest the rover.
function dockSpot(sim, v, outpost) {
  const site = sim.state.sites[outpost.site], here = sim.vehicleTile(v);
  let best = null;
  for (const b of sim.buildings(outpost)) {
    for (const n of sim.neighbors(site, b)) {
      if (n === here) return n;   // already there
      if (!sim.isDiscovered(site, n) || !sim.passable(site, n, sim.routeOpts(v))) continue;
      if (!best || hexDistance(n, here) < hexDistance(best, here)) best = n;
    }
  }
  return best;
}

// The tile beside an unsampled outcrop a crewed rover can drive to, nearest
// it: fogged ground included, as a crewed rover plans through fog. (The
// strategy knows where the outcrops are; a player would find them.)
function besideOutcrop(sim, v) {
  const site = sim.state.sites[v.site], here = sim.vehicleTile(v);
  let best = null;
  for (const t of site.tiles) {
    if (t.building || (t !== here && !sim.passable(site, t, sim.routeOpts(v)))) continue;
    if (!sim.neighbors(site, t).some((n) => site.outcrops[sim.tileIndex(site, n)] === 1)) continue;
    if (!best || hexDistance(t, here) < hexDistance(best, here)) best = t;
  }
  return best;
}

// A free tile beside ship 0's pad a rover can drive to, nearest it.
function besidePad(sim, v) {
  const ship = sim.state.ships[0], site = sim.state.sites[v.site], here = sim.vehicleTile(v);
  if (!ship || ship.site !== v.site) return null;
  let best = null;
  for (const t of sim.neighbors(site, site.tiles[ship.pad])) {
    if (t === here) return t;
    if (t.building || !sim.isDiscovered(site, t) || !sim.passable(site, t, sim.routeOpts(v))) continue;
    if (!best || hexDistance(t, here) < hexDistance(best, here)) best = t;
  }
  return best;
}

// The discovered tile beside a terrain a rover can drive to, nearest it.
function besideTerrain(sim, v, terrain) {
  const site = sim.state.sites[v.site], here = sim.vehicleTile(v);
  let best = null;
  for (const t of site.tiles) {
    if (!sim.isDiscovered(site, t) || t.building || (t !== here && !sim.passable(site, t, sim.routeOpts(v)))) continue;
    if (!sim.neighbors(site, t).some((n) => n.terrain === terrain && sim.isDiscovered(site, n) && !n.building)) continue;
    if (!best || hexDistance(t, here) < hexDistance(best, here)) best = t;
  }
  return best;
}

// Rover moves that take a while: the commands are issued once, then the move
// waits. What's been issued is kept per simulation, by move object, so a
// strategy that repeats moves must make new objects for each repeat.
const issued = new WeakMap();
function once(sim, move, issue) {
  if (!issued.has(sim)) issued.set(sim, new Set());
  const done = issued.get(sim);
  if (done.has(move)) return true;
  if (!issue()) return false;
  done.add(move);
  return true;
}

const ROVER_MOVES = ["drive", "board", "leave", "load", "unload", "fill", "survey", "automate", "sample"];
function roverMove(sim, move) {
  if (!ROVER_MOVES.some((k) => move[k] !== undefined)) return null;   // not a rover move
  const v = rover(sim, move);
  if (!v) return false;   // no rover yet: wait for one
  const site = sim.state.sites[v.site];
  if (move.drive && move.drive.beside === "outcrop") {
    // Re-aim as the ground shows itself: done once the rover is parked beside
    // an unsampled outcrop.
    const besideOne = () => sim.neighbors(site, sim.vehicleTile(v)).some((n) => site.outcrops[sim.tileIndex(site, n)] === 1);
    if (v.route) return false;
    if (besideOne()) return true;
    const t = besideOutcrop(sim, v);
    if (t && t !== sim.vehicleTile(v)) sim.act({ kind: "drive", vehicle: v.id, site: v.site, tile: sim.tileIndex(site, t) });
    return false;
  }
  if (move.drive) {
    const sent = once(sim, move, () => {
      const t = Array.isArray(move.drive) ? sim.tileAt(site, move.drive[0], move.drive[1])
        : move.drive === "pad" ? besidePad(sim, v)
        : move.drive.beside === "outcrop" ? besideOutcrop(sim, v)
        : move.drive.beside ? besideTerrain(sim, v, move.drive.beside)
        : dockSpot(sim, v, move.drive === "home" ? home(sim).outpost : outpostById(sim, move.drive.outpost));
      if (!t) return false;
      if (t === sim.vehicleTile(v)) return true;
      return sim.act({ kind: "drive", vehicle: v.id, site: v.site, tile: sim.tileIndex(site, t) }) === null;
    });
    return sent && !v.route;
  }
  if (move.board !== undefined || move.leave !== undefined) {
    const dock = sim.dockOf(v);
    if (!dock) return false;
    const leaving = move.leave !== undefined;
    const pool = leaving ? [...sim.crewIn(v)] : [...sim.crewAt(dock)].reverse();
    const n = (leaving ? move.leave : move.board) === "all" ? pool.length : Math.min(pool.length, leaving ? move.leave : move.board);
    for (const m of pool.slice(0, n)) {
      if (sim.act({ kind: leaving ? "leave" : "board", vehicle: v.id, member: m.arrival })) return false;
    }
    return true;
  }
  if (move.load || move.unload || move.fill) {
    const kind = move.unload ? "unload" : "load";
    // Unloading takes up to the amount asked: crew aboard may have drunk or
    // eaten some on the way.
    const what = move.unload === "all"
      ? Object.fromEntries(Object.entries(v.cargo).filter(([, n]) => n > 1e-9))
      : kind === "unload" ? Object.fromEntries(Object.entries(move.unload).map(([r, n]) => [r, Math.min(n, v.cargo[r] || 0)]).filter(([, n]) => n > 1e-9))
      : move.fill ? Object.fromEntries(Object.entries(typeof move.fill === "function" ? move.fill(sim) : move.fill).map(([r, n]) => [r, n - (v.cargo[r] || 0)]).filter(([, n]) => n > 1e-9))
      : move[kind];
    const sent = once(sim, move, () => {
      for (const [r, n] of Object.entries(what)) if (sim.act({ kind, vehicle: v.id, resource: r, amount: n })) return false;
      return true;
    });
    return sent;
  }
  if (move.automate) return v.autonomous || sim.act({ kind: "automate", vehicle: v.id }) === null;
  if (move.survey) {
    const sent = once(sim, move, () => sim.act({ kind: "survey", vehicle: v.id }) === null);
    return sent && !v.survey;
  }
  if (move.sample) {
    const sent = once(sim, move, () => {
      const t = sim.neighbors(site, sim.vehicleTile(v)).find((n) => site.outcrops[sim.tileIndex(site, n)] === 1);
      return !!t && sim.act({ kind: "sample", vehicle: v.id, site: v.site, tile: sim.tileIndex(site, t) }) === null;
    });
    return sent && !v.sampling;
  }
  return null;   // not a rover move
}

// ---------- Ships ----------

const SHIP_MOVES = ["order", "shipUnload", "shipLoad", "shipSamples", "fuel", "shipBoard", "shipLeave", "loadRover", "unloadRover", "fly", "analyse"];
function shipMove(sim, move) {
  if (!SHIP_MOVES.some((k) => move[k] !== undefined)) return null;
  const { state } = sim;
  if (move.order) return sim.act({ kind: "order", items: move.order }) === null;
  if (move.analyse) {
    for (const o of sim.liveOutposts()) for (const t of sim.buildings(o)) {
      if (t.building.type === "lab" && !t.building.analyse) sim.act({ kind: "analyse", site: o.site, tile: sim.tileIndex(sim.siteOf(o), t), on: true });
    }
    return true;
  }
  const ship = state.ships[move.ship ?? 0];
  if (!ship || ship.status !== "landed") return false;   // wait for it to land
  if (move.shipUnload || move.shipLoad) {
    const kind = move.shipUnload ? "ship-unload" : "ship-load";
    const want = move.shipUnload || move.shipLoad;
    return once(sim, move, () => {
      for (const [r, n] of Object.entries(want)) {
        const amount = kind === "ship-unload" ? Math.min(n, ship.cargo[r] || 0) : n;
        if (amount <= 1e-9) continue;
        if (sim.act({ kind, ship: ship.id, resource: r, amount })) return false;
      }
      return true;
    });
  }
  if (move.shipSamples) return sim.act({ kind: move.shipSamples === "load" ? "ship-load" : "ship-unload", ship: ship.id, resource: "samples", amount: 1 }) === null;
  if (move.fuel) return ship.fuelling || sim.act({ kind: "fuel", ship: ship.id, on: true }) === null;
  if (move.shipBoard !== undefined || move.shipLeave !== undefined) {
    const dock = sim.shipDock(ship);
    if (!dock) return false;
    const leaving = move.shipLeave !== undefined;
    let pool = leaving ? [...sim.crewAboardShip(ship)] : [...sim.crewAt(dock)].reverse();
    if (move.shipBoard === "retired") pool = pool.filter((m) => m.retired);
    const want = leaving ? move.shipLeave : move.shipBoard;
    const n = want === "all" || want === "retired" ? pool.length : Math.min(pool.length, want);
    if (!n) return false;
    for (const m of pool.slice(0, n)) {
      if (sim.act({ kind: leaving ? "leave-ship" : "board-ship", ship: ship.id, member: m.arrival })) return false;
    }
    return true;
  }
  if (move.loadRover || move.unloadRover) {
    const v = rover(sim, move);
    if (!v) return false;
    return sim.act({ kind: move.loadRover ? "load-rover" : "unload-rover", ship: ship.id, vehicle: v.id }) === null;
  }
  if (move.fly) {
    const to = move.fly === "orbit" ? "orbit" : state.sites.findIndex((s) => s.id === move.fly);
    const sent = once(sim, move, () => {
      if (ship.fuelling) sim.act({ kind: "fuel", ship: ship.id, on: false });
      return sim.act({ kind: "fly", ship: ship.id, to }) === null;
    });
    return sent && ship.status === "landed";
  }
  return null;
}

// Try the move now. Returns true once it's done.
function tryMove(sim, move) {
  const { state } = sim;
  const { site } = home(sim);
  const at = (t) => ({ site: state.sites.indexOf(site), tile: sim.tileIndex(site, t) });
  if (move.after !== undefined && state.tick < move.after) return false;
  if (move.wait !== undefined) return state.tick >= move.wait;
  if (move.until) return !!move.until(sim);
  const r = roverMove(sim, move);
  if (r !== null) return r;
  const sr = shipMove(sim, move);
  if (sr !== null) return sr;
  if (move.build && (move.near === "ship" || move.under === "ship")) {
    // Beside or under a ship on bare ground, at whatever site it's at.
    const ship = state.ships[move.ship ?? 0];
    if (!ship || ship.status !== "landed") return false;
    const s = state.sites[ship.site], pad = s.tiles[ship.pad];
    const t = move.under ? pad : sim.neighbors(s, pad).filter((n) => !sim.buildBlocker(s, move.build, n)).sort((a, b) => sim.tileIndex(s, a) - sim.tileIndex(s, b))[0];
    return !!t && sim.act({ kind: "build", site: ship.site, tile: sim.tileIndex(s, t), type: move.build }) === null;
  }
  if (move.build) {
    if (move.near !== "rover" && !sim.canAfford(outpostFor(sim, move), move.build) && !(outpostFor(sim, move).kits[move.build] > 0)) return false;
    // An outpost named by the move may be at another site (a pioneer's).
    const bs = move.outpost !== undefined ? state.sites[outpostFor(sim, move).site] : site;
    const t = chooseTile(sim, bs, move);
    return !!t && sim.act({ kind: "build", site: state.sites.indexOf(bs), tile: sim.tileIndex(bs, t), type: move.build }) === null;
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
  override, beforeStep, afterStep, sim = loadSim(), resume, resumeIssued = false,
}) {
  if (resume) sim.restore(resume);
  else {
    const base = sim.missionById(mission);
    const m = override ? { ...base, ...override } : base;
    sim.createState(m, seed ?? m.seed ?? 1, difficulty);
  }
  // A resumed run's first move may already have been issued (a rover move
  // waiting to finish): `resumeIssued`, from the run that saved.
  if (resume && resumeIssued && moves.length) issued.set(sim, new Set([moves[0]]));
  const { state } = sim;
  let next = 0;
  while (!state.over && state.tick < maxTicks) {
    while (next < moves.length && tryMove(sim, moves[next])) next++;
    beforeStep?.(sim);
    sim.updateGame();
    afterStep?.(sim);
    state.outbox.length = 0;
  }
  // Whether the move the run stopped on had been issued, for a resume.
  const pendingIssued = next < moves.length && !!(issued.get(sim) && issued.get(sim).has(moves[next]));
  return { sim, state, movesDone: next, pendingIssued };
}
