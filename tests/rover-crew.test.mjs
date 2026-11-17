// Crew and cargo aboard a rover (js/vehicles.js, D6): boarding and leaving at
// a dock, loading and unloading as crew jobs at the outpost, the hold's seats,
// and crew living off the cargo, the cabin's heat and its walls.

import test from "node:test";
import assert from "node:assert/strict";
import { home, roverWorld, addRover, setLocalTime } from "./helpers.mjs";
import { loadSim } from "./load-sim.mjs";

const steps = (sim, n) => { for (let i = 0; i < n; i++) { sim.updateGame(); sim.state.outbox.length = 0; } };
const watney = (sim) => sim.state.crewMembers[0];
const act = (sim, c) => sim.act(c);

// Every crew member is in exactly one place: an outpost or a rover.
function assertEveryoneOnce(sim) {
  const places = sim.state.crewMembers.map((m) => (m.location.kind === "vehicle"
    ? sim.crewIn(sim.state.vehicles[m.location.vehicle]).filter((x) => x === m).length
    : sim.crewAt(sim.outpostById(m.location.outpost)).filter((x) => x === m).length));
  assert.ok(places.every((n) => n === 1), `places: ${places}`);
}

test("crew board a docked rover and leave it at the dock; nobody is lost or doubled", () => {
  const sim = roverWorld(loadSim);
  const v = addRover(sim);
  const { outpost } = home(sim);
  const two = sim.addCrewMember(outpost), three = sim.addCrewMember(outpost);
  v.cargo = { water: 50, food: 50, oxygen: 50 };   // enough aboard to board
  assert.equal(act(sim, { kind: "board", vehicle: 0, member: watney(sim).arrival }), null);
  assert.equal(act(sim, { kind: "board", vehicle: 0, member: two.arrival }), null);
  assert.equal(act(sim, { kind: "board", vehicle: 0, member: three.arrival }), "Seats full");
  assert.deepEqual([...sim.crewIn(v).map((m) => m.name)], ["Watney", two.name]);
  assert.deepEqual([...sim.crewAt(outpost).map((m) => m.name)], [three.name]);
  assert.equal(act(sim, { kind: "board", vehicle: 0, member: two.arrival }), "Already aboard");
  assertEveryoneOnce(sim);
  steps(sim, 20);
  assert.equal(act(sim, { kind: "leave", vehicle: 0, member: two.arrival }), null);
  assert.equal(act(sim, { kind: "leave", vehicle: 0, member: two.arrival }), "They're not aboard");
  assert.equal(sim.state.crew, 3);
  assertEveryoneOnce(sim);
  assert.equal(act(sim, { kind: "board", vehicle: 0, member: 99 }), "No such crew member");
});

test("boarding needs a dock, the crew member there, health, and room for a seat", () => {
  const sim = roverWorld(loadSim);
  const v = addRover(sim);
  const m = watney(sim);
  m.health = 20;
  assert.equal(sim.boardBlocker(v, m), "Their health is too low to go out");
  m.health = 100;
  v.cargo.materials = sim.ROVER.hold - sim.ROVER.seatHold + 1;
  assert.equal(sim.boardBlocker(v, m), "Hold too full for another seat");
  v.cargo.materials = 0;
  // Drive off, away from the outpost: no dock.
  const { site } = home(sim);
  const far = site.tiles.filter((t) => sim.isDiscovered(site, t) && !sim.routeBlocker(v, site, t))
    .sort((a, b) => sim.hexDistance(b, sim.vehicleTile(v)) - sim.hexDistance(a, sim.vehicleTile(v)))[0];
  assert.equal(act(sim, { kind: "drive", vehicle: 0, site: 0, tile: sim.tileIndex(site, far) }), null);
  assert.equal(sim.boardBlocker(v, m), "On the move: stop it first");
  while (v.route) steps(sim, 1);
  assert.equal(sim.dockOf(v), null);
  assert.equal(sim.boardBlocker(v, m), "Not docked at an outpost");
});

