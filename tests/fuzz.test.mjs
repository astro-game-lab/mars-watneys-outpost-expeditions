// Random play: plausible random commands through act(), as a careless or
// curious player might issue them, in every mission, from its start and from
// partway through its winning strategy. Each run checks that nothing throws,
// that no store or number goes bad, that a save restores to the same state,
// and that the run plays back from its replay. It found a crash no
// hand-written test had tried (fuelling a pioneer ship with no outpost).
//
// Everything is seeded, so a failure reproduces: the message names the
// mission, the seed and the command.

import test from "node:test";
import assert from "node:assert/strict";
import { loadSim } from "./load-sim.mjs";
import { play } from "./bot.mjs";
import { STRATEGIES } from "./strategies.mjs";

const STEPS = 900;         // simulation steps per run
const TRIES = 8;           // random commands tried each step
const ROUND_TRIP = 400;    // steps between save round-trips

// A small generator of its own (LCG), so the fuzz never touches the game's.
function generator(seed) {
  let r = seed >>> 0 || 1;
  const next = () => { r = (Math.imul(r, 1103515245) + 12345) >>> 0; return r / 4294967296; };
  return { next, pick: (a) => a[Math.floor(next() * a.length)] };
}

// Tiles worth trying: around every outpost's buildings and every rover, and a
// few anywhere.
function candidateTiles(sim, g) {
  const { state } = sim;
  const out = [];
  state.sites.forEach((site, si) => {
    const near = (i) => { out.push([si, i]); for (const n of sim.neighbors(site, site.tiles[i])) out.push([si, n.row * site.cols + n.col]); };
    for (const o of sim.liveOutposts()) if (o.site === si) o.tiles.forEach(near);
    for (const v of state.vehicles) if (v.site === si && v.tile !== null) near(v.tile);
    for (let k = 0; k < 3; k++) out.push([si, Math.floor(g.next() * site.tiles.length)]);
  });
  return out;
}

const RESOURCES = ["water", "food", "oxygen", "materials", "methane", "lox", "samples", "power", "bogus"];
const ORDERS = [{ crate: 1 }, { crew: 1 }, { food: 2, water: 1 }, { rover: 1 }, { nuclear: 1 }, { relay: 1 }, { oxygen: -1 }, {}, { bogus: 1 }];

function randomCommand(sim, g, tiles) {
  const { state } = sim;
  const kind = g.pick(Object.keys(sim.COMMANDS));
  const [site, tile] = g.pick(tiles);
  const c = {
    kind, site, tile,
    vehicle: Math.floor(g.next() * (state.vehicles.length + 1)),
    ship: Math.floor(g.next() * (state.ships.length + 1)),
    member: Math.floor(g.next() * (state.crewMembers.length + 2)),
  };
  if (kind === "build") c.type = g.pick(Object.keys(sim.BUILDINGS));
  if (kind === "priority" || kind === "vehicle-priority") c.to = g.pick(["critical", "normal", "low", "off", "nonsense"]);
  if (kind === "transfer") c.to = Math.floor(g.next() * (state.vehicles.length + 1));
  if (["load", "unload", "ship-load", "ship-unload"].includes(kind)) {
    c.resource = g.pick(RESOURCES);
    c.amount = g.pick([1, 50, 50, 50, 500, 100000, 0, -50, 0.5]);
  }
  if (kind === "rename") { c.outpost = Math.floor(g.next() * state.outposts.length); c.name = g.pick(["X", "", "  ", "A name far too long for any outpost", "<b>hi</b>", "Camp"]); }
  if (kind === "analyse" || kind === "fuel") c.on = g.next() < 0.6;
  if (kind === "output") c.to = g.pick(["air", "lox", "nope"]);
  if (kind === "order") c.items = g.pick(ORDERS);
  if (kind === "fly") c.to = g.next() < 0.3 ? "orbit" : Math.floor(g.next() * state.sites.length);
  return c;
}

