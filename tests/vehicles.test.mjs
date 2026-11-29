// Rovers (js/vehicles.js): a finished Rover becomes a vehicle, drives its
// routes tile by tile on its charge, charges at an outpost or in the sun, and
// stops for what gets in its way. Through the command layer, as the UI does.

import test from "node:test";
import assert from "node:assert/strict";
import { addOutpost, addRover, home, roverWorld, setLocalTime } from "./helpers.mjs";
import { loadSim } from "./load-sim.mjs";

// The Outpost at Acidalia with rovers allowed, no events, plenty in the
// stores, at midday, its starting area cleared to regolith.
function world() {
  const sim = loadSim();
  sim.createState({ ...sim.missionById("the-outpost"), events: null, rovers: true }, 1, "normal");
  const { site, outpost } = home(sim);
  for (const t of site.tiles) if (sim.isDiscovered(site, t) && !t.building) t.terrain = "regolith";
  for (const k of ["materials", "water", "food", "oxygen"]) outpost.resources[k] = 1e4;
  sim.state.credits = 1e4;
  setLocalTime(sim, 0.5);
  sim.refreshFlows(outpost);
  return sim;
}

// The cabin heater draws on the battery too (js/vehicles.js, updateCabin()):
// for tests about driving and charging alone, make it negligible.
function noHeater(sim) {
  sim.ROVER.heat = 1e-9;
}

// A finished Rover at the edge of the outpost, skipping construction. It has
// the Robotic upgrade, so these tests can drive it with nobody aboard.
function rover(sim) {
  const { site } = home(sim);
  const t = site.tiles.find((x) => !sim.buildBlocker(site, "rover", x));
  assert.ok(sim.build(site, "rover", t));
  const v = sim.spawnVehicle(site, t);
  v.autonomous = true;
  return v;
}

// The discovered tile furthest from the rover that it can reach, and the path.
function farTarget(sim, v) {
  const { site } = home(sim);
  let best = null;
  for (const t of site.tiles) {
    if (!sim.isDiscovered(site, t)) continue;
    const plan = sim.planRoute(v, site, t);
    if (!plan.blocker && (!best || plan.path.length > best.plan.path.length)) best = { t, plan };
  }
  return best;
}

const drive = (sim, v, t) => sim.act({ kind: "drive", vehicle: v.id, site: v.site, tile: sim.tileIndex(home(sim).site, t) });
const steps = (sim, n) => { for (let i = 0; i < n; i++) { sim.updateGame(); sim.state.outbox.length = 0; } };

test("a Rover is a building only in missions that allow rovers", () => {
  const sim = loadSim();
  sim.createState(sim.missionById("the-outpost"), 1, "normal");
  assert.equal(sim.buildingUnlocked("rover"), false, "chapter 1 has no rovers");
  assert.equal(sim.buildingUnlocked("weather"), true);
  sim.createState({ ...sim.missionById("the-outpost"), rovers: true }, 1, "normal");
  assert.equal(sim.buildingUnlocked("rover"), true);
});

test("a finished Rover leaves the outpost's buildings and becomes a vehicle on its tile, fully charged", () => {
  const sim = world();
  const { site, outpost } = home(sim);
  const t = site.tiles.find((x) => !sim.buildBlocker(site, "rover", x));
  assert.equal(sim.act({ kind: "build", site: 0, tile: sim.tileIndex(site, t), type: "rover" }), null);
  assert.ok(outpost.tiles.includes(sim.tileIndex(site, t)));
  for (let i = 0; i < 2 * sim.BUILDINGS.rover.work / sim.SIM_STEP && !sim.state.vehicles.length; i++) steps(sim, 1);
  assert.equal(sim.state.vehicles.length, 1);
  const [v] = sim.state.vehicles;
  assert.equal(t.building, null);
  assert.ok(!outpost.tiles.includes(sim.tileIndex(site, t)));
  assert.equal(v.tile, sim.tileIndex(site, t));
  assert.ok(sim.ROVER.battery - v.charge < 0.1, `charge ${v.charge}: full, less a step of heating`);
  assert.equal(sim.vehicleOn(site, t), v);
  assert.equal(sim.buildBlocker(site, "solar", t), "A rover is parked there");
});