test("crew can't step out of a rover away from every outpost", () => {
  const sim = roverWorld(loadSim);
  const v = addRover(sim);
  v.cargo = { water: 50, food: 50, oxygen: 50 };
  assert.equal(act(sim, { kind: "board", vehicle: 0, member: 0 }), null);
  const { site } = home(sim);
  const far = site.tiles.filter((t) => sim.isDiscovered(site, t) && !sim.routeBlocker(v, site, t))
    .sort((a, b) => sim.hexDistance(b, sim.vehicleTile(v)) - sim.hexDistance(a, sim.vehicleTile(v)))[0];
  assert.equal(act(sim, { kind: "drive", vehicle: 0, site: 0, tile: sim.tileIndex(site, far) }), null);
  while (v.route) steps(sim, 1);
  assert.equal(act(sim, { kind: "leave", vehicle: 0, member: 0 }), "Not docked at an outpost: out here, the crew stay with the rover");
});

test("loading and unloading are instant, and move exactly what they say", () => {
  const sim = roverWorld(loadSim);
  const v = addRover(sim);
  const { outpost } = home(sim);
  const before = { ...outpost.resources };
  assert.equal(act(sim, { kind: "load", vehicle: 0, resource: "water", amount: 50 }), null);
  assert.equal(act(sim, { kind: "load", vehicle: 0, resource: "materials", amount: 120 }), null);
  assert.equal(v.cargo.water, 50);
  assert.equal(v.cargo.materials, 120);
  assert.equal(outpost.resources.water, before.water - 50);
  assert.equal(outpost.resources.materials, before.materials - 120);
  assert.equal(act(sim, { kind: "unload", vehicle: 0, resource: "materials", amount: 120 }), null);
  assert.equal(act(sim, { kind: "unload", vehicle: 0, resource: "water", amount: 51 }), "There isn't that much aboard");
  assert.equal(v.cargo.materials, 0);
  assert.equal(outpost.resources.materials, before.materials);
});

test("a docked rover loads and unloads itself, with nobody there; away from a dock it can't", () => {
  const sim = roverWorld(loadSim);
  const v = addRover(sim);
  const { outpost, site } = home(sim);
  watney(sim).location = { kind: "outpost", outpost: 99 };   // nobody at home, nobody aboard
  assert.equal(sim.crewAt(outpost).length, 0);
  assert.equal(act(sim, { kind: "load", vehicle: 0, resource: "water", amount: 20 }), null);
  assert.equal(act(sim, { kind: "unload", vehicle: 0, resource: "water", amount: 20 }), null);
  watney(sim).location = { kind: "outpost", outpost: outpost.id };
  v.cargo = { water: 50, food: 50, oxygen: 50 };
  assert.equal(act(sim, { kind: "board", vehicle: 0, member: 0 }), null);
  const far = site.tiles.filter((t) => sim.isDiscovered(site, t) && !sim.routeBlocker(v, site, t))
    .sort((a, b) => sim.hexDistance(b, sim.vehicleTile(v)) - sim.hexDistance(a, sim.vehicleTile(v)))[0];
  assert.equal(act(sim, { kind: "drive", vehicle: 0, site: 0, tile: sim.tileIndex(site, far) }), null);
  assert.equal(act(sim, { kind: "unload", vehicle: 0, resource: "water", amount: 1 }), "On the move: stop it first");
  while (v.route) steps(sim, 1);
  assert.equal(act(sim, { kind: "unload", vehicle: 0, resource: "water", amount: 1 }), "Not docked at an outpost: park next to one of its buildings");
});

