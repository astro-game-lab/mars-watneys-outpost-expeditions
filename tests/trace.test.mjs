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
import { ROOT, loadSim } from "./load-sim.mjs";
import { STRATEGIES } from "./strategies.mjs";

const FILE = path.join(ROOT, "tests/traces.json");
const EVERY = 600;          // ticks between hashes
const MAX_TICKS = 12000;
const DIFFICULTIES = ["normal", "martian"];

// The simulation's state, as canonical JSON. The mission object is static
// data, so it's named by id. The UI's own state lives in `ui`, not here.
//
// The traces were recorded on the starting code, with one map and one store
// at the top of `state`. The refactors move things without changing them, so
// the state is put back in that shape, key for key and in the same order,
// before it's hashed. Anything this view doesn't know fails the test rather
// than slipping past the hash.
const V1_KEYS = [
  "mission", "seed", "difficulty", "rng", "events", "specs", "climate", "tick", "startTick",
  "startTime", "time", "sol", "over", "endCause", "resources", "rates", "creditsEarned",
  "radiation", "crew", "crewMembers", "arrivals", "nextArrivalSol", "crewCapacity",
  "powerCapacity", "efficiency", "waterFactor", "supply", "effects", "nextEventIn",
  "nextScripted", "jobSeq", "stats", "outbox", "lastSaid", "tiles", "jobsWaiting",
];
// Where each moved field lives now.
const OUTPOST_FIELDS = ["rates", "crewCapacity", "powerCapacity", "efficiency", "waterFactor", "supply", "jobsWaiting"];
const NEW_KEYS = ["sites", "outposts", "credits", "log"];   // the command log doesn't change the simulation

function v1View(state) {
  const extra = Object.keys(state).filter((k) => !V1_KEYS.includes(k) && !NEW_KEYS.includes(k));
  if (extra.length) throw new Error(`the trace view doesn't know state.${extra.join(", state.")}`);
  assert.equal(state.sites.length, 1, "the traces cover one-site missions");
  const site = state.sites[0];
  const outpost = state.outposts && state.outposts[0];
  if (outpost) {
    assert.equal(state.outposts.length, 1, "the traces cover one-outpost missions");
    assert.deepEqual(outpost.tiles, site.tiles.flatMap((t, i) => (t.building ? [i] : [])), "outpost tile list");
  }
  // Crew jobs and beds stored a tile index; they store { site, index } now.
  // Every member is at the one outpost, so their location says nothing.
  const member = (m) => {
    assert.equal(m.location.kind, "outpost");
    assert.equal(m.location.outpost, 0);
    const v = {
      ...m,
      ...("job" in m && { job: m.job && { tile: m.job.tile.index, kind: m.job.kind } }),
      ...("bed" in m && { bed: m.bed && m.bed.index }),
    };
    delete v.location;
    return v;
  };
  const get = {
    mission: () => state.mission.id,
    tiles: () => site.tiles,
    crewMembers: () => state.crewMembers.map(member),
    ...(outpost && {
      resources: () => ({ ...outpost.resources, credits: state.credits }),
      ...Object.fromEntries(OUTPOST_FIELDS.map((k) => [k, () => outpost[k]])),
    }),
  };
  const view = {};
  for (const k of V1_KEYS) view[k] = get[k] ? get[k]() : state[k];
  return view;
}

// JSON with every object's keys sorted. Key order follows the order fields
// were first assigned, which says nothing about the simulation: refreshing
// the flows one extra time adds the same keys to a building in another order.
// Sorting makes the hash depend on values alone.
const sortedJson = (value) => JSON.stringify(value, (_, v) =>
  v && typeof v === "object" && !Array.isArray(v)
    ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, v[k]]))
    : v);

const canonical = (state) => sortedJson(v1View(state));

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
