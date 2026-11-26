// The rules around the economy: crew landings, building placement, how a
// mission is won or lost, and what a difficulty tier changes.

import test from "node:test";
import assert from "node:assert/strict";
import { buildNow, home, stores } from "./helpers.mjs";
import { loadSim } from "./load-sim.mjs";

function outpost(difficulty = "normal", mission = "the-outpost") {
  const sim = loadSim();
  sim.createState({ ...sim.missionById(mission), events: null }, 1, difficulty);
  sim.refreshFlows(home(sim).outpost);
  return sim;
}
// Set the clock to the last step of a sol at home, in home's local time.
function lastStepOf(sim, sol) {
  sim.state.time = (sol * sim.STEPS_PER_SOL - 1 - sim.siteOffsetSteps(sim.homeSite())) * sim.SIM_STEP;
}
// Run to the step a new sol starts on.
function toSol(sim, sol) {
  while (sim.state.sol < sol && !sim.state.over) sim.updateGame();
}
const plenty = (sim) => { for (const k of ["water", "food", "oxygen"]) home(sim).outpost.resources[k] = 1e5; };

// ---------- Crew landings ----------

test("a crew member lands every CREW_ARRIVAL_SOLS sols when there's a bed and supplies are healthy", () => {
  const sim = outpost();
  plenty(sim);
  const due = 1 + sim.CREW_ARRIVAL_SOLS;
  toSol(sim, due - 1);
  assert.equal(sim.state.crew, 1);
  plenty(sim);
  toSol(sim, due);
  assert.equal(sim.state.crew, 2);
  assert.equal(sim.state.crewMembers[1].name, sim.CREW_NAMES[0]);
  assert.equal(sim.state.nextArrivalSol, due + sim.CREW_ARRIVAL_SOLS);
});

test("a landing waits a sol when there's no free bed, and when supplies are low", () => {
  const sim = outpost();
  plenty(sim);
  while (sim.state.crew < home(sim).outpost.crewCapacity) sim.addCrewMember(home(sim).outpost);
  sim.state.nextArrivalSol = 2;
  assert.match(sim.arrivalBlocker(), /no free bed/);
  toSol(sim, 2);
  assert.equal(sim.state.crew, 4);
  assert.equal(sim.state.nextArrivalSol, 3);
  assert.ok(sim.state.outbox.some((m) => /postponed/.test(m.text)));

  const low = outpost();
  home(low).outpost.resources.food = 0;
  low.refreshFlows(home(low).outpost);
  assert.match(low.arrivalBlocker(), /food/);
});

test("a mission with landings turned off never lands anyone", () => {
  const sim = outpost("normal", "first-night");
  plenty(sim);
  toSol(sim, 3);
  assert.equal(sim.state.crew, 1);
});

test("Crew Rotation lands someone every sol", () => {
  const sim = outpost("normal", "crew-rotation");
  home(sim).outpost.resources.power = 1e4;
  plenty(sim);
  toSol(sim, 2);
  assert.equal(sim.state.crew, 2);
  plenty(sim);
  toSol(sim, 3);
  assert.equal(sim.state.crew, 3);
});

// ---------- Building placement ----------

test("a building goes only on a free, passable tile next to the outpost", () => {
  const sim = outpost();
  const { state } = sim;
  const occupied = state.sites[0].tiles.find((t) => t.building);
  assert.equal(sim.buildBlocker(home(sim).site, "solar", occupied), "Must be next to an outpost, or next to a crewed rover");
  const far = state.sites[0].tiles.find((t) => !t.building && t.terrain !== "impassable" && sim.isDiscovered(home(sim).site, t) && !sim.canPlaceOn(home(sim).site, t));
  assert.equal(sim.buildBlocker(home(sim).site, "solar", far), "Must be next to an outpost, or next to a crewed rover");
  const rock = state.sites[0].tiles.find((t) => sim.canPlaceOn(home(sim).site, t));
  rock.terrain = "impassable";
  assert.equal(sim.buildBlocker(home(sim).site, "solar", rock), "Must be next to an outpost, or next to a crewed rover");
});

test("a Science Lab has to touch a Habitat", () => {
  const sim = outpost();
  const { state } = sim;
  const away = state.sites[0].tiles.find((t) => sim.canPlaceOn(home(sim).site, t) && !sim.touchesHabitat(home(sim).site, t));
  assert.equal(sim.buildBlocker(home(sim).site, "lab", away), "Must touch a Habitat");
  assert.equal(sim.buildBlocker(home(sim).site, "solar", away), null);
});

