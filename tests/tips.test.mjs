// Watney's tips (TIPS in js/data.js): each fires in the situation it's about,
// and checking them never changes the simulation.

import test from "node:test";
import assert from "node:assert/strict";
import { buildNow, home, addRover, addOutpost, moveTo } from "./helpers.mjs";
import { loadSim, snapshot } from "./load-sim.mjs";
import { play } from "./bot.mjs";
import { STRATEGIES } from "./strategies.mjs";

// The Outpost at midday, events off, with plenty of everything.
function calm() {
  const sim = loadSim();
  sim.createState({ ...sim.missionById("the-outpost"), events: null }, 1, "normal");
  const { state } = sim;
  for (const k of Object.keys(state.outposts[0].resources)) state.outposts[0].resources[k] = 1000;
  state.credits = 1000;
  state.time = 0.5 * sim.SOL_SECONDS;
  sim.refreshFlows(home(sim).outpost);
  return sim;
}
const tip = (sim, id) => sim.TIPS.find((t) => t.id === id);
const fires = (sim, id) => tip(sim, id).when(sim.state, home(sim).outpost);
const first = (sim, type) => home(sim).site.tiles.find((t) => t.building && t.building.type === type);

test("every tip has an id, a check and a text, and the ids are unique", () => {
  const { TIPS } = loadSim();
  const ids = TIPS.map((t) => t.id);
  assert.equal(new Set(ids).size, ids.length);
  for (const t of TIPS) assert.ok(t.id && typeof t.when === "function" && t.text, t.id);
});

// A rover at the outpost's edge: the mission is let have one.
function withRover(sim) {
  sim.state.mission = { ...sim.state.mission, rovers: true };
  return addRover(sim);
}
// The rover moved, as if driven, to a discovered tile `steps` or more from every building.
function parkAway(sim, v, steps) {
  const { site } = home(sim);
  const t = site.tiles.find((x) => sim.isDiscovered(site, x) && !x.building &&
    sim.buildings(home(sim).outpost).every((b) => sim.hexDistance(b, x) >= steps));
  t.terrain = "regolith";
  v.tile = sim.tileIndex(site, t);
  return t;
}

const cases = {
  roverLowCharge: (sim) => {
    const v = withRover(sim);
    v.cargo = { water: 50, food: 50, oxygen: 50 };
    assert.equal(sim.act({ kind: "board", vehicle: 0, member: 0 }), null);
    const t = parkAway(sim, v, 4);
    v.charge = 1;
    return t;
  },
  packSupplies: (sim) => {
    const v = withRover(sim);
    v.cargo = { water: 6, food: 5, oxygen: 10 };   // the least it may board with: 20 s, under the tip's 40
    assert.equal(sim.act({ kind: "board", vehicle: 0, member: 0 }), null);
    return sim.vehicleTile(v);
  },
  crewHomeAboard: (sim) => {
    sim.state.mission = { ...sim.state.mission, objectives: [{ type: "crewHome" }] };
    const v = withRover(sim);
    v.cargo = { water: 50, food: 50, oxygen: 50 };
    assert.equal(sim.act({ kind: "board", vehicle: 0, member: 0 }), null);
    return sim.vehicleTile(v);
  },
  crewAboardDocked: (sim) => {
    sim.state.mission = { ...sim.state.mission, objectives: [{ type: "outposts", value: 2, crewed: true }] };
    const v = withRover(sim);
    v.cargo = { water: 50, food: 50, oxygen: 50 };
    for (const m of [...sim.crewAt(home(sim).outpost)]) assert.equal(sim.act({ kind: "board", vehicle: 0, member: m.arrival }), null);
    return sim.vehicleTile(v);
  },
  roverBoxedIn: (sim) => {
    const v = withRover(sim);
    const { site } = home(sim);
    for (const n of sim.neighbors(site, sim.vehicleTile(v))) if (!n.building) n.terrain = "rocky";
    return sim.vehicleTile(v);
  },
  propellantFull: (sim) => {
    const { site, outpost } = home(sim);
    sim.state.mission = { ...sim.state.mission, pads: true };
    const t = sim.tilesNearOutpost(outpost, 1).find((x) => !x.building && !sim.buildBlocker(site, "methane", x));
    sim.build(site, "methane", t);
    t.building.construct = 0;
    delete t.building.queued.construct;
    outpost.resources.power = outpost.powerCapacity;
    outpost.resources.water = 1000;
    outpost.resources.methane = 0;   // no tanks: nothing can be kept
    outpost.resources.lox = 0;
    sim.refreshFlows(outpost);
    return t;
  },
  hopTime: (sim) => {
    // Acidalia and Arcadia, about 140° apart: never the same time of day.
    sim.createState({ ...sim.missionById("the-outpost"), sites: ["acidalia", "arcadia"], events: null }, 1, "normal");
    const site = sim.state.sites[1], pad = sim.tileAt(site, 20, 20);
    sim.state.ships.push({ id: 0, kind: "cargo", site: 1, pad: sim.tileIndex(site, pad), cargo: {}, crew: 0, credits: 0,
      tanks: { methane: 0, lox: 0 }, status: "landed", eta: 0, landedAt: sim.state.tick, label: "ship", rovers: [], from: 0, pioneer: true });
    return pad;
  },
  boilOff: (sim) => {
    const { site, outpost } = home(sim);
    sim.state.mission = { ...sim.state.mission, pads: true };
    const t = sim.tilesNearOutpost(outpost, 1).find((x) => !x.building && !sim.buildBlocker(site, "tank", x));
    sim.build(site, "tank", t);
    t.building.construct = 0;
    delete t.building.queued.construct;
    t.building.priority = "off";
    outpost.resources.methane = 100;
    sim.refreshFlows(outpost);
    return t;
  },
  retiredWaiting: (sim) => {
    sim.state.crewMembers[0].retired = true;
  },
  padBlocked: (sim) => {
    sim.state.ships.push({ id: 0, kind: "cargo", site: 0, pad: null, cargo: {}, crew: 0, credits: 0, tanks: { methane: 0, lox: 0 },
      status: "orbit", eta: sim.state.tick + 100, landedAt: null, label: "supply ship" });
  },
  nightPower: (sim) => { sim.state.time = 0.1 * sim.SOL_SECONDS; home(sim).outpost.resources.power = 30; sim.refreshFlows(home(sim).outpost); },
  iceNearby: (sim) => {
    const [ice] = sim.tilesNearOutpost(home(sim).outpost, 2).filter((t) => t.terrain !== "ice");
    ice.terrain = "ice";
    return ice;
  },
  flareShield: (sim) => { sim.addEffect("flare", "flare", 20, null); home(sim).outpost.radiation = 60; },
  stormForecast: (sim) => {
    const { site, outpost } = home(sim);
    buildNow(sim, "weather", site.tiles.find((t) => !sim.buildBlocker(site, "weather", t)));
    sim.refreshFlows(outpost);
    site.nextEventIn = 10;
    site.nextEvent = "dust";
    outpost.resources.power = 50;
  },
  dustyPanels: (sim) => { const t = first(sim, "solar"); t.building.dust = 0.4; return t; },
  noBed: (sim) => { while (sim.state.crew < home(sim).outpost.crewCapacity) sim.addCrewMember(home(sim).outpost); sim.state.nextArrivalSol = sim.state.sol + 1; },
  highDose: (sim) => { sim.state.crewMembers[0].dose = 0.6 * sim.DOSE_LIMIT; },
  repairWaiting: (sim) => { const t = first(sim, "lab"); sim.startJob(t, "repair", 10); return t; },
  jobsPiling: (sim) => { home(sim).outpost.jobsWaiting = 3; },
  noMine: (sim) => { home(sim).outpost.resources.materials = 10; },
  greenhouseCold: (sim) => {
    const t = home(sim).site.tiles.find((x) => !sim.buildBlocker(home(sim).site, "greenhouse", x));
    buildNow(sim, "greenhouse", t);
    t.building.tempK = sim.FROST_K + 5;
    return t;
  },
  habitatCooling: (sim) => {
    const t = first(sim, "habitat");
    t.building.tempK = sim.SETPOINT_K - 6;
    sim.state.crewMembers[0].bed = sim.tileId(home(sim).site, t);
    return t;
  },
};

