// Demolishing: what comes back, and what can't be demolished.

import test from "node:test";
import assert from "node:assert/strict";
import { buildNow, home, stores } from "./helpers.mjs";
import { loadSim } from "./load-sim.mjs";

function outpost() {
  const sim = loadSim();
  sim.createState({ ...sim.missionById("the-outpost"), events: null }, 1, "normal");
  home(sim).outpost.resources.materials = sim.state.credits = 1000;
  sim.refreshFlows(home(sim).outpost);
  return sim;
}
const all = (sim, type) => home(sim).site.tiles.filter((t) => t.building && t.building.type === type);

test("demolishing refunds half the cost, rounded down, and half the regolith if reinforced", () => {
  const sim = outpost();
  const { state, BUILDINGS, REINFORCE } = sim;
  const t = state.sites[0].tiles.find((t) => !sim.buildBlocker(home(sim).site, "greenhouse", t));
  buildNow(sim, "greenhouse", t);
  const before = stores(sim);
  assert.ok(sim.demolish(home(sim).site, t));
  assert.equal(t.building, null);
  for (const [k, v] of Object.entries(BUILDINGS.greenhouse.cost)) assert.equal(stores(sim)[k] - before[k], Math.floor(v / 2), k);

  buildNow(sim, "solar", t);
  t.building.reinforced = true;
  const mats = state.outposts[0].resources.materials;
  assert.ok(sim.demolish(home(sim).site, t));
  assert.equal(state.outposts[0].resources.materials - mats, Math.floor((BUILDINGS.solar.cost.materials + REINFORCE.cost.materials) / 2));
});

test("a Habitat whose beds the crew needs can't be demolished", () => {
  const sim = outpost();
  const { state } = sim;
  const [, spare] = all(sim, "habitat");
  assert.equal(sim.demolishBlocker(home(sim).site, spare), null, "one crew member, four beds");
  sim.addCrewMember(home(sim).outpost);
  sim.addCrewMember(home(sim).outpost);
  sim.refreshFlows(home(sim).outpost);
  assert.equal(sim.demolishBlocker(home(sim).site, spare), "The crew needs these beds");
  assert.equal(sim.demolish(home(sim).site, spare), false);
  assert.ok(spare.building);
  assert.equal(state.crew, 3);
});

test("a damaged Habitat keeps its beds, so it can't be demolished out from under the crew", () => {
  const sim = outpost();
  const [, spare] = all(sim, "habitat");
  sim.addCrewMember(home(sim).outpost);
  sim.addCrewMember(home(sim).outpost);
  sim.startJob(spare, "repair", 15);    // a micrometeorite hit
  sim.refreshFlows(home(sim).outpost);
  assert.equal(sim.demolishBlocker(home(sim).site, spare), "The crew needs these beds");
  assert.equal(sim.demolish(home(sim).site, spare), false);
});

test("a Habitat still under construction gives no beds to count on", () => {
  const sim = outpost();
  const { state } = sim;
  const site = state.sites[0].tiles.find((t) => !sim.buildBlocker(home(sim).site, "habitat", t));
  assert.ok(sim.build(home(sim).site, "habitat", site));
  sim.addCrewMember(home(sim).outpost);
  sim.addCrewMember(home(sim).outpost);
  sim.refreshFlows(home(sim).outpost);
  const [, spare] = all(sim, "habitat").filter((t) => t !== site);
  assert.equal(sim.demolishBlocker(home(sim).site, spare), "The crew needs these beds");
});

test("regolith paid for but still being piled on is refunded like finished regolith", () => {
  const sim = outpost();
  const { state, BUILDINGS, REINFORCE } = sim;
  const t = state.sites[0].tiles.find((t) => !sim.buildBlocker(home(sim).site, "solar", t));
  buildNow(sim, "solar", t);
  assert.ok(sim.reinforce(home(sim).site, t));
  assert.ok(t.building.reinforcing > 0);
  const mats = state.outposts[0].resources.materials;
  assert.ok(sim.demolish(home(sim).site, t));
  assert.equal(state.outposts[0].resources.materials - mats, Math.floor((BUILDINGS.solar.cost.materials + REINFORCE.cost.materials) / 2));
});