test("the hold counts the cargo and a seat for each crew member aboard", () => {
  const sim = roverWorld(loadSim);
  const v = addRover(sim);
  const { outpost } = home(sim);
  sim.addCrewMember(outpost);
  v.cargo = { water: 6, food: 5, oxygen: 10 };   // the least one crew member may board with
  assert.equal(act(sim, { kind: "board", vehicle: 0, member: 1 }), null);
  const room = Math.floor((sim.ROVER.hold - sim.ROVER.seatHold - sim.cargoMass(v)) / sim.MASS.water + 1e-9);
  assert.equal(act(sim, { kind: "load", vehicle: 0, resource: "water", amount: room + 1 }),
    `Hold full: with 1 crew aboard there's room for ${room} more`);
  assert.equal(act(sim, { kind: "load", vehicle: 0, resource: "water", amount: 100 }), null);
  assert.equal(act(sim, { kind: "load", vehicle: 0, resource: "water", amount: room - 99 }),
    `Hold full: with 1 crew aboard there's room for ${room - 100} more`);
  outpost.resources.food = 5;
  assert.equal(act(sim, { kind: "load", vehicle: 0, resource: "food", amount: 10 }), "The outpost hasn't got that much");
  assert.equal(act(sim, { kind: "load", vehicle: 0, resource: "power", amount: 10 }), "A rover can't carry that");
});

test("crew aboard eat, drink and breathe from the cargo, and are harmed when it's empty", () => {
  const sim = roverWorld(loadSim);
  const v = addRover(sim);
  const { outpost } = home(sim);
  const stay = sim.addCrewMember(outpost);
  v.cargo = { water: 10, food: 10, oxygen: 10 };
  assert.equal(act(sim, { kind: "board", vehicle: 0, member: 0 }), null);
  const before = { ...v.cargo }, stores = { ...outpost.resources };
  steps(sim, 1);
  for (const k of ["water", "food", "oxygen"]) {
    assert.ok(Math.abs(before[k] - v.cargo[k] - sim.CREW_NEEDS[k] * sim.SIM_STEP) < 1e-12, k);
  }
  assert.ok(outpost.resources.water < stores.water + 10, "the outpost still feeds only who's there");
  // Away from the outpost, an empty store harms them: they can't step out.
  const { site } = home(sim);
  const far = site.tiles.filter((t) => sim.isDiscovered(site, t) && !sim.routeBlocker(v, site, t))
    .sort((a, b) => sim.hexDistance(b, sim.vehicleTile(v)) - sim.hexDistance(a, sim.vehicleTile(v)))[0];
  v.cargo = { water: 50, food: 50, oxygen: 50 };
  assert.equal(act(sim, { kind: "drive", vehicle: 0, site: 0, tile: sim.tileIndex(site, far) }), null);
  while (v.route) steps(sim, 1);
  assert.equal(sim.dockOf(v), null);
  v.cargo.oxygen = 0;
  const w = watney(sim), h0 = w.health, s0 = stay.health;
  steps(sim, 20);
  assert.equal(w.location.kind, "vehicle", "still aboard");
  assert.ok(Math.abs(w.health - (h0 - 4 * 20 * sim.SIM_STEP)) < 1e-9, `${h0} → ${w.health}: no air aboard`);
  assert.ok(s0 > 0 && stay.health === sim.maxHealth(stay), "the crew at the outpost breathe fine: their health is at its maximum");
});

test("dose aboard comes from the site, less the cabin's walls", () => {
  const sim = roverWorld(loadSim);
  const v = addRover(sim);
  v.cargo = { water: 50, food: 50, oxygen: 50 };
  assert.equal(act(sim, { kind: "board", vehicle: 0, member: 0 }), null);
  steps(sim, 1);
  const { site } = home(sim);
  assert.equal(v.radiation, Math.max(0, sim.siteRadiation(site) - sim.ROVER.shielding));
  const w = watney(sim), d0 = w.dose;
  steps(sim, 1);
  assert.ok(Math.abs(w.dose - d0 - (v.radiation / 100) * sim.SIM_STEP) < 1e-12);
});

