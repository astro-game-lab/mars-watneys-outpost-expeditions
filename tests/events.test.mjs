// Random and scripted events (js/events.js): what each one does, and when
// they fire.

import test from "node:test";
import assert from "node:assert/strict";
import { buildNow, home, stores, addOutpost } from "./helpers.mjs";
import { loadSim } from "./load-sim.mjs";

// The Outpost with no random events, at midday.
function calm(difficulty = "normal") {
  const sim = loadSim();
  sim.createState({ ...sim.missionById("the-outpost"), events: null }, 1, difficulty);
  sim.state.time = 0.5 * sim.SOL_SECONDS;
  sim.refreshFlows(home(sim).outpost);
  return sim;
}

test("a dust storm cuts solar output to 30% while it lasts, then ends on time", () => {
  const sim = calm();
  const solar = home(sim).site.tiles.find((t) => t.building && t.building.type === "solar");
  const clear = sim.outputMultiplier(home(sim).outpost, solar);
  sim.EVENTS.dust(0);
  assert.ok(Math.abs(sim.outputMultiplier(home(sim).outpost, solar) - 0.3 * clear) < 1e-12);
  const steps = Math.round(sim.EVENT_DEFAULTS.durations.dust / sim.SIM_STEP);
  for (let i = 0; i < steps - 1; i++) sim.updateEvents(sim.SIM_STEP);
  assert.ok(sim.hasEffect(home(sim).site, "dust"), "still blowing a step before the end");
  sim.updateEvents(sim.SIM_STEP);
  assert.ok(!sim.hasEffect(home(sim).site, "dust"));
});

test("a second storm during the first extends it rather than stacking", () => {
  const sim = calm();
  sim.EVENTS.dust(0);
  for (let i = 0; i < 100; i++) sim.updateEvents(sim.SIM_STEP);
  sim.EVENTS.dust(0);
  const storms = sim.state.effects.filter((e) => e.kind === "dust");
  assert.equal(storms.length, 1);
  assert.equal(storms[0].remaining, sim.EVENT_DEFAULTS.durations.dust);
});

test("a solar flare adds FLARE_RADIATION to the exposure", () => {
  const sim = calm();
  sim.updateGame();
  const before = home(sim).outpost.radiation;
  sim.EVENTS.flare();
  sim.updateGame();
  assert.equal(home(sim).outpost.radiation, Math.min(100, before + sim.FLARE_RADIATION));
});

test("a pump failure halves Water Extractor output", () => {
  const sim = calm();
  const t = home(sim).site.tiles.find((t) => !sim.buildBlocker(home(sim).site, "water", t));
  buildNow(sim, "water", t);
  const before = sim.outputMultiplier(home(sim).outpost, t);
  sim.EVENTS.failure(0);
  assert.equal(sim.outputMultiplier(home(sim).outpost, t), before / 2);
});

test("a micrometeorite hits a finished building, never a construction site", () => {
  const sim = calm();
  const { state } = sim;
  state.outposts[0].resources.materials = state.credits = 1e4;
  const sites = state.sites[0].tiles.filter((t) => sim.canPlaceOn(home(sim).site, t)).slice(0, 4);
  for (const t of sites) assert.ok(sim.build(home(sim).site, "battery", t));
  for (let i = 0; i < 50; i++) {
    sim.EVENTS.meteor(0);
    assert.ok(sites.every((t) => t.building.disabled === 0), "a site was hit");
  }
  assert.ok(state.sites[0].tiles.some((t) => t.building && t.building.disabled > 0));
});

test("a micrometeorite at a site whose only building is still going up misses, and draws as before", () => {
  const sim = loadSim();
  sim.createState({ ...sim.missionById("the-outpost"), sites: ["acidalia", "mawrth-vallis"], events: null }, 1, "normal");
  const away = addOutpost(sim, [[30, 20, "control"]], {}, 1);
  const t = sim.buildings(away)[0];
  t.building.construct = 9;   // founded a moment ago: the Control Center is a construction site
  const rng = sim.rngState(sim.state.rng);
  assert.doesNotThrow(() => sim.EVENTS.meteor(1));
  assert.equal(t.building.disabled, 0);
  const one = sim.rngFrom(rng); sim.rngNext(one);
  assert.equal(sim.rngState(sim.state.rng), sim.rngState(one), "exactly one draw, as a hit takes");
});

test("a supply drop adds the mission's supplies to storage, but not to credits earned", () => {
  const sim = calm();
  const before = stores(sim);
  sim.EVENTS.supply();
  for (const [k, v] of Object.entries(sim.EVENT_DEFAULTS.supply)) assert.equal(stores(sim)[k] - before[k], v, k);
  assert.equal(sim.state.creditsEarned, 0);
});