test("nothing connects to the outpost through a Rover under construction", () => {
  const sim = world();
  const { site } = home(sim);
  const t = site.tiles.find((x) => !sim.buildBlocker(site, "rover", x) &&
    sim.neighbors(site, x).some((n) => !n.building && sim.isDiscovered(site, n) && sim.neighbors(site, n).every((m) => !m.building)));
  assert.ok(sim.build(site, "rover", t));
  const beyond = sim.neighbors(site, t).find((n) => !n.building && sim.neighbors(site, n).every((m) => !m.building || m === t));
  assert.equal(sim.buildBlocker(site, "solar", beyond), "Must be next to an outpost, or next to a crewed rover");
});

test("driving spends exactly ROVER.energyPerTile on each tile, and takes about the planned time", () => {
  const sim = world();
  noHeater(sim);
  const v = rover(sim);
  const { t, plan } = farTarget(sim, v);
  assert.ok(plan.path.length >= 5, `only ${plan.path.length} tiles`);
  v.priority = "off";   // no charging at the dock, so the arithmetic is the drive alone
  setLocalTime(sim, 0.1);   // night: no sun either
  const before = v.charge;
  assert.equal(drive(sim, v, t), null);
  assert.equal(sim.state.log.at(-1).kind, "drive");
  let n = 0;
  while (v.route) { steps(sim, 1); n++; }
  assert.equal(v.tile, sim.tileIndex(home(sim).site, t));
  assert.ok(Math.abs(before - v.charge - plan.path.length * sim.ROVER.energyPerTile) < 1e-6);
  assert.ok(Math.abs(n * sim.SIM_STEP - plan.seconds) <= sim.SIM_STEP, `${n * sim.SIM_STEP} s for a planned ${plan.seconds} s`);
});

test("a drive is refused, with the reason, when the charge won't cover it, and charge never goes below zero", () => {
  const sim = world();
  noHeater(sim);
  const v = rover(sim);
  const { t, plan } = farTarget(sim, v);
  v.charge = plan.energy - 0.5;
  const reason = drive(sim, v, t);
  assert.match(reason, /^Not enough charge for the trip: \d+% needed, \d+% stored$/);
  assert.equal(v.route, null);
  assert.equal(sim.state.log.length, 0, "a refusal isn't logged");
  v.charge = plan.energy;
  setLocalTime(sim, 0.1);
  v.priority = "off";
  assert.equal(drive(sim, v, t), null);
  while (v.route) steps(sim, 1);
  assert.ok(v.charge >= 0 && v.charge < 1e-6, `${v.charge}`);
});

test("routes are refused onto rock, buildings, unexplored ground and the rover's own tile", () => {
  const sim = world();
  const v = rover(sim);
  const { site } = home(sim);
  const here = site.tiles[v.tile];
  assert.equal(sim.routeBlocker(v, site, here), "Already there");
  const building = site.tiles.find((t) => t.building);
  assert.equal(sim.routeBlocker(v, site, building), "A rover can't drive into a building");
  const fog = site.tiles.find((t) => !sim.isDiscovered(site, t));
  assert.equal(sim.routeBlocker(v, site, fog), "A robotic rover can't drive into unexplored ground", "nobody aboard");
  const { t } = farTarget(sim, v);
  t.terrain = "rocky";
  assert.equal(sim.routeBlocker(v, site, t), "Boulders: a rover can't cross rocky ground");
});