test("building costs what it says, and refuses when it can't be afforded", () => {
  const sim = outpost();
  const { state, BUILDINGS } = sim;
  const t = state.sites[0].tiles.find((t) => sim.canPlaceOn(home(sim).site, t));
  const before = stores(sim);
  assert.ok(sim.build(home(sim).site, "nuclear", t));
  for (const [k, v] of Object.entries(BUILDINGS.nuclear.cost)) assert.equal(before[k] - stores(sim)[k], v, k);
  const next = state.sites[0].tiles.find((t) => sim.canPlaceOn(home(sim).site, t));
  state.credits = BUILDINGS.nuclear.cost.credits - 1;
  assert.equal(sim.buildBlocker(home(sim).site, "nuclear", next), "Not enough resources");
  assert.equal(sim.build(home(sim).site, "nuclear", next), false);
});

test("a mission's building list is enforced", () => {
  const sim = outpost("normal", "first-night");
  const t = home(sim).site.tiles.find((t) => sim.canPlaceOn(home(sim).site, t));
  assert.equal(sim.buildBlocker(home(sim).site, "nuclear", t), "Not available in this mission");
  assert.equal(sim.buildBlocker(home(sim).site, "solar", t), null);
});

test("reinforcing costs its materials, once, and not on a site", () => {
  const sim = outpost();
  const { state, REINFORCE } = sim;
  const hab = state.sites[0].tiles.find((t) => t.building && t.building.type === "habitat");
  const mats = state.outposts[0].resources.materials;
  assert.ok(sim.reinforce(home(sim).site, hab));
  assert.equal(mats - state.outposts[0].resources.materials, REINFORCE.cost.materials);
  assert.equal(sim.reinforceBlocker(home(sim).site, hab), "Already being reinforced");
  const site = state.sites[0].tiles.find((t) => sim.canPlaceOn(home(sim).site, t));
  sim.build(home(sim).site, "solar", site);
  assert.equal(sim.reinforceBlocker(home(sim).site, site), "Still under construction");
  state.outposts[0].resources.materials = 0;
  const lab = state.sites[0].tiles.find((t) => t.building && t.building.type === "lab");
  assert.equal(sim.reinforceBlocker(home(sim).site, lab), "Not enough materials");
});

// ---------- Winning and losing ----------

test("a mission is won the step every objective holds at once", () => {
  const sim = outpost();
  sim.state.creditsEarned = 4000;
  sim.updateGame();
  assert.equal(sim.state.over, null, "credits alone aren't enough");
  lastStepOf(sim, 7);
  sim.updateGame();
  assert.equal(sim.state.sol, 8);
  assert.equal(sim.state.over, "win");
  assert.equal(sim.state.endCause, "objectives");
});

test("a deadline loses the mission when its sol starts, but a win on that step counts", () => {
  const lose = outpost("normal", "ice-line");
  lastStepOf(lose, 3);
  lose.updateGame();
  assert.equal(lose.state.over, "lose");
  assert.equal(lose.state.endCause, "deadline");

  const win = outpost("normal", "ice-line");
  lastStepOf(win, 3);
  home(win).outpost.resources.water = 5000;
  win.updateGame();
  assert.equal(win.state.over, "win");
});

test("a blackout ends First Night as soon as stored power runs out", () => {
  const sim = outpost("normal", "first-night");
  sim.state.time = 0.9 * sim.SOL_SECONDS;
  home(sim).outpost.resources.power = 0.5;
  for (let i = 0; i < 20 && !sim.state.over; i++) sim.updateGame();
  assert.equal(sim.state.over, "lose");
  assert.equal(sim.state.endCause, "blackout");
});

test("a death outranks a win on the same step", () => {
  const sim = outpost();
  sim.state.creditsEarned = 4000;
  sim.state.time = 7 * sim.SOL_SECONDS - sim.SIM_STEP;
  sim.state.crewMembers[0].health = 1e-3;
  for (const t of home(sim).site.tiles) if (t.building && t.building.type === "habitat") t.building.tempK = 200;   // freezing
  sim.updateGame();
  assert.equal(sim.state.over, "lose");
  assert.equal(sim.state.endCause, "health");
});

test("an ended mission doesn't step any further", () => {
  const sim = outpost();
  sim.finish("lose", "health");
  const tick = sim.state.tick;
  sim.updateGame();
  assert.equal(sim.state.tick, tick);
});

// ---------- Difficulty ----------