test("the first random event fires `first` seconds in, scaled by the difficulty's event gap", () => {
  for (const difficulty of ["normal", "martian"]) {
    const sim = loadSim();
    sim.createState({ ...sim.missionById("the-outpost"), seed: 7 }, 7, difficulty);
    const due = sim.EVENT_DEFAULTS.first * sim.DIFFICULTIES[difficulty].eventGap;
    let fired = null;
    for (let i = 0; i < 4000 && fired === null; i++) {
      const before = home(sim).site.nextEventIn;
      sim.updateEvents(sim.SIM_STEP);
      if (home(sim).site.nextEventIn > before) fired = (i + 1) * sim.SIM_STEP;
    }
    assert.ok(Math.abs(fired - due) < sim.SIM_STEP, `${difficulty}: fired at ${fired}, due at ${due}`);
    const [min, max] = sim.EVENT_DEFAULTS.interval.map((s) => s * sim.DIFFICULTIES[difficulty].eventGap);
    assert.ok(home(sim).site.nextEventIn >= min && home(sim).site.nextEventIn <= max, `next gap ${home(sim).site.nextEventIn}`);
  }
});

test("a timer's next event is drawn when it's set, and that's the one that fires", () => {
  const sim = loadSim();
  sim.createState({ ...sim.missionById("the-outpost"), events: { first: 5, interval: [5, 5], weights: { dust: 1, failure: 1, devil: 1 } } }, 7, "normal");
  const site = home(sim).site;
  const fired = [];
  for (const kind of ["dust", "failure", "devil"]) {
    const original = sim.EVENTS[kind];
    sim.EVENTS[kind] = (i) => { fired.push(kind); return original(i); };
  }
  for (let n = 0; n < 20; n++) {
    const due = site.nextEvent;
    assert.ok(["dust", "failure", "devil"].includes(due));
    while (fired.length === n) sim.updateGame();
    assert.equal(fired[n], due, `event ${n}`);
  }
});

test("a mission with no events never has one", () => {
  const sim = calm();
  const rng = { ...sim.state.rng };
  for (let i = 0; i < 6000; i++) sim.updateGame();
  assert.equal(sim.state.effects.length, 0);
  assert.ok(home(sim).site.tiles.every((t) => !t.building || !(t.building.disabled > 0)));
  assert.deepEqual({ ...sim.state.rng }, rng, "no random draws at all");
});

test("only the event kinds a mission weights can happen", () => {
  const sim = loadSim();
  sim.createState(sim.missionById("ice-line"), 2201, "martian");   // failure and supply only
  const seen = new Set();
  for (let i = 0; i < 4 * sim.STEPS_PER_SOL; i++) {
    sim.updateGame();
    for (const e of sim.state.effects) seen.add(e.kind);
    if (sim.state.over) break;
  }
  assert.deepEqual([...seen].filter((k) => k !== "failure"), []);
});

test("Flare Watch's scripted flare arrives at midday on Sol 2", () => {
  const sim = loadSim();
  sim.createState({ ...sim.missionById("flare-watch"), events: { ...sim.missionById("flare-watch").events, weights: {} } }, 4401, "normal");
  // Midday on Sol 2, in the home site's local time.
  const due = Math.round(1.5 * sim.STEPS_PER_SOL), local = () => sim.clockSteps() + sim.siteOffsetSteps(home(sim).site);
  while (local() < due - 1) sim.updateGame();
  assert.ok(!sim.hasEffect(home(sim).site, "flare"));
  sim.updateGame();
  assert.ok(sim.hasEffect(home(sim).site, "flare"));
});

// ---------- Events per site (step 10) ----------

// A mission at Chryse (home), Acidalia (1 146 km away) and Utopia (5 890 km
// from Acidalia), with a second outpost at Acidalia and an event timer there.
function threeSites(weights) {
  const sim = loadSim();
  const mission = { ...sim.missionById("the-outpost"), map: null, sites: ["chryse", "acidalia", "utopia"],
    events: { first: 5, interval: [5, 5], weights } };
  sim.createState(mission, 9, "normal");
  addOutpost(sim, [[30, 20, "habitat"], [31, 20, "solar"]], { water: 500, food: 500, oxygen: 500, power: 100 }, 1);
  sim.scheduleEvent(1, 5);
  return sim;
}
const run = (sim, seconds) => { for (let i = 0; i < seconds / sim.SIM_STEP; i++) { sim.updateGame(); sim.state.outbox.length = 0; } };

test("each site with an outpost has its own event timer; a site without one has none", () => {
  const sim = threeSites({ failure: 1 });
  const [chryse, acidalia, utopia] = sim.state.sites;
  assert.equal(utopia.nextEventIn, null);
  run(sim, 5.2);
  const failures = sim.state.effects.filter((e) => e.kind === "failure").map((e) => e.site).sort();
  assert.deepEqual([...failures], [0, 1], "a pump failure at each outpost's site, from its own timer");
  assert.ok(sim.hasEffect(chryse, "failure") && sim.hasEffect(acidalia, "failure") && !sim.hasEffect(utopia, "failure"));
});

