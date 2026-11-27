// Outcrops and samples (step 23): outcrops are laid by their own generator,
// a crewed rover parked beside one takes samples, samples keep the site they
// came from through every move, a Science Lab analyses them, and the station
// buys them with a bonus for variety.

import test from "node:test";
import assert from "node:assert/strict";
import { home, roverWorld, addRover } from "./helpers.mjs";
import { loadSim } from "./load-sim.mjs";

const steps = (sim, n) => { for (let i = 0; i < n; i++) { sim.updateGame(); sim.state.outbox.length = 0; } };

test("each site lays its outcrops from its own generator: the same every time, as many as it says", () => {
  const a = loadSim(), b = loadSim();
  for (const key of Object.keys(a.SITES)) {
    const s1 = a.generateSite(key, 77), s2 = b.generateSite(key, 77);
    assert.equal(s1.outcrops.join(""), s2.outcrops.join(""), key);
    assert.equal(s1.outcrops.filter((x) => x === 1).length, a.SITES[key].outcrops, key);
    // Terrain is the seed's alone: generating it again, outcrops and all, gives the same tiles.
    assert.equal(s1.tiles.map((t) => t.terrain).join(), s2.tiles.map((t) => t.terrain).join());
  }
});

test("only missions with Rovers have outcrops: elsewhere samples can't be analysed", () => {
  const sim = loadSim();
  for (const m of sim.MISSIONS) {
    sim.createState(m, m.seed ?? 1, "normal");
    const n = sim.state.sites.reduce((sum, site) => sum + site.outcrops.filter((x) => x).length, 0);
    if (sim.missionAllows(m, "rover")) assert.ok(n > 0, `${m.id} keeps its outcrops`);
    else assert.equal(n, 0, `${m.id} has none`);
  }
  // Without them, nothing is kept off a tile or sampled there: Long Night starts in sight of four.
  sim.createState(sim.missionById("long-night"), 1, "normal");
  const site = sim.state.sites[0];
  assert.ok(site.tiles.every((t) => !/outcrop/.test(sim.buildBlocker(site, "solar", t) || "")));
});

// A crewed rover parked in the open at home, with an outcrop beside it.
function atOutcrop() {
  const sim = roverWorld(loadSim, { open: true });
  const { site } = home(sim);
  const v = addRover(sim);
  v.cargo = { water: 50, food: 50, oxygen: 50 };
  assert.equal(sim.act({ kind: "board", vehicle: v.id, member: 0 }), null);
  const t = sim.neighbors(site, sim.vehicleTile(v)).find((n) => !n.building && sim.isDiscovered(site, n));
  site.outcrops[sim.tileIndex(site, t)] = 1;
  return { sim, site, v, t };
}

const at = (sim, site, t) => ({ site: 0, tile: sim.tileIndex(site, t) });

test("a crewed rover parked beside an outcrop takes samples from it, once", () => {
  const { sim, site, v, t } = atOutcrop();
  assert.equal(sim.act({ kind: "sample", vehicle: v.id, ...at(sim, site, t) }), null);
  steps(sim, Math.round(sim.SAMPLE.work / sim.SIM_STEP) + 1);
  assert.equal(v.samples[0], sim.SAMPLE.yield);
  assert.equal(site.outcrops[sim.tileIndex(site, t)], 2);
  assert.equal(sim.sampleBlocker(v, site, t), "Already sampled");
});

test("sampling needs crew aboard, a parked rover, and an outcrop beside it", () => {
  const { sim, site, v, t } = atOutcrop();
  const far = site.tiles.find((x) => sim.hexDistance(x, sim.vehicleTile(v)) > 3 && sim.isDiscovered(site, x));
  site.outcrops[sim.tileIndex(site, far)] = 1;
  assert.equal(sim.sampleBlocker(v, site, far), "Park next to the outcrop");
  const bare = sim.neighbors(site, sim.vehicleTile(v)).find((n) => n !== t && !site.outcrops[sim.tileIndex(site, n)]);
  assert.equal(sim.sampleBlocker(v, site, bare), "There's no outcrop there");
  sim.state.crewMembers[0].location = { kind: "outpost", outpost: 0 };
  assert.equal(sim.sampleBlocker(v, site, t), "Needs crew aboard to take samples");
});

