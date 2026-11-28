// Replays (js/commands.js): a mission's seed and command log, played back,
// give the same mission step for step, and the checkpoints recorded as it was
// played catch a playback that comes out differently.

import test from "node:test";
import assert from "node:assert/strict";
import { play } from "./bot.mjs";
import { loadSim, snapshot } from "./load-sim.mjs";
import { STRATEGIES } from "./strategies.mjs";

const { MISSIONS } = loadSim();

// A bot's winning run, and its replay as the file would hold it.
function recorded(m, difficulty = "normal", maxTicks = 20000) {
  const run = play({ mission: m.id, seed: m.seed ?? 4242, difficulty, moves: STRATEGIES[m.id].win, maxTicks });
  return { ...run, file: JSON.stringify(run.sim.replayOf(run.state)) };
}

// Play a replay file to its end in a fresh page. Returns the page and the final status.
function playBack(file) {
  const sim = loadSim();
  sim.startPlayback(sim.readReplay(file));
  let status = sim.playbackStatus(), steps = 0;
  while (status === "playing" && steps++ < 30000) status = sim.stepPlayback();
  return { sim, status };
}

for (const m of MISSIONS) {
  test(`${m.name}: a recorded run plays back identically, checkpoint by checkpoint`, () => {
    const { state, sim: original, file } = recorded(m);
    const { sim, status } = playBack(file);
    assert.equal(status, "done", snapshot(sim.playback.diverged));
    assert.equal(sim.state.tick, state.tick);
    assert.equal(sim.playback.checked, JSON.parse(file).checkpoints.length, "every checkpoint was compared");
    assert.equal(snapshot(sim.state.checkpoints), snapshot(state.checkpoints));
    assert.equal(sim.stateHash(), original.stateHash(state));
    assert.equal(snapshot(sim.state.log), snapshot(state.log));
    assert.ok(state.checkpoints.length >= state.sol, `${state.checkpoints.length} checkpoints over ${state.sol} sols`);
  });
}

test("a run that hasn't ended plays back to where it stopped, mid-sol", () => {
  const { state, sim: original, file } = recorded(MISSIONS.find((m) => m.id === "the-outpost"), "normal", 3333);
  const replay = JSON.parse(file);
  assert.equal(replay.end.tick, 3333);
  assert.equal(replay.end.result, null);
  const { sim, status } = playBack(file);
  assert.equal(status, "done");
  assert.equal(sim.state.tick, 3333);
  assert.equal(sim.stateHash(), original.stateHash(state));
  assert.equal(sim.playback.checked, replay.checkpoints.length);
});

test("a log with one command a tick late reports a divergence at the next checkpoint", () => {
  const m = MISSIONS.find((x) => x.id === "flare-watch");
  const { file } = recorded(m, "martian");
  const replay = JSON.parse(file);
  // Delay a build in the middle of the run by one tick.
  const i = replay.log.findIndex((c, j) => c.kind === "build" && j > 2 &&
    (j + 1 >= replay.log.length || replay.log[j + 1].tick > c.tick + 1));
  assert.ok(i > 0, "no build to delay");
  const delayed = replay.log[i].tick;
  replay.log[i].tick += 1;
  const { sim, status } = playBack(JSON.stringify(replay));
  assert.equal(status, "diverged");
  const next = replay.checkpoints.find((p) => p.tick > delayed);
  assert.equal(sim.playback.diverged.tick, next.tick, "reported at the first checkpoint after the change");
  assert.equal(sim.playback.diverged.reason, sim.REPLAY_DIVERGED);
  assert.ok(sim.playback.checked > 0, "the checkpoints before it matched");
});

test("a command that's refused in playback is a divergence too", () => {
  const { file } = recorded(MISSIONS.find((m) => m.id === "first-night"));
  const replay = JSON.parse(file);
  replay.log[0].type = "nuclear";   // not available in First Night
  const { sim, status } = playBack(JSON.stringify(replay));
  assert.equal(status, "diverged");
  assert.equal(sim.playback.diverged.tick, replay.log[0].tick);
});

test("while a replay plays, the player's commands are refused", () => {
  const { file } = recorded(MISSIONS[0]);
  const sim = loadSim();
  sim.startPlayback(sim.readReplay(file));
  const site = sim.state.sites[0];
  const t = site.tiles.findIndex((x) => sim.canPlaceOn(site, x));
  const before = snapshot(sim.state);
  assert.equal(sim.act({ kind: "build", site: 0, tile: t, type: "solar" }), "Watching a replay");
  assert.equal(snapshot(sim.state), before);
  sim.stopPlayback();
  assert.equal(sim.act({ kind: "build", site: 0, tile: t, type: "solar" }), null, "and accepted again once it stops");
});

test("seeking forward and back lands on the same state as playing straight there", () => {
  const { file } = recorded(MISSIONS.find((m) => m.id === "ice-line"));
  const target = 2345;
  const straight = loadSim();
  straight.startPlayback(straight.readReplay(file));
  while (straight.state.tick < target) straight.stepPlayback();

  const sim = loadSim();
  sim.startPlayback(sim.readReplay(file));
  assert.equal(sim.seekPlayback(4000), true);
  assert.equal(sim.state.tick, 4000);
  // Back, in small budgets, as the UI spreads a long jump over frames.
  let calls = 0;
  while (!sim.seekPlayback(target, 500)) calls++;
  assert.ok(calls >= 3, `took ${calls + 1} calls`);
  assert.equal(sim.state.tick, target);
  assert.equal(sim.stateHash(), straight.stateHash());
  assert.equal(sim.state.outbox.length, 0, "messages from skipped steps are dropped");
});

test("a file that isn't a playable replay is refused with a message for the player", () => {
  const { file } = recorded(MISSIONS[0]);
  const good = JSON.parse(file);
  const sim = loadSim();
  const refuses = (json, message) =>
    assert.throws(() => sim.readReplay(json), (e) => e.name === "ReplayError" && e.message === message, json.slice?.(0, 60));
  refuses("{ not json", sim.REPLAY_BAD);
  refuses("[]", sim.REPLAY_BAD);
  refuses(JSON.stringify({ name: "some-package", version: "1.0.0" }), sim.REPLAY_BAD);   // JSON, but not a replay
  refuses(JSON.stringify({ ...good, format: 2 }), sim.REPLAY_OLD);
  refuses(JSON.stringify({ ...good, mission: "olympus-mons" }), sim.REPLAY_BAD);
  refuses(JSON.stringify({ ...good, difficulty: "toString" }), sim.REPLAY_BAD);
  refuses(JSON.stringify({ ...good, seed: -1 }), sim.REPLAY_BAD);
  refuses(JSON.stringify({ ...good, log: "nope" }), sim.REPLAY_BAD);
  refuses(JSON.stringify({ ...good, log: [...good.log].reverse() }), sim.REPLAY_BAD);
  refuses(JSON.stringify({ ...good, checkpoints: [] }), sim.REPLAY_BAD);
  refuses(JSON.stringify({ ...good, checkpoints: good.checkpoints.map((p) => ({ ...p, hash: "zz" })) }), sim.REPLAY_BAD);
  refuses(JSON.stringify({ ...good, end: { tick: good.end.tick + 1, result: "win" } }), sim.REPLAY_BAD);
  assert.equal(sim.readReplay(file).mission, good.mission, "the good one reads");
});

test("a replay file is small", () => {
  const { file, state } = recorded(MISSIONS.find((m) => m.id === "the-outpost"));
  assert.ok(file.length < 20000, `${file.length} characters for ${state.sol} sols`);
});