test("the cabin stays warm while there's charge; with a flat battery it cools and the crew get cold", () => {
  const sim = roverWorld(loadSim);
  const v = addRover(sim);
  v.cargo = { water: 50, food: 50, oxygen: 50 };
  assert.equal(act(sim, { kind: "board", vehicle: 0, member: 0 }), null);
  setLocalTime(sim, 0.1);   // night
  v.priority = "off";       // no help from the outpost
  steps(sim, 200);
  assert.ok(v.tempK > sim.SETPOINT_K - 0.5, `${v.tempK} K with charge`);
  v.charge = 0;
  const h0 = watney(sim).health;
  steps(sim, 600);
  assert.ok(v.tempK < sim.COLD_K, `${v.tempK} K, flat`);
  assert.ok(watney(sim).health < h0, "cold hurts");
  assert.ok(sim.state.stats.damage.cold > 0);
});

test("boarding needs supplies aboard for everyone, and says what's missing", () => {
  const sim = roverWorld(loadSim);
  const v = addRover(sim);
  const m = watney(sim);
  assert.equal(sim.boardBlocker(v, m), "Load supplies first: at least 6 water, 5 food, 10 oxygen more");
  v.cargo = { water: 6, food: 5, oxygen: 4 };
  assert.equal(sim.boardBlocker(v, m), "Load supplies first: at least 6 oxygen more");
  v.cargo.oxygen = 10;
  assert.equal(act(sim, { kind: "board", vehicle: 0, member: 0 }), null);
  // A second crew member needs as much again.
  const two = sim.addCrewMember(home(sim).outpost);
  assert.match(sim.boardBlocker(v, two), /^Load supplies first: at least 6 water, 5 food, 10 oxygen more$/);
});

test("crew aboard a docked rover step out onto the outpost when its supplies run out", () => {
  const sim = roverWorld(loadSim);
  const v = addRover(sim);
  const { outpost } = home(sim);
  v.cargo = { water: 50, food: 50, oxygen: 10 };
  assert.equal(act(sim, { kind: "board", vehicle: 0, member: 0 }), null);
  const w = watney(sim);
  const said = [];
  while (w.location.kind === "vehicle") { sim.updateGame(); said.push(...sim.state.outbox.map((x) => x.text || "")); sim.state.outbox.length = 0; }
  assert.equal(v.cargo.oxygen, 0);
  assert.equal(w.location.kind, "outpost");
  assert.equal(w.location.outpost, outpost.id);
  assert.equal(sim.crewIn(v).length, 0);
  assert.equal(w.health, sim.maxHealth(w), "out before the empty store hurt them");
  assert.ok(said.some((t) => /ran out of oxygen, so Watney stepped out at Home/.test(t)), said.join(" | "));
  assertEveryoneOnce(sim);
});

// Two rovers parked side by side out on the site, away from every outpost,
// Watney aboard the first.
function sideBySide() {
  const sim = roverWorld(loadSim);
  const a = addRover(sim), b = addRover(sim);
  const { site } = home(sim);
  const clear = (t) => t && sim.passable(site, t, {}) && !sim.neighbors(site, t).some((n) => n.building);
  const at = site.tiles.filter((t) => sim.isDiscovered(site, t) && clear(t) && sim.neighbors(site, t).some(clear))
    .sort((x, y) => sim.hexDistance(y, sim.vehicleTile(a)) - sim.hexDistance(x, sim.vehicleTile(a)))[0];
  const next = sim.neighbors(site, at).find(clear);
  a.cargo = { water: 50, food: 50, oxygen: 50 };
  assert.equal(act(sim, { kind: "board", vehicle: a.id, member: 0 }), null);
  a.tile = sim.tileIndex(site, at);
  b.tile = sim.tileIndex(site, next);
  assert.equal(sim.dockOf(a), null);
  assert.equal(sim.dockOf(b), null);
  return { sim, a, b };
}

