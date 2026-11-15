// Each crew member lives at one outpost: they take its jobs, eat and drink
// from its stores, sleep in its Habitats, and come to harm only when its
// stores run dry. These tests build a second outpost by hand, in a corner of
// the map away from the first, since nothing in the game founds one yet.

import test from "node:test";
import assert from "node:assert/strict";
import { addOutpost, home, moveTo } from "./helpers.mjs";
import { loadSim, snapshot } from "./load-sim.mjs";

// The Outpost's map, calm, at midday, with three crew at home and a second
// outpost (two Habitats and a Solar Array) in the top-right corner.
function twoOutposts(resources = { water: 1000, food: 1000, oxygen: 1000, power: 100 }) {
  const sim = loadSim();
  sim.createState({ ...sim.missionById("the-outpost"), events: null }, 1, "normal");
  const { outpost: base } = home(sim);
  for (const k of ["water", "food", "oxygen"]) base.resources[k] = 1000;
  sim.state.time = 0.5 * sim.SOL_SECONDS;
  sim.addCrewMember(base);
  sim.addCrewMember(base);
  const far = addOutpost(sim, [[9, 0, "habitat"], [10, 0, "habitat"], [9, 1, "solar"]], resources);
  for (const o of sim.state.outposts) sim.refreshFlows(o);
  return { sim, base, far, crew: sim.state.crewMembers };
}
// Names, in a plain array of this realm (the simulation's arrays are another's).
const names = (list) => [...list].map((m) => m.name);

test("the second outpost is separate: its own tiles, no shared buildings", () => {
  const { sim, base, far } = twoOutposts();
  const { site } = home(sim);
  for (const i of far.tiles) assert.ok(!base.tiles.includes(i));
  for (const i of far.tiles) for (const n of sim.neighbors(site, site.tiles[i])) {
    assert.ok(!base.tiles.includes(sim.tileIndex(site, n)), "the outposts touch");
  }
});

test("crewAt() lists the crew at an outpost, in roster order", () => {
  const { sim, base, far, crew } = twoOutposts();
  moveTo(crew[1], far);
  assert.deepEqual(names(sim.crewAt(base)), [crew[0].name, crew[2].name]);
  assert.deepEqual(names(sim.crewAt(far)), [crew[1].name]);
});

test("jobs are taken only by crew at the outpost", () => {
  const { sim, base, far, crew } = twoOutposts();
  const { site } = home(sim);
  const farHab = sim.buildings(far)[0];
  const baseHab = sim.buildings(base).find((t) => t.building.type === "habitat");
  sim.startJob(farHab, "repair", 30);
  sim.startJob(baseHab, "repair", 30);

  // Nobody at the far outpost: its repair waits, though two crew at home are free.
  sim.updateWork(base, sim.SIM_STEP);
  sim.updateWork(far, sim.SIM_STEP);
  assert.equal(far.jobsWaiting, 1);
  assert.ok(!crew.some((m) => m.job && m.job.tile.index === sim.tileIndex(site, farHab)));
  assert.equal(farHab.building.disabled, 30);

  // Move someone there, and they take it; the home crew keep to home jobs.
  moveTo(crew[2], far);
  sim.updateWork(base, sim.SIM_STEP);
  sim.updateWork(far, sim.SIM_STEP);
  assert.equal(crew[2].job.tile.index, sim.tileIndex(site, farHab));
  assert.equal(crew[0].job.tile.index, sim.tileIndex(site, baseHab));
  assert.equal(crew[1].job, null);
  assert.equal(far.jobsWaiting, 0);
});

test("consumption comes from the outpost's own stores", () => {
  const { sim, base, far, crew } = twoOutposts();
  const allHome = sim.computeFlows(base).rates;
  const farAlone = sim.computeFlows(far).rates;
  moveTo(crew[1], far);
  moveTo(crew[2], far);
  const baseNow = sim.computeFlows(base).rates, farNow = sim.computeFlows(far).rates;
  for (const k of ["water", "food", "oxygen"]) {
    const need = sim.CREW_NEEDS[k] * sim.difficulty().needs;
    assert.equal(sim.crewNeed(base, k), need * 1, k);
    assert.equal(sim.crewNeed(far, k), need * 2, k);
    // Two members' needs move from one outpost's rates to the other's.
    assert.ok(Math.abs((baseNow[k] - allHome[k]) - 2 * need) < 1e-9, `${k} at home`);
    assert.ok(Math.abs((farAlone[k] - farNow[k]) - 2 * need) < 1e-9, `${k} at the far outpost`);
  }
  // And a step draws each outpost's food down by its own crew's need.
  const before = { base: base.resources.food, far: far.resources.food };
  sim.updateGame();
  assert.ok(Math.abs((before.base - base.resources.food) - sim.crewNeed(base, "food") * sim.SIM_STEP) < 1e-9);
  assert.ok(Math.abs((before.far - far.resources.food) - sim.crewNeed(far, "food") * sim.SIM_STEP) < 1e-9);
});