test("docked at an outpost, a rover charges from its power by its priority; away, from the sun", () => {
  const sim = world();
  noHeater(sim);
  const v = rover(sim);
  const { site, outpost } = home(sim);
  assert.equal(sim.dockOf(v), outpost);
  v.charge = 10;
  v.priority = "off";
  const idle = sim.computeFlows(outpost).rates.power;
  v.priority = "normal";
  sim.refreshFlows(outpost);
  assert.equal(v.level, 1);
  assert.ok(Math.abs(idle - outpost.rates.power - sim.ROVER.chargeRate) < 1e-9, "it draws chargeRate from the outpost");
  steps(sim, 1);
  assert.ok(Math.abs(v.charge - (10 + sim.ROVER.chargeRate * sim.SIM_STEP)) < 1e-6);
  assert.equal(sim.act({ kind: "vehicle-priority", vehicle: v.id, to: "off" }), null);
  assert.equal(v.level, 0);
  const off = v.charge;
  steps(sim, 1);
  assert.ok(Math.abs(v.charge - off) < 1e-6, "switched off, it doesn't charge");

  // Drive it away from the outpost, then charge in the sun.
  v.priority = "normal";
  const { t } = farTarget(sim, v);
  assert.equal(drive(sim, v, t), null);
  while (v.route) steps(sim, 1);
  assert.equal(sim.dockOf(v), null, "parked away from every building");
  setLocalTime(sim, 0.5);
  const noon = v.charge;
  steps(sim, 1);
  assert.ok(Math.abs(v.charge - (noon + sim.ROVER.solarCharge * sim.daylight(sim.localSolTime(site)) * sim.SIM_STEP)) < 1e-6);
  setLocalTime(sim, 0.05);
  const night = v.charge;
  steps(sim, 1);
  assert.ok(Math.abs(v.charge - night) < 1e-6, "no sun at night");
});

