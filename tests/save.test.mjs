// A saved game carries on exactly as if it had never stopped: save part-way,
// restore into a fresh page, play on, and the run matches one played straight
// through, value for value.

import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { play } from "./bot.mjs";
import { ROOT, loadSim, snapshot } from "./load-sim.mjs";
import { STRATEGIES } from "./strategies.mjs";

const { MISSIONS } = loadSim();

// The state as JSON with sorted keys: a restored state's keys can come in
// another order, which means nothing. The mission is compared by id.
const sortedJson = (value) => JSON.stringify(value, (_, v) =>
  v && typeof v === "object" && !Array.isArray(v)
    ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, v[k]]))
    : v);
const view = (state) => sortedJson({ ...state, mission: state.mission.id });

// Play a mission's winning strategy to tick `at`, save, restore the save in a
// fresh context, and play on to `until`. Returns that run and one played
// straight through to `until`.
function splitAndStraight(mission, difficulty, at, until) {
  const args = { mission: mission.id, seed: mission.seed ?? 4242, difficulty };
  const moves = STRATEGIES[mission.id].win;
  const first = play({ ...args, moves, maxTicks: at });
  const json = first.sim.serialize(first.state);
  const resumed = play({ ...args, moves: moves.slice(first.movesDone), maxTicks: until, resume: json, resumeIssued: first.pendingIssued });
  const straight = play({ ...args, moves, maxTicks: until });
  return { resumed: resumed.state, straight: straight.state, json };
}

for (const m of MISSIONS) {
  test(`${m.name}: saving at tick 2000 and carrying on matches playing straight through`, () => {
    const { resumed, straight } = splitAndStraight(m, "normal", 2000, 6000);
    assert.equal(resumed.tick, straight.tick);
    assert.equal(view(resumed), view(straight));
    assert.equal(snapshot(resumed.log), snapshot(straight.log), "the command logs match");
  });
}

test("saves at random points mid-mission carry on exactly too", () => {
  const sim = loadSim();
  const rng = sim.createRng(20261115);
  const pick = (list) => list[Math.floor(sim.rngNext(rng) * list.length)];
  for (let i = 0; i < 10; i++) {
    const m = pick(MISSIONS);
    const difficulty = pick(sim.DIFFICULTY_ORDER);
    const at = 1 + Math.floor(sim.rngNext(rng) * 5000);
    const { resumed, straight } = splitAndStraight(m, difficulty, at, at + 1500);
    assert.equal(view(resumed), view(straight), `${m.id} at ${difficulty}, saved at tick ${at}`);
  }
});

test("restore(serialize(state)) gives the same state back, in a fresh context", () => {
  for (const m of [MISSIONS[0], MISSIONS[MISSIONS.length - 1]]) {
    const { state, sim } = play({ mission: m.id, seed: m.seed ?? 4242, moves: STRATEGIES[m.id].win, maxTicks: 3000 });
    state.outbox.push({ kind: "say", text: "not saved", tone: "" });
    const json = sim.serialize(state);
    const fresh = loadSim();
    const back = fresh.restore(json);
    assert.equal(back, fresh.state, "the restored state is the running state");
    assert.equal(view({ ...back, outbox: null }), view({ ...state, outbox: null }));
    assert.equal(back.outbox.length, 0, "unshown messages aren't saved");
    assert.equal(back.mission, fresh.missionById(m.id), "the mission is the game's own object");
  }
});

test("a new mission's state round-trips too, before its first step", () => {
  const sim = loadSim();
  sim.createState(sim.missionById("ice-line"), 2201, "normal");
  const before = view(sim.state);
  const fresh = loadSim();
  assert.equal(view(fresh.restore(sim.serialize(sim.state))), before);
});

test("the UI's part of a save comes back as it went in", () => {
  const sim = loadSim();
  sim.createState(sim.missionById("first-night"), 1101, "normal");
  const json = sim.serialize(sim.state, { tipsShown: ["iceNearby", "nightPower"] });
  const save = sim.readSave(json);
  assert.equal(snapshot(save.ui), snapshot({ tipsShown: ["iceNearby", "nightPower"] }));
  assert.equal(save.mission, "first-night");
  assert.equal(save.sol, 1);
  assert.equal(save.game, sim.GAME_VERSION);
});

test("a save that can't be continued is refused with a message for the player", () => {
  const sim = loadSim();
  sim.createState(sim.missionById("first-night"), 1101, "normal");
  const good = JSON.parse(sim.serialize(sim.state));
  const refuses = (json, message) => {
    const fresh = loadSim();
    assert.throws(() => fresh.restore(json), (e) => e.name === "SaveError" && e.message === message, message);
    assert.equal(fresh.state, null, "a refused save leaves no state behind");
  };
  refuses(JSON.stringify({ ...good, format: 0 }), sim.SAVE_OLD);
  refuses(JSON.stringify({ ...good, format: sim.SAVE_FORMAT - 1 }), sim.SAVE_OLD);
  refuses(JSON.stringify({ ...good, format: sim.SAVE_FORMAT + 1 }), sim.SAVE_OLD);
  refuses(JSON.stringify({ ...good, mission: "olympus-mons" }), sim.SAVE_NO_MISSION);
  refuses("{ this is not JSON", sim.SAVE_DAMAGED);
  refuses("null", sim.SAVE_DAMAGED);
  refuses(JSON.stringify({ ...good, difficulty: "impossible" }), sim.SAVE_DAMAGED);
  const site = good.state.sites[0];
  refuses(JSON.stringify({ ...good, state: { ...good.state, sites: [{ ...site, terrain: site.terrain.slice(1) }] } }), sim.SAVE_DAMAGED);
  refuses(JSON.stringify({ ...good, state: { ...good.state, sites: [{ ...site, terrain: "?" + site.terrain.slice(1) }] } }), sim.SAVE_DAMAGED);
  refuses(JSON.stringify({ ...good, state: { ...good.state, rng: "x" } }), sim.SAVE_DAMAGED);
  refuses(JSON.stringify({ ...good, state: { ...good.state, sites: [{ ...site, buildings: [[9999, { type: "habitat" }]] }] } }), sim.SAVE_DAMAGED);
});

test("a save is small: well under localStorage's few megabytes", () => {
  const m = MISSIONS[MISSIONS.length - 1];
  const { state, sim } = play({ mission: m.id, seed: 4242, moves: STRATEGIES[m.id].win, maxTicks: 12000 });
  const size = sim.serialize(state).length;
  assert.ok(size < 100_000, `a full The Outpost run saves as ${size} characters`);
});

test("GAME_VERSION matches package.json", () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, "package.json"), "utf8"));
  assert.equal(loadSim().GAME_VERSION, pkg.version);
});
