// Propellant (step 21): the Methane Plant makes methane and LOX from water by
// the net reaction's mass ratio; Propellant Tanks hold them, and boil off
// without power; an Oxygen Plant can feed the LOX store; and a pad's pump
// fills a landed ship's tanks. docs/PHYSICS.md § Claims.

import test from "node:test";
import assert from "node:assert/strict";
import { home, padWorld, finish } from "./helpers.mjs";
import { loadSim } from "./load-sim.mjs";

const steps = (sim, n) => { for (let i = 0; i < n; i++) { sim.updateGame(); sim.state.outbox.length = 0; } };

// A pad world with a building of `type` built and finished where the rules
// allow it, at the home outpost.
function place(sim, type) {
  const { site, outpost } = home(sim);
  const t = site.tiles.find((x) => !x.building && !sim.vehicleOn(site, x) && sim.isDiscovered(site, x) && !sim.buildBlocker(site, type, x));
  assert.ok(t, `room for a ${type}`);
  assert.ok(sim.build(site, type, t));
  finish(t);
  sim.refreshFlows(outpost);
  return t;
}

// Plenty of power, so nothing is short unless a test makes it so.
function powered(sim) {
  const { outpost } = home(sim);
  for (let i = 0; i < 3; i++) place(sim, "nuclear");
  place(sim, "battery");
  outpost.resources.power = outpost.powerCapacity;
  sim.refreshFlows(outpost);
}

test("the Methane Plant follows 2 H2O + CO2 -> CH4 + 2 O2 by mass: 2.25 water in and 4 LOX out per methane", () => {
  const sim = loadSim();
  const b = sim.BUILDINGS.methane;
  // Molar masses: H2O 18, CO2 44, CH4 16, O2 32 (g/mol).
  const water = 2 * 18, co2 = 44, ch4 = 16, o2 = 2 * 32;
  assert.equal(water + co2, ch4 + o2, "the reaction balances by mass");
  const waterMass = b.consumes.water * sim.MASS.water;
  assert.ok(Math.abs(waterMass / b.produces.methane - water / ch4) < 1e-12, "2.25 water a methane");
  assert.ok(Math.abs(b.produces.lox / b.produces.methane - o2 / ch4) < 1e-12, "4 LOX a methane");
  // Mass in, with the CO2 drawn from the air, equals mass out.
  const co2Mass = b.produces.methane * (co2 / ch4);
  assert.ok(Math.abs(waterMass + co2Mass - (b.produces.methane + b.produces.lox)) < 1e-9);
});

test("propellant is kept only in Propellant Tanks, up to what they hold", () => {
  const { sim } = padWorld(loadSim);
  const { outpost } = home(sim);
  powered(sim);
  const plant = place(sim, "methane");
  steps(sim, 200);
  assert.ok(plant.building.level > 0.99, "the plant runs");
  assert.equal(outpost.resources.methane, 0, "no tank: nothing kept");
  assert.equal(outpost.resources.lox, 0);
  place(sim, "tank");
  assert.equal(outpost.tankCapacity.methane, sim.BUILDINGS.tank.propellant.methane);
  steps(sim, 100);
  const made = 100 * sim.SIM_STEP * sim.BUILDINGS.methane.produces.methane;
  assert.ok(Math.abs(outpost.resources.methane - made) < 1e-6, `made ${outpost.resources.methane}, expected ${made}`);
  steps(sim, 20000);
  assert.equal(outpost.resources.methane, outpost.tankCapacity.methane, "full, and no fuller");
  assert.equal(outpost.resources.lox, outpost.tankCapacity.lox);
});

test("tanks boil off only without power", () => {
  const { sim } = padWorld(loadSim);
  const { outpost } = home(sim);
  powered(sim);
  const tank = place(sim, "tank");
  outpost.resources.methane = 400;
  sim.refreshFlows(outpost);
  steps(sim, 100);
  assert.equal(outpost.resources.methane, 400, "cold: nothing lost");
  tank.building.priority = "off";
  sim.refreshFlows(outpost);
  steps(sim, 100);
  assert.ok(outpost.resources.methane < 400, "warm: it boils off");
  const expected = 400 * (1 - sim.BOILOFF_RATE * sim.SIM_STEP) ** 100;
  assert.ok(Math.abs(outpost.resources.methane - expected) < 1e-6);
});