test("a building placed across the route stops the rover before it; the tile it's driving into can't be built on", () => {
  const sim = world();
  const v = rover(sim);
  const { site } = home(sim);
  const { t, plan } = farTarget(sim, v);
  assert.equal(drive(sim, v, t), null);
  steps(sim, 2);
  const entering = site.tiles[v.route.path[0]];
  assert.equal(sim.buildBlocker(site, "solar", entering), "A rover is parked there");
  // Block a tile further along the way: a building next to the outpost, if one is on the route.
  const later = v.route.path.slice(2).map((i) => site.tiles[i]).find((x) => !sim.buildBlocker(site, "solar", x));
  if (!later) return;   // the route runs away from the outpost straight off: nothing to block
  assert.ok(sim.build(site, "solar", later));
  const before = sim.tileIndex(site, later);
  let stopped = false;
  for (let i = 0; i < 400 && v.route; i++) {
    sim.updateGame();
    if (sim.state.outbox.some((m) => /in the rover's way/.test(m.text || ""))) stopped = true;
    sim.state.outbox.length = 0;
  }
  assert.ok(stopped, "said why it stopped");
  assert.equal(v.route, null);
  assert.ok(sim.neighbors(site, site.tiles[v.tile]).some((n) => sim.tileIndex(site, n) === before), "stopped next to it");
  assert.ok(plan.path.length > 0);
});

test("stop halts the rover at the next tile", () => {
  const sim = world();
  const v = rover(sim);
  const { t } = farTarget(sim, v);
  assert.equal(drive(sim, v, t), null);
  steps(sim, 3);
  const next = v.route.path[0];
  assert.equal(sim.act({ kind: "stop", vehicle: v.id }), null);
  while (v.route) steps(sim, 1);
  assert.equal(v.tile, next);
  assert.equal(sim.act({ kind: "stop", vehicle: v.id }), "Not driving");
  assert.equal(sim.act({ kind: "stop", vehicle: 9 }), "No such rover");
});

test("a save mid-drive restores and carries on exactly as if it never stopped", () => {
  const run = (saveAt) => {
    const sim = world();
    const v = rover(sim);
    v.charge = 20;
    const { t } = farTarget(sim, v);
    assert.equal(drive(sim, v, t), null);
    for (let i = 0; i < 60; i++) {
      if (i === saveAt) sim.restore(sim.serialize(sim.state));
      steps(sim, 1);
    }
    // What the mission sets is rebuilt from its id on restore, so this test's
    // own mission changes (no events, rovers allowed) don't survive it: leave
    // them out. Everything play changes is compared.
    const { mission, events, specs, climate, outbox, ...played } = sim.state;
    return sim.canonicalJson(played);
  };
  assert.equal(run(17), run(-1));
});

test("a robotic rover delivers only what it brings: cargo loaded at a dock and unloaded there again isn't a delivery", () => {
  const sim = roverWorld(loadSim);
  const v = addRover(sim);
  v.robotic = true;   // as if its last drive had nobody aboard
  const move = (kind, amount) => sim.act({ kind, vehicle: v.id, resource: "water", amount });
  for (let i = 0; i < 3; i++) {
    assert.equal(move("load", 100), null);
    assert.equal(move("unload", 100), null);
  }
  assert.equal(sim.state.stats.delivered, 0, "shuffled at home");
  // Loaded at home and unloaded at a camp: delivered.
  assert.equal(move("load", 100), null);
  const camp = addOutpost(sim, [[50, 10, "solar"]]);
  const site = sim.state.sites[camp.site];
  const beside = sim.tileAt(site, 51, 10);
  beside.terrain = "regolith";
  v.tile = sim.tileIndex(site, beside);
  assert.equal(sim.dockOf(v), camp);
  assert.equal(move("unload", 60), null);
  assert.equal(sim.state.stats.delivered, 60);
  // What it picks up at the camp and puts back there isn't, but the rest of home's is.
  assert.equal(move("load", 50), null);
  assert.equal(move("unload", 90), null);
  assert.equal(sim.state.stats.delivered, 100);
});

test("cargo a robotic rover carries back and forth between two outposts counts as delivered once", () => {
  const sim = roverWorld(loadSim);
  const v = addRover(sim);
  v.robotic = true;
  const homeTile = v.tile;
  const camp = addOutpost(sim, [[50, 10, "solar"]]);
  const site = sim.state.sites[camp.site];
  const beside = sim.tileAt(site, 51, 10);
  beside.terrain = "regolith";
  const at = (where) => { v.tile = where === "camp" ? sim.tileIndex(site, beside) : homeTile; };
  const move = (kind, amount) => sim.act({ kind, vehicle: v.id, resource: "water", amount });
  // The same 100 units, shuttled from home to the camp and back, eight times.
  at("home"); assert.equal(move("load", 100), null);
  for (let leg = 0; leg < 8; leg++) {
    at(leg % 2 ? "home" : "camp");
    assert.equal(move("unload", 100), null);
    assert.equal(sim.state.stats.delivered, 100, `leg ${leg}: 100 delivered, not ${100 * (leg + 1)}`);
    assert.equal(move("load", 100), null);
    assert.equal(sim.state.stats.delivered, 0, "taken away again");
  }
  // The 100 aboard, at home, delivered to the camp at last: it counts once,
  // and stays counted after the crew drink it.
  at("camp"); assert.equal(move("unload", 100), null);
  assert.equal(sim.state.stats.delivered, 100);
  camp.resources.water = 0;
  assert.equal(sim.state.stats.delivered, 100);
});

test("two rovers bound for the same tile never end up on it together, whichever has the lower id", () => {
  for (const first of [0, 1]) {
    const sim = roverWorld(loadSim, { open: true });
    const a = addRover(sim), b = addRover(sim);
    const { site } = home(sim);
    const far = first === 0 ? b : a, close = first === 0 ? a : b;   // `close` gets there first
    const T = site.tiles.find((x) => sim.isDiscovered(site, x) && !x.building && sim.hexDistance(x, sim.vehicleTile(far)) >= 5 && !sim.routeBlocker(far, site, x));
    close.tile = sim.tileIndex(site, sim.neighbors(site, T).find((n) => !n.building && sim.isDiscovered(site, n) && sim.hexDistance(n, sim.vehicleTile(far)) > 2));
    const ti = sim.tileIndex(site, T);
    assert.equal(sim.act({ kind: "drive", vehicle: far.id, site: 0, tile: ti }), null);
    assert.equal(sim.act({ kind: "drive", vehicle: close.id, site: 0, tile: ti }), null);
    for (let i = 0; i < 3000 && (a.route || b.route); i++) sim.updateGame();
    assert.equal(close.tile, ti);
    assert.notEqual(far.tile, ti, `rover ${far.id + 1} drove onto rover ${close.id + 1}`);
  }
});
