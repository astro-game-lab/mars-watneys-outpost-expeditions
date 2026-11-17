// Landing Pads, Control Centers and ships (step 20). Only pads and Control
// Centers may stand next to a pad: pads chain into fields round a Control
// Center, and never found an outpost on their own.

import test from "node:test";
import assert from "node:assert/strict";
import { home, roverWorld } from "./helpers.mjs";
import { loadSim } from "./load-sim.mjs";

const free = (sim, site, t) => t && !t.building && !sim.vehicleOn(site, t) && t.terrain !== "impassable";

// The Outpost with pads allowed and plenty in the stores, and a Control
// Center built and finished on the outpost's edge, with a free tile beside it
// that touches no other building: where the first pad goes.
export function padWorld() {
  const sim = roverWorld(loadSim, { open: true, mission: { pads: true } });
  const { site, outpost } = home(sim);
  for (const c of site.tiles) {
    if (!free(sim, site, c) || sim.buildBlocker(site, "control", c)) continue;
    const p = sim.neighbors(site, c).find((n) => free(sim, site, n) &&
      sim.neighbors(site, n).every((m) => m === c || !m.building));
    if (!p) continue;
    assert.ok(sim.build(site, "control", c));
    c.building.construct = 0;
    delete c.building.queued.construct;
    sim.refreshFlows(outpost);
    return { sim, site, outpost, control: c, spot: p };
  }
  throw new Error("no room for a Control Center");
}

const finish = (t) => { t.building.construct = 0; delete t.building.queued.construct; };

test("pads and Control Centers come only with a mission's `pads`", () => {
  const sim = roverWorld(loadSim, { open: true });
  assert.equal(sim.buildingUnlocked("control"), false);
  assert.equal(sim.buildingUnlocked("pad"), false);
  assert.equal(sim.buildingUnlocked("rover"), true);
  const { sim: withPads } = padWorld();
  assert.equal(withPads.buildingUnlocked("pad"), true);
});

test("a pad goes next to a Control Center, joins its outpost, and pads chain", () => {
  const { sim, site, outpost, spot } = padWorld();
  assert.equal(sim.buildBlocker(site, "pad", spot), null);
  assert.ok(sim.build(site, "pad", spot));
  assert.equal(sim.outpostOf(site, spot), outpost);
  // A second pad beside the first, touching nothing else, chains on.
  const next = sim.neighbors(site, spot).find((n) => free(sim, site, n) &&
    sim.neighbors(site, n).every((m) => m === spot || !m.building));
  assert.ok(next, "room for a second pad");
  assert.equal(sim.buildBlocker(site, "pad", next), null);
  assert.ok(sim.build(site, "pad", next));
  assert.equal(sim.outpostOf(site, next), outpost);
});

test("the plume rule: nothing but pads and Control Centers next to a pad, either way round", () => {
  const { sim, site, control, spot } = padWorld();
  // A pad beside a Habitat, or anything else that isn't a pad or a Control Center, is refused.
  const nextToHome = site.tiles.find((t) => free(sim, site, t) &&
    sim.neighbors(site, t).filter((n) => n.building).every((n) => n.building.type === "habitat") &&
    sim.neighbors(site, t).some((n) => n.building));
  assert.equal(sim.buildBlocker(site, "pad", nextToHome), "Rocket plumes would sandblast the Habitat: only pads and Control Centers can stand next to a Landing Pad");
  // Reinforcing doesn't make it fine: the rule is about what stands there.
  for (const n of sim.neighbors(site, nextToHome)) if (n.building) n.building.reinforced = true;
  assert.match(sim.buildBlocker(site, "pad", nextToHome), /Rocket plumes would sandblast/);
  // And the other way: once a pad stands, nothing else goes beside it.
  assert.ok(sim.build(site, "pad", spot));
  const beside = sim.neighbors(site, spot).find((n) => free(sim, site, n) && sim.outpostNear(site, n));
  for (const type of ["habitat", "solar", "mine", "battery"]) {
    assert.equal(sim.buildBlocker(site, type, beside), "Too close to the Landing Pad: rocket plumes would sandblast it", type);
  }
  // A Control Center may: it's what runs the pads.
  const besideOnlyPad = sim.neighbors(site, spot).find((n) => free(sim, site, n) &&
    sim.neighbors(site, n).every((m) => m === spot || m === control || !m.building));
  if (besideOnlyPad) assert.equal(sim.buildBlocker(site, "control", besideOnlyPad), null);
});

test("a pad never founds an outpost, and holds its Control Center in place", () => {
  const { sim, site, control, spot } = padWorld();
  // Out in open ground, next to nothing: refused, even with a crewed rover beside it.
  const far = site.tiles.find((t) => free(sim, site, t) && sim.isDiscovered(site, t) && sim.neighbors(site, t).every((n) => !n.building));
  assert.equal(sim.buildBlocker(site, "pad", far), "Must be next to an outpost, or next to a crewed rover");
  // A Control Center whose only link to the outpost... the pad hangs on it alone.
  assert.ok(sim.build(site, "pad", spot));
  finish(spot);
  assert.equal(sim.demolishBlocker(site, control), "Would disconnect the outpost");
  assert.equal(sim.demolishBlocker(site, spot), null, "a pad at the end of a chain can go");
});