test("an Oxygen Plant switched to propellant makes LOX instead of breathing oxygen", () => {
  const { sim } = padWorld(loadSim);
  const { site, outpost } = home(sim);
  powered(sim);
  place(sim, "tank");
  const moxie = place(sim, "moxie");
  const before = sim.computeFlows(outpost).prod;
  const at = { site: 0, tile: sim.tileIndex(site, moxie) };
  assert.equal(sim.act({ kind: "output", ...at, to: "lox" }), null);
  const after = sim.computeFlows(outpost).prod;
  const made = sim.BUILDINGS.moxie.produces.oxygen;
  assert.ok(Math.abs(before.oxygen - after.oxygen - made) < 1e-9, "its oxygen no longer goes to the air");
  assert.ok(Math.abs((after.lox || 0) - (before.lox || 0) - made * sim.MOXIE_LOX) < 1e-9, "it goes to the LOX store");
  assert.equal(sim.act({ kind: "output", ...at, to: "lox" }), "Already set");
  assert.equal(sim.act({ kind: "output", ...at, to: "methane" }), "It can't make that");
  assert.equal(sim.act({ kind: "output", ...at, to: "oxygen" }), null);
  assert.equal(moxie.building.output, undefined, "back to air");
});

test("the Oxygen Plant's propellant setting comes only with pads", () => {
  const sim = loadSim();
  sim.createState({ ...sim.missionById("the-outpost"), events: null }, 1, "normal");
  const { site } = home(sim);
  const t = site.tiles.find((x) => x.building && x.building.type === "habitat");
  t.building.type = "moxie";
  assert.equal(sim.outputBlocker(site, t, "lox"), "Not available in this mission");
});

// A powered pad world with a tank of propellant and a landed ship.
function shipReady() {
  const w = padWorld(loadSim);
  const { sim, site, outpost, spot } = w;
  assert.ok(sim.build(site, "pad", spot));   // first, before anything else takes the tiles round it
  finish(spot);
  powered(sim);
  for (let i = 0; i < 4; i++) place(sim, "tank");
  outpost.resources.methane = 1000;
  outpost.resources.lox = 3500;
  sim.refreshFlows(outpost);
  const ship = sim.scheduleDelivery({ cargo: {} }, 1);
  steps(sim, Math.round(1 / sim.SIM_STEP));
  assert.equal(ship.status, "landed");
  return { ...w, ship };
}

const total = (sim, outpost, ship) => outpost.resources.methane + outpost.resources.lox + ship.tanks.methane + ship.tanks.lox;

test("pumping moves propellant into a ship's tanks, conserving it", () => {
  const { sim, outpost, ship } = shipReady();
  const startTanks = { ...ship.tanks };
  steps(sim, 50);
  assert.equal(ship.tanks.methane, startTanks.methane, "nothing until the pump is on");
  assert.equal(sim.act({ kind: "fuel", ship: ship.id, on: true }), null);
  // Boil-off is zero with the tanks cold, so the total holds exactly.
  const before = total(sim, outpost, ship);
  steps(sim, 100);
  const pumped = 100 * sim.SIM_STEP;
  assert.ok(Math.abs(ship.tanks.methane - startTanks.methane - sim.PUMP.methane * pumped) < 1e-6);
  assert.ok(Math.abs(ship.tanks.lox - startTanks.lox - sim.PUMP.lox * pumped) < 1e-6);
  assert.ok(Math.abs(total(sim, outpost, ship) - before) < 1e-6, "conserved");
});

test("pumping stops at the ship's tank capacity, and when the stores run dry", () => {
  const { sim, outpost, ship } = shipReady();
  sim.act({ kind: "fuel", ship: ship.id, on: true });
  steps(sim, 20000);
  const cap = sim.SHIPS.cargo.tankCap;
  assert.ok(ship.tanks.methane <= cap.methane + 1e-9);
  assert.ok(ship.tanks.lox <= cap.lox + 1e-9);
  assert.ok(outpost.resources.methane >= 0 && outpost.resources.lox >= 0);
  // 1 000 methane plus the landing's 5% is less than 1 500: the stores ran dry first.
  assert.ok(outpost.resources.methane < 1e-6);
  assert.ok(Math.abs(ship.tanks.methane - (1000 + cap.methane * sim.ARRIVAL_PROPELLANT)) < 1e-6);
});

