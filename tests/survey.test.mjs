// Surveying for buried ice (step 18): a hidden layer fixed by the seed, and a
// crewed rover's radar that maps it, without lifting fog.

import test from "node:test";
import assert from "node:assert/strict";
import { home, roverWorld, addRover, buildNow } from "./helpers.mjs";
import { loadSim } from "./load-sim.mjs";

const steps = (sim, n) => { for (let i = 0; i < n; i++) { sim.updateGame(); sim.state.outbox.length = 0; } };

test("buried ice is fixed by the seed, lies only under regolith, and never moves the terrain", () => {
  const make = (seed) => { const sim = loadSim(); sim.createState({ ...sim.missionById("the-outpost"), sites: ["arcadia"] }, seed, "normal"); return sim.state.sites[0]; };
  const a = make(5), b = make(5), c = make(6);
  assert.deepEqual([...a.buried], [...b.buried]);
  assert.notDeepEqual([...a.buried], [...c.buried]);
  assert.ok(a.buried.reduce((n, x) => n + x, 0) > 20, "Arcadia's zones hold plenty");
  assert.ok(a.tiles.every((t, i) => !a.buried[i] || t.terrain === "regolith"));
  // Burying draws from a generator of its own, after the terrain is laid: the
  // finished site's terrain is the features layer's, but for the cleared areas.
  const sim = loadSim();
  const full = sim.generateSite("arcadia", 5), laid = sim.generateSite("arcadia", 5, "features");
  const def = sim.SITES.arcadia;
  const cleared = [def.start, def.landingZone].map(([col, row]) => sim.tileAt(full, col, row));
  full.tiles.forEach((t, i) => {
    if (cleared.some((c) => sim.hexDistance(t, c) <= 2)) return;
    assert.equal(t.terrain, laid.tiles[i].terrain, `${t.col},${t.row}`);
  });
});

test("ice is buried in a ring round every ice field", () => {
  const sim = loadSim();
  sim.createState({ ...sim.missionById("the-outpost"), sites: ["utopia"] }, 3, "normal");
  const site = sim.state.sites[0];
  const fields = site.features.filter((f) => f.kind === "ice-field");
  assert.ok(fields.length > 0);
  const ring = site.tiles.filter((t, i) => site.buried[i]);
  assert.ok(ring.length > 0);
  assert.ok(ring.every((t) => fields.some((f) => {
    const d = sim.hexDistance(t, sim.tileAt(site, f.centre[0], f.centre[1]));
    return d > f.radius && d <= f.radius + 3;
  })), "Utopia has no zones of its own: all its buried ice rings an ice field");
  assert.equal(site.iceZones.length, 0);
});

// Watney aboard a rover at the outpost's edge, with a tile of buried ice
// beside the outpost, within the radar's reach.
function surveyor() {
  const sim = roverWorld(loadSim);
  const v = addRover(sim);
  const { site } = home(sim);
  const here = sim.vehicleTile(v);
  const spot = site.tiles.find((t) => !sim.buildBlocker(site, "water", t) && sim.hexDistance(t, here) <= sim.SURVEY.radius && sim.hexDistance(t, here) > 0);
  spot.terrain = "regolith";
  site.buried[sim.tileIndex(site, spot)] = 1;
  v.cargo = { water: 20, food: 20, oxygen: 20 };
  assert.equal(sim.act({ kind: "board", vehicle: 0, member: 0 }), null);
  return { sim, v, site, spot };
}

test("a survey needs crew aboard, a parked rover and charge, and takes crew time", () => {
  const { sim, v } = surveyor();
  v.charge = sim.SURVEY.energy - 1;
  assert.equal(sim.act({ kind: "survey", vehicle: 0 }), "Not enough charge");
  v.charge = 50;
  assert.equal(sim.act({ kind: "leave", vehicle: 0, member: 0 }), null);
  assert.equal(sim.act({ kind: "survey", vehicle: 0 }), "Needs crew aboard to run the radar");
  assert.equal(sim.act({ kind: "board", vehicle: 0, member: 0 }), null);
  assert.equal(sim.act({ kind: "survey", vehicle: 0 }), null);
  assert.equal(v.charge, 50 - sim.SURVEY.energy);
  assert.equal(sim.act({ kind: "survey", vehicle: 0 }), "Already surveying");
  let n = 0;
  while (v.survey) { steps(sim, 1); n++; }
  assert.ok(Math.abs(n * sim.SIM_STEP - sim.SURVEY.work) <= sim.SIM_STEP);
  assert.equal(sim.act({ kind: "survey", vehicle: 0 }), "Everything in range is already surveyed");
});

test("a survey maps only discovered ground in range, turns buried ice to ice, and lifts no fog", () => {
  const { sim, v, site, spot } = surveyor();
  const here = sim.vehicleTile(v);
  const fogBefore = [...site.fog];
  assert.equal(sim.act({ kind: "survey", vehicle: 0 }), null);
  const said = [];
  while (v.survey) { sim.updateGame(); said.push(...sim.state.outbox.map((m) => m.text || "")); sim.state.outbox.length = 0; }
  site.tiles.forEach((t, i) => {
    const inRange = sim.hexDistance(t, here) <= sim.SURVEY.radius;
    if (fogBefore[i] === 0) assert.equal(site.fog[i], 0, "still fogged");
    else assert.equal(site.fog[i], inRange ? 2 : 1, `${t.col},${t.row}`);
  });
  assert.equal(spot.terrain, "ice");
  assert.ok(said.some((t) => /radar shows ice under/.test(t)), said.join(" | "));
});

test("an extractor on buried ice gets the ice bonus only once it's surveyed", () => {
  const { sim, v, site, spot } = surveyor();
  assert.ok(buildNow(sim, "water", spot));
  // Nobody was at home, so Watney stepped out to build it; back aboard to survey.
  assert.equal(sim.act({ kind: "board", vehicle: 0, member: 0 }), null);
  const { outpost } = home(sim);
  assert.equal(sim.outputMultiplier(outpost, spot), 1, "unsurveyed: a regolith rate");
  assert.equal(sim.act({ kind: "survey", vehicle: 0 }), null);
  while (v.survey) steps(sim, 1);
  assert.equal(sim.outputMultiplier(outpost, spot), sim.BUILDINGS.water.bonus.ice);
  assert.ok(site);
});

test("a survey's results survive a save and restore", () => {
  const { sim, v } = surveyor();
  assert.equal(sim.act({ kind: "survey", vehicle: 0 }), null);
  steps(sim, 20);
  const json = sim.serialize(sim.state);
  sim.restore(json);
  const site = sim.state.sites[0], v2 = sim.state.vehicles[0];
  assert.ok(v2.survey && v2.survey.work < sim.SURVEY.work, "still under way");
  while (v2.survey) steps(sim, 1);
  const again = JSON.parse(sim.serialize(sim.state)).state.sites[0];
  assert.ok(again.fog.includes("2"));
  assert.equal(again.buried, site.buried.join(""));
  assert.ok(v);
});