test("harm hits only the crew who draw on an empty store", () => {
  // The far outpost has food and air but no water, and makes none.
  const { sim, far, crew } = twoOutposts({ water: 0, food: 1000, oxygen: 1000, power: 100 });
  moveTo(crew[2], far);
  for (const m of crew) m.health = 90;   // below full, so the unharmed visibly recover
  sim.updateGame();
  assert.ok(crew[2].health < 90, `${crew[2].name} at the dry outpost: ${crew[2].health}`);
  for (const m of crew.slice(0, 2)) assert.ok(m.health > 90, `${m.name} at home: ${m.health}`);
  assert.ok(sim.state.stats.damage.water > 0);
  assert.equal(sim.state.stats.firstEmpty.water, sim.state.time);
  assert.equal(sim.state.stats.damage.food, 0);
});

test("an outpost with nobody there harms nobody, however empty it is", () => {
  const { sim, crew } = twoOutposts({});
  for (const m of crew) m.health = 90;
  sim.updateGame();
  for (const m of crew) assert.ok(m.health > 90, `${m.name}: ${m.health}`);
  assert.equal(sim.state.stats.damage.water + sim.state.stats.damage.food + sim.state.stats.damage.oxygen, 0);
});

test("beds are per outpost: each member sleeps in a Habitat where they are", () => {
  const { sim, base, far, crew } = twoOutposts();
  const { site } = home(sim);
  moveTo(crew[1], far);
  sim.updateGame();
  const farHabs = sim.buildings(far).filter((t) => t.building.type === "habitat").map((t) => sim.tileIndex(site, t));
  const baseHabs = sim.buildings(base).filter((t) => t.building.type === "habitat").map((t) => sim.tileIndex(site, t));
  assert.ok(farHabs.includes(crew[1].bed.index), `${crew[1].name} sleeps at ${crew[1].bed.index}`);
  for (const m of [crew[0], crew[2]]) assert.ok(baseHabs.includes(m.bed.index), `${m.name} sleeps at ${m.bed.index}`);
  // Each outpost's beds are its own.
  assert.equal(far.crewCapacity, 2 * sim.BUILDINGS.habitat.crew);
  const bedsFor = (o) => sim.assignBeds(o);
  assert.deepEqual(names([...bedsFor(far).keys()]), [crew[1].name]);
  assert.deepEqual(names([...bedsFor(base).keys()]), [crew[0].name, crew[2].name]);
});

test("a Habitat's beds can't be demolished out from under the crew at its outpost only", () => {
  const { sim, base, far, crew } = twoOutposts();
  const { site } = home(sim);
  // Fill the far outpost's beds; the home crew don't count against them.
  for (let i = 0; i < 3; i++) moveTo(sim.addCrewMember(base), far);
  assert.equal(sim.crewAt(far).length, 3);
  const hab = sim.buildings(far).find((t) => t.building.type === "habitat");
  assert.equal(sim.demolishBlocker(site, hab), "The crew needs these beds");
  moveTo(crew[0], far);   // four now, and that's every bed there
  moveTo(sim.crewAt(far)[0], base);
  moveTo(sim.crewAt(far)[0], base);
  assert.equal(sim.crewAt(far).length, 2);
  assert.equal(sim.demolishBlocker(site, hab), null);
});

test("crew land at the home outpost, and its beds decide whether they can", () => {
  const { sim, base, far, crew } = twoOutposts();
  // Home has two Habitats' worth of beds; fill them. The far outpost's empty beds don't help.
  while (sim.crewAt(base).length < base.crewCapacity) sim.addCrewMember(base);
  moveTo(crew[1], far);
  assert.equal(sim.arrivalBlocker(), null, "a bed came free at home");
  sim.addCrewMember(base);
  assert.match(sim.arrivalBlocker(), /no free bed/);
  sim.tryCrewArrival();
  assert.match(snapshot(sim.state.outbox), /postponed/);
  moveTo(sim.crewAt(base)[0], far);
  sim.tryCrewArrival();
  const landed = sim.state.crewMembers[sim.state.crewMembers.length - 1];
  assert.equal(landed.location.outpost, base.id);
});

test("a Science Lab's crew bonus counts the crew at its outpost", () => {
  const { sim, base, far, crew } = twoOutposts();
  const lab = sim.buildings(base).find((t) => t.building.type === "habitat");
  lab.building = sim.makeBuilding("lab");   // a finished Lab in the home outpost, swapped in for the test
  const three = sim.outputMultiplier(base, lab);
  moveTo(crew[1], far);
  moveTo(crew[2], far);
  const one = sim.outputMultiplier(base, lab);
  assert.ok(Math.abs(three - one * (1 + 2 * sim.CREW_SCIENCE_BONUS)) < 1e-12);
});
