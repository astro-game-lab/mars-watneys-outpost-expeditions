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
import { randomPlay } from "./random-commands.mjs";

const STEPS = 900;         // simulation steps per run
const TRIES = 8;           // random commands tried each step
const ROUND_TRIP = 400;    // steps between save round-trips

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
  const problem = randomPlay(sim, seed, STEPS, TRIES, (n) => {
    if (n % 50 === 0) {
      const bad = problems(sim);
      if (bad.length) return `tick ${sim.state.tick}: ${bad.join("; ")}`;
    }
    if (n % ROUND_TRIP === 0) {
      const before = sim.stateHash();
      sim.restore(sim.serialize(sim.state, {}));
      if (sim.stateHash() !== before) return `tick ${sim.state.tick}: a save didn't restore to the same state`;
    }
    return null;
  });
  assert.equal(problem, null, `${where}: ${problem}`);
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