test("a pad beside a crewed rover still needs a Control Center or a pad beside it", () => {
  const { sim, site } = padWorld();
  // Pretend a crewed rover parked out in the open: canPlaceOn() lets founding through,
  // and the plume rule still refuses a pad there.
  const t = site.tiles.find((x) => free(sim, site, x) && sim.neighbors(site, x).every((n) => !n.building));
  assert.equal(sim.padNeighbourBlocker(site, "pad", t), "A Landing Pad goes next to a Control Center or another pad");
});

test("rovers may drive across a pad", () => {
  const { sim, site, spot } = padWorld();
  assert.ok(sim.build(site, "pad", spot));
  assert.equal(sim.passable(site, spot, { fog: "block" }), true);
  assert.equal(home(sim).outpost.tiles.includes(sim.tileIndex(site, spot)), true);
});

test("a pad goes only on flat ground: not on rocky ground or ice", () => {
  const { sim, site, spot } = padWorld();
  spot.terrain = "rocky";
  assert.equal(sim.buildBlocker(site, "pad", spot), "Too rocky for a pad: it needs flat, level ground");
  spot.terrain = "ice";
  assert.equal(sim.buildBlocker(site, "pad", spot), "Not on ice: the rocket plume would blast the ground ice bare");
  spot.terrain = "resource";
  assert.equal(sim.buildBlocker(site, "pad", spot), null);
  spot.terrain = "regolith";
  assert.equal(sim.buildBlocker(site, "pad", spot), null);
  // The Control Center goes anywhere a building can.
  assert.equal(sim.padGroundBlocker("control", spot), null);
});

// ---------- Ships and deliveries ----------

const steps = (sim, n) => { for (let i = 0; i < n; i++) { sim.updateGame(); sim.state.outbox.length = 0; } };

// A pad world with one finished pad, its Control Center powered, and
// deliveries by pad.
function padReady() {
  const w = padWorld();
  const { sim, site, outpost, spot } = w;
  sim.state.mission = { ...sim.state.mission, deliveries: "pad" };
  assert.ok(sim.build(site, "pad", spot));
  finish(spot);
  outpost.resources.power = outpost.powerCapacity;
  sim.refreshFlows(outpost);
  assert.ok(sim.landingControl(outpost), "the Control Center works");
  return w;
}

const transitSteps = (sim, s) => Math.round(s / sim.SIM_STEP);

test("a delivery reserves a free pad and lands on it at its eta, nearly empty", () => {
  const { sim, site, outpost, spot } = padReady();
  const credits = sim.state.credits;
  const ship = sim.scheduleDelivery({ cargo: { materials: 50 }, credits: 100 }, 10);
  assert.equal(ship.status, "inbound");
  assert.equal(ship.pad, sim.tileIndex(site, spot), "it reserved the free pad");
  assert.equal(sim.shipOn(site, spot), ship);
  assert.equal(sim.freePads(outpost).length, 0, "a reserved pad isn't free");
  steps(sim, transitSteps(sim, 10) - 1);
  assert.equal(ship.status, "inbound");
  steps(sim, 1);
  assert.equal(ship.status, "landed");
  assert.equal(sim.shipDock(ship), outpost);
  assert.equal(ship.tanks.lox, sim.SHIPS.cargo.tankCap.lox * sim.ARRIVAL_PROPELLANT);
  assert.ok(sim.state.credits >= credits + 100 - 1, "its funding is paid on landing");
  assert.equal(sim.demolishBlocker(site, spot), "A ship is standing on this pad");
  assert.equal(sim.passable(site, spot, { fog: "block" }), false, "rovers can't drive through a ship");
});

test("a landed ship's hold counts as its outpost's stores, drawn on after the rovers'", () => {
  const { sim, outpost } = padReady();
  const ship = sim.scheduleDelivery({ cargo: { water: 40 } }, 1);
  steps(sim, transitSteps(sim, 1));
  assert.equal(ship.status, "landed");
  const own = outpost.resources.water;
  assert.equal(sim.sharedStock(outpost, "water"), own + 40);
  assert.equal(sim.holdsAt(outpost).at(-1), ship);
  outpost.resources.water = 0;
  assert.equal(sim.drawFromHolds(outpost, "water", 15), 15);
  assert.equal(ship.cargo.water, 25);
});

