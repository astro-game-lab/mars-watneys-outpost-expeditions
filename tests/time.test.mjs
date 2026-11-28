// Local time (D9): the clock is Mars Coordinated Time, the time of day at the
// prime meridian, and each site's local time runs ahead of it by its
// longitude. The mission's sol counts at home. docs/PHYSICS.md § Claims.

import test from "node:test";
import assert from "node:assert/strict";
import { loadSim } from "./load-sim.mjs";

// A page with two test sites besides the real ones: copies of Acidalia, at
// longitude 0° and 180°.
function page() {
  const sim = loadSim();
  sim.SITES.meridian = { ...sim.SITES.acidalia, lon_deg: 0 };
  sim.SITES.antipode = { ...sim.SITES.acidalia, lon_deg: 180 };
  return sim;
}
function start(sim, sites, startTime = 0.3, startSite) {
  const mission = { ...sim.missionById("the-outpost"), map: null, events: null, sites, start: { time: startTime, ...(startSite && { site: startSite }) } };
  sim.createState(mission, 5, "normal");
  return sim.state;
}
const S = (sim) => sim.STEPS_PER_SOL;

test("each site's local time runs ahead of the clock by its longitude", () => {
  const sim = page();
  const state = start(sim, ["meridian", "utopia", "chryse"]);
  for (let i = 0; i < 1000; i++) {
    sim.updateGame();
    const [mer, uto, chr] = state.sites.map((s) => sim.localSolTime(s));
    assert.equal(mer, sim.solTime(), "at 0° local time is the clock");
    const ahead = (a, b) => ((a - b) % 1 + 1) % 1;
    assert.ok(Math.abs(ahead(uto, mer) - 134.28 / 360) <= 1 / S(sim), `Utopia, 134.28° E: ${ahead(uto, mer)}`);
    assert.ok(Math.abs(ahead(chr, mer) - (360 - 47.951) / 360) <= 1 / S(sim), `Chryse, 47.951° W: ${ahead(chr, mer)}`);
  }
});

test("two sites 180° apart are always in opposite halves of the day", () => {
  const sim = page();
  const state = start(sim, ["meridian", "antipode"]);
  for (let i = 0; i < 2 * S(sim); i++) {
    sim.updateGame();
    const [a, b] = state.sites.map((s) => sim.localSolTime(s));
    assert.equal(((b - a) % 1 + 1) % 1, 0.5);
    if (sim.daylight(a) === 1) assert.equal(sim.daylight(b), 0, "midday on one side, night on the other");
  }
});

test("a mission's start time is the home site's local time, on Sol 1", () => {
  for (const home of ["utopia", "chryse", "arcadia", "acidalia"]) {
    const sim = page();
    const state = start(sim, ["meridian", home], 0.3, home);
    const site = state.sites[1];
    assert.ok(Math.abs(sim.localSolTime(site) - 0.3) <= 1 / S(sim), `${home}: ${sim.localSolTime(site)}`);
    assert.equal(state.sol, 1);
    assert.equal(sim.homeSite(), site);
  }
});

test("the mission's sol turns over at home's local midnight, not the clock's", () => {
  const sim = page();
  const state = start(sim, ["meridian", "utopia"], 0.9, "utopia");   // late evening at Utopia
  const home = state.sites[1];
  let turned = null;
  while (state.sol === 1 && state.tick < 2 * S(sim)) {
    sim.updateGame();
    if (state.sol === 2) turned = { home: sim.localSolTime(home), clock: sim.solTime() };
  }
  assert.ok(turned, "Sol 2 came");
  assert.equal(turned.home, 0, "at home's midnight");
  assert.notEqual(turned.clock, 0, "not the clock's");
  assert.ok(state.outbox.some((m) => /Sol 2\./.test(m.text)), "with its message");
});

test("a mission without sites keeps the clock as its local time", () => {
  const sim = loadSim();
  sim.createState({ ...sim.missionById("first-night"), sites: undefined }, 1101, "normal");
  for (let i = 0; i < 500; i++) {
    sim.updateGame();
    assert.equal(sim.localSolTime(sim.homeSite()), sim.solTime());
  }
});

test("local time stays within the day even when the clock starts before midnight", () => {
  // A site far to the east, starting early: the clock begins on the sol before.
  const sim = page();
  const state = start(sim, ["antipode"], 0.1);
  assert.ok(state.time < 0, "the clock starts before 0");
  for (let i = 0; i < 300; i++) {
    sim.updateGame();
    const t = sim.localSolTime(state.sites[0]), c = sim.solTime();
    assert.ok(t >= 0 && t < 1 && c >= 0 && c < 1, `${t}, ${c}`);
  }
  assert.equal(state.sol, 1);
});

test("each site shows its own sol, from its own local midnight; the mission's sol counts at home", () => {
  const sim = page();
  // At 23:00 at home, a site a quarter of the way round to the east is
  // already on the next sol, and the mission's sol is still home's.
  const state = start(sim, ["meridian", "antipode"], 0.95);
  sim.updateGame();
  const [home, east] = state.sites;
  assert.equal(sim.localSol(home), state.sol, "home shows the mission's sol");
  assert.equal(sim.localSol(east), state.sol + 1, "180° east, it's past midnight: the next sol");
  for (let i = 0; i < 2 * S(sim); i++) {
    sim.updateGame();
    assert.equal(sim.localSol(home), state.sol);
    const t = sim.localSolTime(east);
    assert.equal(sim.localSol(east) - state.sol, t < sim.localSolTime(home) ? 1 : 0, "a site ahead is a sol ahead after its own midnight");
  }
});