test("every tip has a test case", () => {
  assert.deepEqual([...loadSim().TIPS.map((t) => t.id)].sort(), Object.keys(cases).sort());
});

for (const [id, arrange] of Object.entries(cases)) {
  test(`the ${id} tip fires when it should, and not before`, () => {
    const sim = calm();
    // Clear the ground for tips about the map, so the "before" is clean.
    if (id === "iceNearby") for (const t of sim.tilesNearOutpost(home(sim).outpost, 2)) if (t.terrain === "ice") t.terrain = "regolith";
    assert.ok(!fires(sim, id), "fired before the situation was set up");
    const expectedTile = arrange(sim);
    const hit = fires(sim, id);
    assert.ok(hit, "didn't fire");
    if (expectedTile) assert.equal(hit, expectedTile, "pointed at the wrong tile");
    const t = tip(sim, id);
    const text = typeof t.text === "function" ? t.text(hit === true ? null : hit) : t.text;
    assert.ok(typeof text === "string" && text.length > 20);
  });
}

test("the priority advice is left out where priorities are turned off", () => {
  const sim = loadSim();
  sim.createState(sim.missionById("first-night"), 1101, "normal");
  const text = tip(sim, "nightPower").text(null);
  assert.ok(!/priority|Low/.test(text), text);
});

test("checking every tip, every step, changes nothing in the simulation", () => {
  const args = { mission: "the-outpost", seed: 3, moves: STRATEGIES["the-outpost"].win, maxTicks: 6000 };
  const plain = play(args).state;
  const checked = play({ ...args, afterStep: (sim) => { for (const t of sim.TIPS) t.when(sim.state, home(sim).outpost); } }).state;
  const strip = (s) => snapshot({ ...s, mission: s.mission.id });
  assert.equal(strip(checked), strip(plain));
});

test("the nightPower tip's advice about the Lab slows the drain", () => {
  const sim = calm();
  sim.state.time = 0.9 * sim.SOL_SECONDS;
  home(sim).outpost.resources.power = 30;
  sim.refreshFlows(home(sim).outpost);
  assert.ok(fires(sim, "nightPower"));
  const text = tip(sim, "nightPower").text(null);
  assert.match(text, /switch the Lab off/);
  const lab = first(sim, "lab");
  assert.notEqual(lab.building.priority, "off", "the advice would be moot");
  const before = home(sim).outpost.rates.power;
  assert.ok(sim.setPriority(home(sim).site, lab, "off"));
  sim.refreshFlows(home(sim).outpost);
  assert.ok(home(sim).outpost.rates.power > before + 1, `${before} → ${home(sim).outpost.rates.power}`);
});