test("only the home site's timer draws flares and supply drops", () => {
  const sim = threeSites({ flare: 1, supply: 1 });
  const before = sim.state.outposts[1].resources.materials;
  for (let i = 0; i < 40; i++) run(sim, 5);
  assert.equal(sim.state.sites[1].nextEventIn, 5, "Acidalia's timer has nothing local to draw, so it never runs");
  assert.equal(sim.state.sites[1].nextEvent, null);
  assert.equal(sim.state.outposts[1].resources.materials, before, "no supply drop at Acidalia");
});

test("a dust storm spreads to sites within reach, later the further away they are", () => {
  const sim = threeSites({});
  sim.EVENTS.dust(0);   // a storm at Chryse
  const [chryse, acidalia, utopia] = sim.state.sites;
  const km = sim.siteDistanceKm(sim.SITES.chryse, sim.SITES.acidalia);
  assert.ok(km < sim.STORM_REACH_KM && sim.siteDistanceKm(sim.SITES.chryse, sim.SITES.utopia) > sim.STORM_REACH_KM);
  assert.ok(sim.hasEffect(chryse, "dust") && !sim.hasEffect(acidalia, "dust"));
  const delay = km * sim.STORM_SPREAD_S_PER_KM;
  run(sim, delay - 1);
  assert.ok(!sim.hasEffect(acidalia, "dust"), "not there yet");
  const said = [];
  for (let i = 0; i < 2 / sim.SIM_STEP; i++) { sim.updateGame(); said.push(...sim.state.outbox.map((m) => m.text)); sim.state.outbox.length = 0; }
  assert.ok(sim.hasEffect(acidalia, "dust"), `there after about ${delay.toFixed(0)} s`);
  assert.ok(said.includes("The dust storm has reached Acidalia Planitia."), said.join(" / "));
  assert.ok(!sim.hasEffect(utopia, "dust"), "Utopia is out of reach");
});

test("a flare and a global dust storm cover every site, day or night", () => {
  const sim = threeSites({});
  sim.EVENTS.flare();
  sim.EVENTS["global-dust"]();
  for (const site of sim.state.sites) {
    assert.ok(sim.hasEffect(site, "flare"), site.id);
    assert.ok(sim.hasEffect(site, "dust"), site.id);
  }
  assert.equal(sim.state.effects.filter((e) => e.site === null).length, 2);
});

test("a scripted event can name its site", () => {
  const sim = loadSim();
  const mission = { ...sim.missionById("the-outpost"), map: null, sites: ["chryse", "acidalia"],
    events: { weights: {}, scripted: [{ sol: 1, at: 0.31, kind: "failure", site: "acidalia" }] } };
  sim.createState(mission, 9, "normal");
  run(sim, 0.02 * sim.SOL_SECONDS);
  assert.ok(sim.hasEffect(sim.state.sites[1], "failure") && !sim.hasEffect(sim.state.sites[0], "failure"));
});

test("each outpost has its site's climate and radiation; a flare raises both; dose comes from where crew are", () => {
  const sim = threeSites({});
  const [chryse, acidalia] = sim.state.outposts;
  const m = sim.addCrewMember(acidalia);   // someone living at Acidalia; Watney is at Chryse
  run(sim, 1);
  assert.equal(chryse.radiation, Math.max(0, sim.siteRadiation(sim.state.sites[0]) - sim.computeFlows(chryse).shielding));
  assert.notEqual(chryse.radiation, acidalia.radiation, "different sites, different air, different shielding");
  const t = 0.5;
  assert.notEqual(sim.outsideTempK(t, sim.climateOf(sim.state.sites[0])), sim.outsideTempK(t, sim.climateOf(sim.state.sites[2])), "Chryse is warmer than Utopia");
  const before = [chryse.radiation, acidalia.radiation];
  sim.EVENTS.flare();
  run(sim, sim.SIM_STEP);
  assert.ok(chryse.radiation > before[0] && acidalia.radiation > before[1], "a flare reaches both, whatever their local time");
  const dose0 = m.dose, watney = sim.state.crewMembers[0], w0 = watney.dose;
  run(sim, sim.SIM_STEP);
  assert.ok(Math.abs((m.dose - dose0) - acidalia.radiation / 100 * sim.SIM_STEP) < 1e-12, "dose from Acidalia's radiation");
  assert.ok(Math.abs((watney.dose - w0) - chryse.radiation / 100 * sim.SIM_STEP) < 1e-12, "and Watney's from Chryse's");
});
