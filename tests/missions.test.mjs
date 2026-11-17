// Per-mission rules: building overrides, climate, sunlight, and the shape of
// the home site.

import test from "node:test";
import assert from "node:assert/strict";
import { home, setLocalTime } from "./helpers.mjs";
import { loadSim } from "./load-sim.mjs";

function mission(id) {
  const sim = loadSim();
  const m = sim.missionById(id);
  sim.createState({ ...m, events: null }, m.seed ?? 1, "normal");
  for (const k of Object.keys(home(sim).outpost.resources)) home(sim).outpost.resources[k] = 1000;
  sim.state.credits = 1000;
  setLocalTime(sim, 0.5);
  return sim;
}

test("Thin Air's Habitats make no oxygen and draw no water, but still give beds and shielding", () => {
  const thin = mission("thin-air"), normal = mission("the-outpost");
  const flows = thin.computeFlows(home(thin).outpost), base = normal.computeFlows(home(normal).outpost);
  const habitat = home(thin).site.tiles.find((t) => t.building && t.building.type === "habitat");
  assert.deepEqual({ ...thin.spec("habitat").produces }, {});
  assert.equal(thin.spec("habitat").consumes.water, undefined);
  assert.equal(flows.crewCapacity, base.crewCapacity);
  assert.equal(flows.shielding, base.shielding);
  assert.equal(flows.prod.oxygen || 0, 0);
  assert.equal(habitat.building.level, 1);
});

test("an override changes only its own mission", () => {
  const sim = mission("the-outpost");
  assert.ok(sim.spec("habitat").produces.oxygen > 0);
  assert.ok(sim.BUILDINGS.habitat.produces.oxygen > 0);
});

test("Long Night's outside air is colder than the default, all sol", () => {
  const cold = mission("long-night"), normal = mission("the-outpost");
  for (let i = 0; i < 100; i++) {
    const f = i / 100;
    assert.ok(cold.outsideTempK(f) < normal.outsideTempK(f), `not colder at ${f}`);
  }
  const coldest = Math.min(...[...Array(1000).keys()].map((i) => cold.outsideTempK(i / 1000)));
  assert.ok(Math.abs(coldest - cold.missionById("long-night").climate.min) < 0.05, `coldest ${coldest} K`);
});

test("Long Night's sunlight multiplier scales Solar Array output", () => {
  const cold = mission("long-night"), normal = mission("the-outpost");
  const solar = (sim) => sim.outputMultiplier(home(sim).outpost, home(sim).site.tiles.find((t) => t.building && t.building.type === "solar"));
  assert.ok(Math.abs(solar(cold) - solar(normal) * cold.missionById("long-night").sunlight) < 1e-9);
});

test("every heater can still hold its setpoint on the coldest night of every mission", () => {
  const sim = loadSim();
  for (const m of sim.MISSIONS) {
    sim.createState(m, m.seed ?? 1, "normal");
    const coldest = sim.climateOf(sim.homeSite()).min;
    for (const key of sim.BUILD_ORDER) {
      const b = sim.spec(key);
      if (!b.heat) continue;
      const need = sim.heatLoss(b) * (sim.SETPOINT_K - coldest);
      assert.ok(need < b.heat, `${m.id}: a ${b.name} needs ${need.toFixed(3)} of its ${b.heat} at ${coldest} K`);
    }
  }
});

// A mission at the given sites, with extra fields, and no events.
function at(sites, fields, seed = 7) {
  const sim = loadSim();
  sim.createState({ ...sim.missionById("the-outpost"), map: null, events: null, sites, startArea: undefined, ...fields }, seed, "normal");
  return sim;
}
const terrainOf = (site) => site.tiles.map((t) => t.terrain).join(",");

test("a mission's terrain weights change its home site's base layer, and only that site's", () => {
  // Oxia Planum has no ice-field features, so with ice weighted 0 it has no ice at all.
  const sim = at(["oxia-planum", "chryse"], { terrain: { ice: 0 } });
  const [oxia, chryse] = sim.state.sites;
  assert.ok(sim.generateSite("oxia-planum", 7).tiles.some((t) => t.terrain === "ice"), "the site has ice of its own");
  assert.ok(!oxia.tiles.some((t) => t.terrain === "ice"));
  assert.equal(terrainOf(chryse), terrainOf(sim.generateSite("chryse", 7)), "the other site is as generated");
});

test("a mission's features are laid where it says, after the site's own", () => {
  const ice = { kind: "ice-field", at: [38, 18], radius: 3 };
  const sim = at(["acidalia"], { features: [ice] });
  const site = sim.state.sites[0];
  assert.equal(site.tiles[18 * site.cols + 38].terrain, "ice", "the field's centre is ice");
  // The same mission seed and features always give the same map.
  assert.equal(terrainOf(site), terrainOf(at(["acidalia"], { features: [ice] }).state.sites[0]));
  assert.notEqual(terrainOf(site), terrainOf(sim.generateSite("acidalia", 7)));
});

test("a mission's startArea makes its starting area bigger", () => {
  const count = (sim) => sim.state.sites[0].fog.reduce((n, f) => n + f, 0);
  const plain = count(at(["acidalia"], {})), big = count(at(["acidalia"], { startArea: { rx: 7, ry: 5.4 } }));
  assert.ok(big > plain * 1.3, `${plain} tiles, then ${big}`);
});

test("a mission's climate overrides its home site's, and no other site's", () => {
  const sim = at(["utopia", "chryse"], { climate: { min: 150 } });
  const [home, other] = sim.state.sites;
  assert.equal(sim.climateOf(home).min, 150);
  assert.equal(sim.climateOf(home).max, sim.SITES.utopia.climate.max, "the rest is the site's");
  assert.deepEqual({ ...sim.climateOf(other) }, { ...sim.OUTSIDE_K, ...sim.SITES.chryse.climate });
});

test("only chapter 3 and the sandbox offer pads and propellant, and only rover missions offer the Rover", () => {
  const sim = loadSim();
  const flight = sim.BUILD_ORDER.filter((k) => sim.BUILDINGS[k].flight);
  assert.deepEqual([...flight], ["control", "pad", "methane", "tank"]);
  for (const m of sim.MISSIONS) {
    const allowed = sim.BUILD_ORDER.filter((k) => sim.missionAllows(m, k));
    for (const k of flight) assert.equal(allowed.includes(k), (m.chapter || 1) >= 3, `${m.id} and the ${k}`);
    assert.equal(allowed.includes("rover"), m.rovers === true || !!(m.buildings && m.buildings.includes("rover")), m.id);
    // What's offered in play is what the mission screen lists.
    sim.createState(m, m.seed ?? 1, "normal");
    assert.deepEqual([...sim.BUILD_ORDER.filter(sim.buildingUnlocked)], [...allowed], m.id);
  }
});