test("unloading and loading a ship conserve what's moved, and need crew at the outpost", () => {
  const { sim, outpost } = padReady();
  const ship = sim.scheduleDelivery({ cargo: { materials: 200 } }, 1);
  steps(sim, transitSteps(sim, 1));
  const before = outpost.resources.materials;
  assert.equal(sim.act({ kind: "ship-unload", ship: ship.id, resource: "materials", amount: 150 }), null);
  assert.equal(ship.cargo.materials, 50);
  assert.equal(outpost.resources.materials, before + 150);
  assert.equal(sim.act({ kind: "ship-load", ship: ship.id, resource: "materials", amount: 100 }), null);
  assert.equal(ship.cargo.materials, 150);
  assert.equal(outpost.resources.materials, before + 50);
  assert.equal(sim.act({ kind: "ship-unload", ship: ship.id, resource: "materials", amount: 500 }), "There isn't that much aboard");
  assert.match(sim.act({ kind: "ship-load", ship: ship.id, resource: "water", amount: 2000 }), /^Hold full/);
  // Nobody at the outpost: refused.
  for (const m of sim.state.crewMembers) m.location = { kind: "vehicle", vehicle: 99 };
  assert.equal(sim.act({ kind: "ship-unload", ship: ship.id, resource: "materials", amount: 10 }), "Nobody's here to do that");
});

test("no free pad: the ship holds in orbit, lands when one frees up, or goes home", () => {
  const { sim, site, outpost, spot } = padReady();
  const first = sim.scheduleDelivery({ cargo: { materials: 10 } }, 1);
  const second = sim.scheduleDelivery({ cargo: { materials: 20 } }, 1);
  assert.equal(second.pad, null, "the only pad is taken");
  steps(sim, transitSteps(sim, 1));
  assert.equal(first.status, "landed");
  assert.equal(second.status, "orbit");
  // A second pad, chained on: the ship in orbit comes down on it.
  const next = sim.neighbors(site, spot).find((n) => !n.building && !sim.vehicleOn(site, n) && !sim.buildBlocker(site, "pad", n));
  assert.ok(sim.build(site, "pad", next));
  finish(next);
  steps(sim, 1);
  assert.equal(second.status, "landed");
  assert.equal(second.pad, sim.tileIndex(site, next));
  // A third with nowhere to go gives up after HOLD_SOLS.
  const third = sim.scheduleDelivery({ cargo: { materials: 30 } }, 1);
  steps(sim, transitSteps(sim, 1));
  assert.equal(third.status, "orbit");
  steps(sim, sim.HOLD_SOLS * sim.STEPS_PER_SOL);
  assert.equal(third.status, "gone");
  assert.equal(sim.holdStock(outpost, "materials"), 30, "its cargo went with it");
});

test("no landing without a working Control Center", () => {
  const { sim, outpost, control } = padReady();
  control.building.priority = "off";
  sim.refreshFlows(outpost);
  assert.equal(sim.landingControl(outpost), false);
  const ship = sim.scheduleDelivery({ cargo: {} }, 1);
  assert.equal(ship.pad, null);
  steps(sim, transitSteps(sim, 1));
  assert.equal(ship.status, "orbit");
});

test("deliveries by pad: a supply event sends a ship, and crew come by ship to a pad", () => {
  const { sim, outpost } = padReady();
  sim.EVENTS.supply(0);
  assert.equal(sim.state.ships.length, 1);
  assert.equal(sim.state.ships[0].label, "supply ship");
  assert.ok(sim.state.ships[0].cargo.materials > 0);
  // The pad is reserved now: no free pad for a crew ship.
  assert.equal(sim.arrivalBlocker(), "no free Landing Pad with a working Control Center");
  steps(sim, transitSteps(sim, sim.SUPPLY_TRANSIT));
  assert.equal(sim.state.ships[0].status, "landed");
  assert.equal(sim.arrivalBlocker(), "no free Landing Pad with a working Control Center", "the ship holds the pad");
});

test("a crew ship's crew step out at the pad's outpost", () => {
  const { sim, outpost } = padReady();
  const crew = sim.state.crew;
  assert.equal(sim.arrivalBlocker(), null);
  sim.tryCrewArrival();
  assert.equal(sim.state.crew, crew, "nobody lands until the ship does");
  const ship = sim.state.ships.at(-1);
  assert.equal(ship.label, "crew ship");
  steps(sim, transitSteps(sim, sim.CREW_TRANSIT));
  assert.equal(ship.status, "landed");
  assert.equal(sim.state.crew, crew + 1);
  assert.equal(sim.state.crewMembers.at(-1).location.outpost, outpost.id);
});

test("deliveries by drop are unchanged: a supply event adds to home's stores at once", () => {
  const sim = roverWorld(loadSim);
  const before = home(sim).outpost.resources.materials;
  sim.EVENTS.supply(0);
  assert.equal(sim.state.ships.length, 0);
  assert.equal(home(sim).outpost.resources.materials, before + sim.state.events.supply.materials);
});

test("a save keeps ships inbound, in orbit and landed, exactly", () => {
  const { sim } = padReady();
  sim.scheduleDelivery({ cargo: { materials: 10 } }, 1);
  sim.scheduleDelivery({ cargo: { water: 20 } }, 1);
  steps(sim, transitSteps(sim, 1));
  sim.scheduleDelivery({ cargo: { food: 5 }, crew: 1, label: "crew ship" }, 50);
  assert.equal(sim.state.ships.map((s) => s.status).join(), "landed,orbit,inbound");
  const json = sim.serialize(sim.state);
  const other = loadSim();
  const restored = other.restore(json);
  assert.equal(JSON.stringify(restored.ships), JSON.stringify(sim.state.ships));
});
