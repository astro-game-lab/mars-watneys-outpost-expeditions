// Searches for better and worse winning plays of a mission, to place the
// medal thresholds (scoring calibration, 0.2.0 draft). Starting from the
// mission's winning strategy (tests/strategies.mjs), it mutates the build
// order (add a building, drop or swap a building move, reinforce a habitat,
// hold everything back a while) and hill-climbs on the rating, keeping every
// variant that still wins. The best is a stand-in for strong play, the start
// for competent play, and the weaker winning variants for sloppy play.
// Not part of `npm test`:
//
//   node tests/score-search.mjs <mission> [iterations] [seed] [difficulty] > result.json

import { play } from "./bot.mjs";
import { STRATEGIES } from "./strategies.mjs";
import { loadSim } from "./load-sim.mjs";

const [missionId, iterArg = "80", seedArg = "1", DIFFICULTY = "normal"] = process.argv.slice(2);
const ITERATIONS = Number(iterArg);
const probe = loadSim();
const mission = probe.missionById(missionId);
const seed = mission.seed ?? 1;
const { SOL_SECONDS, SIM_STEP, BUILDINGS } = probe;

// The search's own generator (mulberry32), so a search is reproducible.
let a = Number(seedArg) >>> 0;
const rnd = () => {
  a = (a + 0x6d2b79f5) >>> 0;
  let t = a;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const pick = (xs) => xs[Math.floor(rnd() * xs.length)];

function horizon(m) {
  const sols = [...m.objectives.filter((o) => o.type === "sol").map((o) => o.value),
    ...m.failures.filter((f) => f.type === "deadline").map((f) => f.sol), 4];
  return Math.round((Math.max(...sols) + 2) * SOL_SECONDS / SIM_STEP);
}
const HORIZON = horizon(mission);

// Buildings a mission lets you put up at the outpost: no vehicles, no pads.
const TYPES = Object.keys(BUILDINGS).filter((t) => probe.missionAllows(mission, t) && !BUILDINGS[t].vehicle && !BUILDINGS[t].flight);

function evaluate(moves, difficulty = DIFFICULTY) {
  const sim = loadSim();
  let tracker = null;
  play({
    mission: missionId, seed, difficulty, moves, maxTicks: HORIZON, sim,
    beforeStep: (s) => { if (!tracker) tracker = s.createScoreTracker(); },
    afterStep: (s) => s.trackScore(tracker),
  });
  const r = sim.scoreRun(tracker);
  return { ending: r.ending, rating: r.rating, lines: Object.fromEntries(r.lines.map((l) => [l.id, l.points / r.value])) };
}

// A plain building move (no rover, ship or pioneer target), safe to drop or swap.
const plainBuild = (m) => (m.build && !m.near && !m.under && m.outpost === undefined) || m.reinforce;

function mutate(moves) {
  const out = [...moves];
  const kind = pick(["add", "add", "add", "drop", "swap", "reinforce", "delay"]);
  const at = Math.floor(rnd() * (out.length + 1));
  if (kind === "add") out.splice(at, 0, { build: pick(TYPES) });
  else if (kind === "reinforce") out.splice(at, 0, { reinforce: "habitat" });
  else if (kind === "delay") out.splice(at, 0, { wait: Math.floor(rnd() * HORIZON * 0.3) });
  else {
    const idx = out.map((m, i) => (plainBuild(m) ? i : -1)).filter((i) => i >= 0);
    if (!idx.length) return out;
    const i = pick(idx);
    if (kind === "drop") out.splice(i, 1);
    else if (i + 1 < out.length && plainBuild(out[i + 1])) [out[i], out[i + 1]] = [out[i + 1], out[i]];
  }
  return out;
}

const describe = (moves) => moves.map((m) => (m.build ? `+${m.build}` : m.reinforce ? `reinforce` : m.wait !== undefined ? `wait ${m.wait}` : Object.keys(m)[0])).join(" ");

const start = STRATEGIES[missionId].win;
const base = evaluate(start);
let current = { moves: start, ...base };
let best = current;
const wins = [{ rating: base.rating, how: "bot" }];
let tried = 0, won = 0;
for (let i = 0; i < ITERATIONS; i++) {
  const moves = mutate(current.moves);
  const r = evaluate(moves);
  tried++;
  if (r.ending !== "win") continue;
  won++;
  wins.push({ rating: r.rating, how: "variant" });
  if (r.rating > current.rating || (r.rating === current.rating && rnd() < 0.3)) current = { moves, ...r };
  if (r.rating > best.rating) best = { moves, ...r };
}

// The best plan and the bot's, replayed on the harder tiers (medal thresholds
// are the same on every difficulty).
const tiers = {};
for (const d of ["hard", "martian"]) {
  const b = evaluate(best.moves, d), s = evaluate(start, d);
  tiers[d] = { best: b.ending === "win" ? b.rating : null, bot: s.ending === "win" ? s.rating : null };
}

process.stdout.write(JSON.stringify({
  tiers,
  mission: missionId, difficulty: DIFFICULTY, seed, iterations: ITERATIONS, tried, won,
  bot: base.rating, best: best.rating, bestLines: best.lines, botLines: base.lines,
  bestPlan: describe(best.moves), botPlan: describe(start),
  ratings: wins.map((w) => w.rating).sort((x, y) => x - y),
}) + "\n");