test("crew move between two rovers parked side by side, away from any outpost", () => {
  const { sim, a, b } = sideBySide();
  const w = watney(sim);
  assert.equal(sim.leaveBlocker(a, w), "Not docked at an outpost: out here, the crew stay with the rover");
  assert.deepEqual([...sim.roversBeside(a).map((o) => o.id)], [b.id]);
  assert.equal(act(sim, { kind: "transfer", vehicle: a.id, to: b.id, member: 0 }),
    "Rover 2 is short of supplies: it needs at least 6 water, 5 food, 10 oxygen more");
  b.cargo = { water: 50, food: 50, oxygen: 50 };
  assert.equal(act(sim, { kind: "transfer", vehicle: a.id, to: b.id, member: 0 }), null);
  assert.equal(w.location.kind, "vehicle");
  assert.equal(w.location.vehicle, b.id);
  assert.equal(sim.crewIn(a).length, 0);
  assertEveryoneOnce(sim);
  // And back, acted on from the rover they're in.
  assert.equal(act(sim, { kind: "transfer", vehicle: b.id, to: a.id, member: 0 }), null);
  assert.equal(w.location.vehicle, a.id);
});

test("a transfer needs both rovers parked side by side, the crew member aboard, and a seat", () => {
  const { sim, a, b } = sideBySide();
  const w = watney(sim);
  b.cargo = { water: 50, food: 50, oxygen: 50 };
  assert.equal(act(sim, { kind: "transfer", vehicle: b.id, to: a.id, member: 0 }), "They're not aboard");
  assert.equal(act(sim, { kind: "transfer", vehicle: a.id, to: a.id, member: 0 }), "Already aboard");
  assert.equal(act(sim, { kind: "transfer", vehicle: a.id, to: 9, member: 0 }), "No such rover");
  assert.equal(act(sim, { kind: "transfer", vehicle: a.id, to: "1", member: 0 }), "No such rover");
  b.cargo.materials = sim.ROVER.hold - sim.ROVER.seatHold - sim.cargoMass(b) + 1;
  assert.equal(sim.transferBlocker(a, b, w), "Rover 2's hold is too full for another seat");
  b.cargo.materials = 0;
  const { site } = home(sim);
  const apart = sim.neighbors(site, sim.vehicleTile(b)).find((t) => sim.hexDistance(t, sim.vehicleTile(a)) === 2 && sim.passable(site, t, {}));
  const keep = b.tile;
  b.tile = sim.tileIndex(site, apart);
  assert.equal(sim.transferBlocker(a, b, w), "The rovers have to be parked side by side");
  b.tile = keep;
  b.route = { path: [b.tile], progress: 0 };
  assert.equal(sim.transferBlocker(a, b, w), "On the move: stop it first");
  b.route = null;
  assert.equal(sim.transferBlocker(a, b, w), null);
});

test("an outpost out of water, food or oxygen draws on the rovers docked at it", () => {
  const sim = roverWorld(loadSim);
  const v = addRover(sim);
  const { outpost } = home(sim);
  sim.refreshFlows(outpost);
  const k = ["food", "water", "oxygen"].find((x) => outpost.rates[x] < 0);
  assert.ok(k, `something runs down at home: ${JSON.stringify(outpost.rates)}`);
  const rate = -outpost.rates[k];
  // Its own stock first: the rover's is untouched while there's some.
  outpost.resources[k] = 1;
  v.cargo[k] = 50;
  steps(sim, 1);
  assert.equal(v.cargo[k], 50);
  // Empty: the rover makes up the shortfall, and nobody is harmed for it.
  outpost.resources[k] = 0;
  const w = watney(sim), h0 = w.health;
  steps(sim, 10);
  assert.equal(outpost.resources[k], 0);
  assert.ok(Math.abs(50 - v.cargo[k] - 10 * rate * sim.SIM_STEP) < 1e-6, `${v.cargo[k]} left, ${rate}/s`);
  assert.equal(w.health, sim.maxHealth(w), `${h0} → ${w.health}: unharmed, at the most their dose allows`);
  assert.equal(sim.sharedStock(outpost, k), v.cargo[k]);
  assert.equal(sim.resourceStatus(outpost, k) === "crit" && v.cargo[k] > rate * 20, false);
});

