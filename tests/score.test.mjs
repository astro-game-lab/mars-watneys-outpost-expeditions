// Scoring (js/score.js, 0.2.0 calibration draft): the tracker only reads the
// simulation, the same run always scores the same, and the score obeys its
// floors, rounding and medal rules.

import test from "node:test";
import assert from "node:assert/strict";
import { play } from "./bot.mjs";
import { STRATEGIES } from "./strategies.mjs";
import { loadSim } from "./load-sim.mjs";

function scored(mission, difficulty = "normal", moves = STRATEGIES[mission].win, track = true) {
  const sim = loadSim();
  let tracker = null;
  play({
    mission, difficulty, moves, maxTicks: 20000, sim,
    beforeStep: (s) => { if (track && !tracker) tracker = s.createScoreTracker(); },
    afterStep: (s) => { if (track) s.trackScore(tracker); },
  });
  return { sim, result: track ? JSON.parse(JSON.stringify(sim.scoreRun(tracker))) : null };
}

test("tracking a score doesn't change the run", () => {
  const a = scored("first-night", "normal", STRATEGIES["first-night"].win, true).sim;
  const b = scored("first-night", "normal", STRATEGIES["first-night"].win, false).sim;
  assert.equal(a.stateHash(), b.stateHash());
  assert.deepEqual(JSON.parse(JSON.stringify(a.state.checkpoints)), JSON.parse(JSON.stringify(b.state.checkpoints)));
});

test("the same run scores the same", () => {
  assert.deepEqual(scored("field-trip").result, scored("field-trip").result);
});

test("a win scores a whole number, at least half its value, with a medal", () => {
  for (const d of ["normal", "hard", "martian"]) {
    const r = scored("first-night", d).result;
    assert.equal(r.ending, "win");
    assert.ok(Number.isInteger(r.score));
    assert.ok(r.score >= 0.5 * r.value, `${d}: ${r.score}`);
    assert.ok(["bronze", "silver", "gold"].includes(r.medal));
  }
});

test("the difficulty multiplies the score exactly, before rounding", () => {
  const { sim } = scored("first-night");
  const r = scored("first-night", "hard").result;
  const asLoss = r.lines.filter((l) => sim.SCORE_LOSS_LINES.includes(l.id)).reduce((n, l) => n + l.points, 0);
  assert.equal(r.score, Math.round(Math.max(asLoss + 0.5 * r.value, r.raw) * sim.SCORE_DIFFICULTY.hard));
});

test("a loss scores, never below 0, with no medal", () => {
  const r = scored("first-night", "normal", STRATEGIES["first-night"].warned.moves).result;
  assert.equal(r.ending, "lose");
  assert.ok(Number.isInteger(r.score) && r.score >= 0);
  assert.equal(r.medal, null);
});

test("every line in the ledger is one the rules name", () => {
  const { sim, result } = scored("first-hop");
  const names = new Set(["C", ...Object.keys(sim.SCORE_LINES)]);
  for (const l of result.lines) assert.ok(names.has(l.id), l.id);
  assert.ok(Math.abs(result.lines.reduce((n, l) => n + l.points, 0) - result.raw) < 1e-6);
});

test("every campaign mission has a value and medal thresholds", () => {
  const sim = loadSim();
  for (const m of sim.MISSIONS) {
    const cfg = sim.SCORE_MISSIONS[m.id];
    assert.ok(cfg && cfg.value > 0, m.id);
    assert.ok(cfg.medals.gold > cfg.medals.silver && cfg.medals.silver > 1, m.id);
  }
});

test("a loss is charged no penalties", () => {
  const r = scored("long-night", "normal", STRATEGIES["long-night"].warned.moves).result;
  assert.equal(r.ending, "lose");
  for (const l of r.lines) assert.ok(l.points >= 0, `${l.id}: ${l.points}`);
});
