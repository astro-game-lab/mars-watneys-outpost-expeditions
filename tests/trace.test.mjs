// The trace test: every mission's winning strategy, at Normal and at Martian,
// must pass through exactly the states it did when the traces were recorded.
// It guards the refactors that change no behaviour: if one of them moves a
// single number, a hash differs.
//
//   node --test tests/trace.test.mjs      compare against tests/traces.json
//   node tests/trace.test.mjs --record    rewrite tests/traces.json
//
// Re-recording is always deliberate: a commit that rewrites traces.json says
// why in its message.

import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { play } from "./bot.mjs";
import { ROOT, loadSim, snapshot } from "./load-sim.mjs";
import { STRATEGIES } from "./strategies.mjs";

const FILE = path.join(ROOT, "tests/traces.json");
const EVERY = 600;          // ticks between hashes
const MAX_TICKS = 12000;
const DIFFICULTIES = ["normal", "martian"];

// The simulation's state, as canonical JSON. The mission object is static
// data, so it's named by id. The UI's own fields are left out, should any
// still be there: what the player is looking at never changes the simulation.
const UI_FIELDS = ["selected", "hovered", "speed", "paused"];
function canonical(state) {
  const view = { ...state, mission: state.mission.id };
  for (const k of UI_FIELDS) delete view[k];
  return snapshot(view);
}

// FNV-1a, 32-bit, over the string's UTF-16 code units.
function fnv1a(text) {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16).padStart(8, "0");
}

// One trace: [tick, hash] every EVERY ticks, plus the final state.
function trace(mission, difficulty) {
  const m = mission;
  const hashes = [];
  const { state } = play({
    mission: m.id,
    seed: m.seed ?? 4242,
    difficulty,
    moves: STRATEGIES[m.id].win,
    maxTicks: MAX_TICKS,
    afterStep: (sim) => {
      if (sim.state.tick % EVERY === 0) hashes.push([sim.state.tick, fnv1a(canonical(sim.state))]);
    },
  });
  // afterStep runs before the bot clears the outbox, so the final hash is taken
  // at the same point in the step as the others.
  if (state.tick % EVERY !== 0) hashes.push([state.tick, fnv1a(canonical(state))]);
  return hashes;
}

const { MISSIONS } = loadSim();

if (process.argv.includes("--record")) {
  // One line per mission and difficulty, so a re-record diffs readably.
  const missions = MISSIONS.map((m) => `  ${JSON.stringify(m.id)}: {\n` +
    DIFFICULTIES.map((d) => `    ${JSON.stringify(d)}: ${JSON.stringify(trace(m, d))}`).join(",\n") + "\n  }");
  fs.writeFileSync(FILE, `{\n${missions.join(",\n")}\n}\n`);
  console.log(`recorded ${FILE}`);
} else {
  const recorded = JSON.parse(fs.readFileSync(FILE, "utf8"));
  for (const m of MISSIONS) {
    for (const d of DIFFICULTIES) {
      test(`${m.name} at ${d}: the winning strategy follows its recorded trace`, () => {
        const want = recorded[m.id]?.[d];
        assert.ok(want, `no trace recorded for ${m.id} at ${d}: run node tests/trace.test.mjs --record`);
        const got = trace(m, d);
        for (let i = 0; i < Math.max(got.length, want.length); i++) {
          const [gt, gh] = got[i] ?? [];
          const [wt, wh] = want[i] ?? [];
          if (gt !== wt || gh !== wh) {
            assert.fail(`${m.id} at ${d} first differs at tick ${wt ?? gt}: ` +
              `recorded ${wh ? `${wh} at tick ${wt}` : "no hash"}, got ${gh ? `${gh} at tick ${gt}` : "no hash"}`);
          }
        }
      });
    }
  }
}