// Numbers that should never appear: non-finite anywhere, negative stores.
function problems(sim) {
  const { state } = sim;
  const bad = [];
  const seen = new Set();
  const scan = (obj, path) => {
    if (!obj || typeof obj !== "object" || seen.has(obj)) return;
    seen.add(obj);
    for (const [k, v] of Object.entries(obj)) {
      if (typeof v === "number" && !Number.isFinite(v)) bad.push(`${path}.${k} = ${v}`);
      else if (v && typeof v === "object") scan(v, `${path}.${k}`);
    }
  };
  const { rng, mission, events, specs, climate, log, checkpoints, outbox, ...rest } = state;
  scan(rest, "state");
  for (const o of sim.liveOutposts()) for (const [k, v] of Object.entries(o.resources)) if (k !== "power" && v < -1e-6) bad.push(`outpost ${o.id} ${k} = ${v}`);
  for (const v of state.vehicles) for (const [k, x] of Object.entries(v.cargo || {})) if (x < -1e-6) bad.push(`rover ${v.id} ${k} = ${x}`);
  for (const s of state.ships) for (const [k, x] of Object.entries(s.cargo || {})) if (typeof x === "number" && x < -1e-6) bad.push(`ship ${s.id} ${k} = ${x}`);
  if (state.crew !== state.crewMembers.length) bad.push(`crew ${state.crew}, members ${state.crewMembers.length}`);
  return bad;
}

// Random commands and steps; fails on the first throw, bad number or save
// that doesn't restore to the same state.
function fuzz(sim, seed, where) {
  const g = generator(seed);
  for (let n = 0; n < STEPS && !sim.state.over; n++) {
    const tiles = candidateTiles(sim, g);
    for (let k = 0; k < TRIES; k++) {
      const c = randomCommand(sim, g, tiles);
      let refused;
      try { refused = sim.act(c); } catch (e) { assert.fail(`${where}, tick ${sim.state.tick}: act(${JSON.stringify(c)}) threw: ${e.stack}`); }
      assert.ok(refused === null || typeof refused === "string", `${where}: act() returned ${refused}`);
      assert.notEqual(refused, "Refused", `${where}: ${JSON.stringify(c)} passed its blocker, then its rule refused it`);
    }
    try { sim.updateGame(); } catch (e) { assert.fail(`${where}, tick ${sim.state.tick}: updateGame() threw: ${e.stack}`); }
    sim.state.outbox.length = 0;
    if (n % 50 === 0) assert.deepEqual(problems(sim), [], `${where}, tick ${sim.state.tick}`);
    if (n % ROUND_TRIP === 0) {
      const before = sim.stateHash();
      sim.restore(sim.serialize(sim.state, {}));
      assert.equal(sim.stateHash(), before, `${where}, tick ${sim.state.tick}: a save didn't restore to the same state`);
    }
  }
}

// The run so far, played back from its replay, must match its checkpoints.
function replays(sim, where) {
  const replay = JSON.parse(JSON.stringify(sim.replayOf(sim.state)));
  sim.startPlayback(replay);
  let status;
  while ((status = sim.stepPlayback()) === "playing") sim.state.outbox.length = 0;
  assert.equal(status, "done", `${where}: the replay ${status} (${JSON.stringify(sim.playback && sim.playback.diverged)})`);
  sim.stopPlayback();
}

for (const [i, mission] of Object.keys(STRATEGIES).entries()) {
  test(`random play in ${mission}: no throw, no bad numbers, saves restore, the run replays`, () => {
    // From the start.
    const fresh = loadSim();
    fresh.createState(fresh.missionById(mission), 7000 + i, "normal");
    fuzz(fresh, 11 + i, `${mission} from its start`);
    replays(fresh, `${mission} from its start`);
    // From partway through its winning strategy: rovers, ships, camps.
    const { sim } = play({ mission, seed: 7100 + i, moves: STRATEGIES[mission].win, maxTicks: 1500 });
    if (sim.state.over) return;
    fuzz(sim, 29 + i, `${mission} from partway`);
    replays(sim, `${mission} from partway`);
  });
}