test("samples keep their sites through every move, and the station pays more for variety", () => {
  const { sim, v } = atOutcrop();
  const { outpost } = home(sim);
  v.samples = { 0: 10, 3: 5 };
  // Drive home and unload them: all of them, with their sites.
  const { site } = home(sim);
  const dock = site.tiles.find((x) => !x.building && !sim.vehicleOn(site, x) && sim.neighbors(site, x).some((n) => n.building));
  v.tile = sim.tileIndex(site, dock);
  assert.equal(sim.dockOf(v), outpost);
  assert.equal(sim.act({ kind: "unload", vehicle: v.id, resource: "samples", amount: 15 }), null);
  assert.equal(JSON.stringify(outpost.samples), JSON.stringify({ 0: 10, 3: 5 }));
  assert.equal(sim.samplesCount(v.samples), 0);
  assert.equal(sim.cargoBlocker(v, "unload", "samples", 1), "No samples aboard");
  // Sold: 15 × 40 × (1 + 0.5 for the second site) = 900.
  const ship = { samples: { 0: 10, 3: 5 } };
  const credits = sim.state.credits, earned = sim.state.creditsEarned;
  sim.sellSamples(ship);
  assert.equal(sim.state.credits - credits, 15 * sim.SAMPLE_VALUE * (1 + sim.VARIETY_BONUS));
  assert.equal(sim.state.creditsEarned - earned, 900, "it's science");
  assert.equal(sim.samplesCount(ship.samples), 0);
});

test("samples weigh in a rover's hold", () => {
  const { sim, v } = atOutcrop();
  const before = sim.holdFree(v);
  v.samples = { 0: 10 };
  assert.ok(Math.abs(before - sim.holdFree(v) - 10 * sim.SAMPLE.mass) < 1e-9);
});

test("a working Science Lab with Analyse samples on analyses its outpost's samples for credits", () => {
  const sim = roverWorld(loadSim, { open: true });
  const { outpost } = home(sim);
  outpost.samples = { 0: 1 };
  const credits = sim.state.credits;
  sim.analyseSamples(outpost, 1);
  assert.equal(outpost.samples[0], 1, "off by default: nothing analysed");
  const { site } = home(sim);
  for (const t of sim.buildings(outpost).filter((x) => x.building.type === "lab")) {
    assert.equal(sim.act({ kind: "analyse", site: 0, tile: sim.tileIndex(site, t), on: true }), null);
  }
  sim.analyseSamples(outpost, 1);
  const labs = sim.buildings(outpost).filter((t) => t.building.type === "lab").length;
  assert.ok(labs > 0);
  assert.ok(Math.abs(outpost.samples[0] - (1 - labs * sim.LAB_SAMPLES)) < 1e-9);
  assert.ok(Math.abs(sim.state.credits - credits - labs * sim.LAB_SAMPLES * sim.LAB_SAMPLE_CREDITS) < 1e-9);
});

// An outcrop on an empty tile beside the home outpost.
function outcropAtHome() {
  const sim = roverWorld(loadSim, { open: true });
  const { site, outpost } = home(sim);
  const t = site.tiles.find((x) => !x.building && !sim.vehicleOn(site, x) && sim.isDiscovered(site, x) && sim.outpostNear(site, x) === outpost &&
    !sim.buildBlocker(site, "solar", x));
  site.outcrops[sim.tileIndex(site, t)] = 1;
  return { sim, site, outpost, t };
}