test("a difficulty scales starting water, food and oxygen, and the crew's needs, but not the build budget", () => {
  const normal = outpost("normal"), martian = outpost("martian");
  const d = normal.DIFFICULTIES.martian;
  for (const k of ["water", "food", "oxygen"]) {
    assert.equal(home(martian).outpost.resources[k], Math.round(home(normal).outpost.resources[k] * d.start), k);
    assert.ok(Math.abs(martian.crewNeed(home(martian).outpost, k) - normal.crewNeed(home(normal).outpost, k) * d.needs) < 1e-12, k);
  }
  for (const k of ["materials", "credits", "power"]) assert.equal(stores(martian)[k], stores(normal)[k], k);
});

// ---------- Resources ----------

test("stored power never exceeds capacity, and a Battery Bank raises it", () => {
  const sim = outpost();
  const { state, POWER_CAPACITY, BUILDINGS } = sim;
  state.time = 0.5 * sim.SOL_SECONDS;
  state.outposts[0].resources.power = POWER_CAPACITY;
  sim.updateGame();
  assert.ok(state.outposts[0].resources.power <= POWER_CAPACITY);
  const t = state.sites[0].tiles.find((t) => sim.canPlaceOn(home(sim).site, t));
  buildNow(sim, "battery", t);
  sim.refreshFlows(home(sim).outpost);
  assert.equal(state.outposts[0].powerCapacity, POWER_CAPACITY + BUILDINGS.battery.storage);
});

test("a resource's status turns to warning and critical as its time left runs short", () => {
  const sim = outpost();
  const { state } = sim;
  state.outposts[0].rates.water = -1;
  state.outposts[0].resources.water = 100;
  assert.equal(sim.resourceStatus(home(sim).outpost, "water"), "good");
  state.outposts[0].resources.water = 40;
  assert.equal(sim.resourceStatus(home(sim).outpost, "water"), "warn");
  state.outposts[0].resources.water = 10;
  assert.equal(sim.resourceStatus(home(sim).outpost, "water"), "crit");
  state.outposts[0].resources.water = 0;
  state.outposts[0].rates.water = 0;
  assert.equal(sim.resourceStatus(home(sim).outpost, "water"), "crit");
  assert.equal(sim.resourceStatus(home(sim).outpost, "materials"), "good");
});

test("each extra crew member makes every Science Lab CREW_SCIENCE_BONUS more productive", () => {
  const sim = outpost();
  const lab = home(sim).site.tiles.find((t) => t.building && t.building.type === "lab");
  const one = sim.outputMultiplier(home(sim).outpost, lab);
  sim.addCrewMember(home(sim).outpost);
  sim.addCrewMember(home(sim).outpost);
  assert.ok(Math.abs(sim.outputMultiplier(home(sim).outpost, lab) - one * (1 + 2 * sim.CREW_SCIENCE_BONUS)) < 1e-12);
});

test("terrain bonuses multiply output", () => {
  const sim = outpost();
  const { state, BUILDINGS } = sim;
  const t = state.sites[0].tiles.find((t) => sim.canPlaceOn(home(sim).site, t));
  buildNow(sim, "water", t);
  t.terrain = "regolith";
  const base = sim.outputMultiplier(home(sim).outpost, t);
  t.terrain = "ice";
  assert.equal(sim.outputMultiplier(home(sim).outpost, t), base * BUILDINGS.water.bonus.ice);
});

test("a mission opens showing its outposts' real exposure, shielding included", () => {
  for (const id of ["first-night", "flare-watch"]) {
    const sim = loadSim();
    sim.createState({ ...sim.missionById(id), events: null }, 3, "normal");
    const o = sim.state.outposts[0];
    const before = o.radiation;
    sim.updateGame();
    assert.ok(Math.abs(before - o.radiation) < 0.5, `${id}: ${before} at the start, ${o.radiation} a step later`);
    assert.ok(before < 30, `${id}: the Habitats' shielding counts from the start (${before})`);
  }
});

test("no cheery log entry on the sol a deadline ends the mission", () => {
  const sim = loadSim();
  sim.createState({ ...sim.missionById("ice-line"), events: null }, 1, "normal");
  Object.assign(sim.state.outposts[0].resources, { water: 1500, food: 1e5, oxygen: 1e5 });   // only the deadline ends it
  const said = [];
  while (!sim.state.over) { sim.updateGame(); said.push(...sim.state.outbox.map((m) => m.text)); sim.state.outbox.length = 0; }
  assert.equal(sim.state.endCause, "deadline");
  assert.ok(said.includes("Sol 3. Still alive. Log entry complete."));
  assert.ok(!said.includes("Sol 4. Still alive. Log entry complete."), "Sol 4 is the deadline");
});