test("a rover away from the outpost doesn't feed it", () => {
  const sim = roverWorld(loadSim);
  const v = addRover(sim);
  const { outpost, site } = home(sim);
  sim.refreshFlows(outpost);
  const k = ["food", "water", "oxygen"].find((x) => outpost.rates[x] < 0);
  v.cargo = { water: 50, food: 50, oxygen: 50 };
  assert.equal(act(sim, { kind: "board", vehicle: 0, member: 0 }), null);
  const far = site.tiles.filter((t) => sim.isDiscovered(site, t) && !sim.routeBlocker(v, site, t))
    .sort((a, b) => sim.hexDistance(b, sim.vehicleTile(v)) - sim.hexDistance(a, sim.vehicleTile(v)))[0];
  assert.equal(act(sim, { kind: "drive", vehicle: 0, site: 0, tile: sim.tileIndex(site, far) }), null);
  while (v.route) steps(sim, 1);
  assert.equal(sim.roverStock(outpost, k), 0);
  const before = v.cargo[k];
  outpost.resources[k] = 0;
  steps(sim, 1);
  assert.ok(before - v.cargo[k] <= sim.CREW_NEEDS[k] * sim.SIM_STEP + 1e-9, "only the crew aboard ate from it");
});

test("a crew-operated rover drives only with crew aboard, and moves cargo only with someone there", () => {
  const sim = roverWorld(loadSim);
  const v = addRover(sim, { robotic: false });
  const { site, outpost } = home(sim);
  const near = site.tiles.find((x) => sim.isDiscovered(site, x) && !x.building && sim.hexDistance(x, sim.vehicleTile(v)) === 3 && sim.passable(site, x, {}));
  assert.equal(sim.routeBlocker(v, site, near), "Nobody aboard to drive: board a crew member, or give it the Robotic upgrade");
  // Watney at home is enough to load it.
  assert.equal(act(sim, { kind: "load", vehicle: 0, resource: "water", amount: 10 }), null);
  watney(sim).location = { kind: "outpost", outpost: 99 };
  assert.equal(sim.crewAt(outpost).length, 0);
  assert.equal(sim.cargoBlocker(v, "load", "water", 10), "Nobody's here to load it: without the Robotic upgrade, someone has to be aboard or at the outpost");
  assert.equal(act(sim, { kind: "unload", vehicle: 0, resource: "water", amount: 10 }),
    "Nobody's here to unload it: without the Robotic upgrade, someone has to be aboard or at the outpost");
});

test("the Robotic upgrade is bought at a dock, once, and lets the rover drive and move cargo alone", () => {
  const sim = roverWorld(loadSim);
  const v = addRover(sim, { robotic: false });
  const { site, outpost } = home(sim);
  const credits = sim.state.credits, materials = outpost.resources.materials;
  assert.equal(act(sim, { kind: "automate", vehicle: 0 }), null);
  assert.equal(v.autonomous, true);
  assert.equal(sim.state.credits, credits - sim.ROVER.robotic.credits);
  assert.equal(outpost.resources.materials, materials - sim.ROVER.robotic.materials);
  assert.equal(act(sim, { kind: "automate", vehicle: 0 }), "Already robotic");
  watney(sim).location = { kind: "outpost", outpost: 99 };   // nobody anywhere near
  assert.equal(act(sim, { kind: "load", vehicle: 0, resource: "water", amount: 10 }), null);
  const near = site.tiles.find((x) => sim.isDiscovered(site, x) && !x.building && sim.hexDistance(x, sim.vehicleTile(v)) === 3 && sim.passable(site, x, {}));
  assert.equal(act(sim, { kind: "drive", vehicle: 0, site: 0, tile: sim.tileIndex(site, near) }), null);
});

test("the upgrade needs a dock and the means to pay", () => {
  const sim = roverWorld(loadSim);
  const v = addRover(sim, { robotic: false });
  const { outpost } = home(sim);
  outpost.resources.materials = sim.ROVER.robotic.materials - 1;
  assert.equal(sim.automateBlocker(v), "Not enough resources");
  v.cargo.materials = 1;   // the docked rover's own hold counts
  assert.equal(sim.automateBlocker(v), null);
  v.route = { path: [v.tile], progress: 0 };
  assert.equal(sim.automateBlocker(v), "On the move: stop it first");
});