test("nothing but a Mine is built over an unsampled outcrop", () => {
  const { sim, site, t } = outcropAtHome();
  assert.equal(sim.buildBlocker(site, "habitat", t), "An outcrop: sample it before building over it, or put a Mine there");
  assert.equal(sim.buildBlocker(site, "solar", t), "An outcrop: sample it before building over it, or put a Mine there");
  assert.equal(sim.buildBlocker(site, "mine", t), null);
  site.outcrops[sim.tileIndex(site, t)] = 2;
  assert.equal(sim.buildBlocker(site, "solar", t), null, "once sampled, it's ordinary ground");
});

test("crew at an outpost beside an outcrop walk out and sample it, into the outpost's store", () => {
  const { sim, site, outpost, t } = outcropAtHome();
  assert.equal(sim.act({ kind: "sample-here", site: 0, tile: sim.tileIndex(site, t) }), null);
  assert.equal(sim.outpostSampleBlocker(site, t), "The crew are already sampling an outcrop");
  // Step until the job's done (the Lab starts analysing the samples straight after).
  for (let i = 0; i < 1000 && outpost.sampling; i++) steps(sim, 1);
  assert.ok(Math.abs(outpost.samples[0] - sim.SAMPLE.yield) < 0.01, `${outpost.samples[0]}`);
  assert.equal(site.outcrops[sim.tileIndex(site, t)], 2);
  assert.equal(outpost.sampling, null);
});

test("an outcrop under a Mine can be sampled from its outpost", () => {
  const { sim, site, outpost, t } = outcropAtHome();
  assert.ok(sim.build(site, "mine", t));
  assert.equal(sim.outpostSampleBlocker(site, t), null);
  assert.equal(sim.outpostSample(site, t), true);
  assert.ok(outpost.sampling);
});

test("sampling from an outpost needs it beside the outcrop, with crew there", () => {
  const { sim, site, outpost, t } = outcropAtHome();
  const far = site.tiles.find((x) => sim.isDiscovered(site, x) && !x.building && !sim.outpostNear(site, x) && !sim.outpostOf(site, x));
  site.outcrops[sim.tileIndex(site, far)] = 1;
  assert.equal(sim.outpostSampleBlocker(site, far), "It has to be next to an outpost");
  for (const m of sim.state.crewMembers) m.location = { kind: "vehicle", vehicle: 0 };
  assert.equal(sim.outpostSampleBlocker(site, t), "Nobody's at the outpost to go out and sample it");
  assert.ok(outpost);
});

test("a Lab analyses a docked rover's samples too, once the outpost's own are gone", () => {
  const { sim, v } = atOutcrop();
  const { site, outpost } = home(sim);
  const dock = site.tiles.find((x) => !x.building && !sim.vehicleOn(site, x) && sim.neighbors(site, x).some((n) => n.building));
  v.tile = sim.tileIndex(site, dock);
  v.samples = { 0: 5 };
  outpost.samples = {};
  assert.equal(sim.sharedSamples(outpost), 5);
  for (const t of sim.buildings(outpost).filter((x) => x.building.type === "lab")) t.building.analyse = true;
  sim.analyseSamples(outpost, 1);
  assert.ok(v.samples[0] < 5, "drawn from the rover");
});

test("the station buys the samples in rovers in a ship's hold too", () => {
  const sim = roverWorld(loadSim, { open: true });
  const v = addRover(sim);
  v.samples = { 2: 4 };
  const ship = { samples: { 0: 6 }, rovers: [v.id] };
  const credits = sim.state.credits;
  sim.sellSamples(ship);
  assert.equal(sim.state.credits - credits, 10 * sim.SAMPLE_VALUE * (1 + sim.VARIETY_BONUS));
  assert.equal(sim.samplesCount(v.samples), 0);
});

test("the Analyse samples switch is a Science Lab's alone", () => {
  const sim = roverWorld(loadSim, { open: true });
  const { site } = home(sim);
  const hab = site.tiles.find((x) => x.building && x.building.type === "habitat");
  assert.equal(sim.analyseBlocker(site, hab, true), "Only a Science Lab analyses samples");
  const lab = site.tiles.find((x) => x.building && x.building.type === "lab");
  assert.equal(sim.analyseBlocker(site, lab, false), "Already off");
});