test("the pumps need a working Control Center", () => {
  const { sim, outpost, control, ship } = shipReady();
  sim.act({ kind: "fuel", ship: ship.id, on: true });
  control.building.priority = "off";
  sim.refreshFlows(outpost);
  sim.refreshFlows(outpost);   // landingControl() reads the level the last refresh set
  const before = ship.tanks.methane;
  steps(sim, 50);
  assert.equal(ship.tanks.methane, before);
  assert.equal(sim.fuelBlocker(ship, true), "The pumps need a working Control Center");
});

test("propellant unloads only into tanks with room", () => {
  const { sim, outpost, ship } = shipReady();
  ship.cargo.methane = 400;
  outpost.resources.methane = outpost.tankCapacity.methane - 100;
  assert.match(sim.shipCargoBlocker(ship, "unload", "methane", 200), /^The Propellant Tanks are full: room for 100 more/);
  assert.equal(sim.shipCargoBlocker(ship, "unload", "methane", 100), null);
  outpost.tankCapacity = { methane: 0, lox: 0 };
  assert.equal(sim.shipCargoBlocker(ship, "unload", "methane", 10), "No Propellant Tank here to keep it in");
});

test("a docked rover's hold takes what the tanks can't, and the pump draws on it", () => {
  const { sim, outpost, ship } = shipReady();
  const { site } = home(sim);
  // A rover docked at the outpost, empty.
  const t = site.tiles.find((x) => !x.building && !sim.vehicleOn(site, x) && sim.isDiscovered(site, x) && !sim.buildBlocker(site, "rover", x));
  assert.ok(sim.build(site, "rover", t));
  const v = sim.spawnVehicle(site, t);
  assert.equal(sim.dockOf(v), outpost);
  // Overflow: the tanks are full, so a step's production beyond them goes aboard.
  assert.equal(sim.overflowToRovers(outpost, "methane", 30), 30);
  assert.equal(v.cargo.methane, 30);
  // Pumping: the tanks empty, the rover's methane is drawn on, and nothing is lost.
  outpost.resources.methane = 0;
  outpost.resources.lox = 0;
  v.cargo.lox = 100;
  sim.refreshFlows(outpost);
  assert.equal(sim.act({ kind: "fuel", ship: ship.id, on: true }), null);
  const before = ship.tanks.methane + ship.tanks.lox + v.cargo.methane + v.cargo.lox;
  const shipBefore = ship.tanks.methane;
  steps(sim, 20);
  assert.ok(ship.tanks.methane > shipBefore, "pumping");
  assert.ok(v.cargo.methane < 30, "drawn from the rover");
  const after = ship.tanks.methane + ship.tanks.lox + v.cargo.methane + v.cargo.lox +
    outpost.resources.methane + outpost.resources.lox;
  assert.ok(Math.abs(after - before) < 1e-6, `conserved: ${before} → ${after}`);
});

test("a Methane Plant with no tanks fills a docked rover, then wastes the rest", () => {
  const { sim } = padWorld(loadSim);
  const { site, outpost } = home(sim);
  powered(sim);
  place(sim, "methane");
  const t = site.tiles.find((x) => !x.building && !sim.vehicleOn(site, x) && sim.isDiscovered(site, x) && !sim.buildBlocker(site, "rover", x));
  assert.ok(sim.build(site, "rover", t));
  const v = sim.spawnVehicle(site, t);
  v.cargo = {};
  steps(sim, 100);
  assert.equal(outpost.resources.methane, 0, "no tank");
  assert.ok(Math.abs(v.cargo.methane - 100 * sim.SIM_STEP * sim.BUILDINGS.methane.produces.methane) < 1e-6, "aboard instead");
  steps(sim, 20000);
  assert.ok(sim.holdFree(v) < 1e-6, "the hold fills, and the rest is lost");
  assert.equal(outpost.resources.methane, 0);
});
