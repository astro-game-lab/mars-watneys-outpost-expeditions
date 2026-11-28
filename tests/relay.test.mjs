// The communications relay (step 24): one relay satellite in orbit lets the
// crew switch things at an outpost with nobody there, but not fix or build
// anything; and it gives every site a storm warning.

import test from "node:test";
import assert from "node:assert/strict";
import { home, padWorld, finish, addOutpost } from "./helpers.mjs";
import { loadSim } from "./load-sim.mjs";

const steps = (sim, n) => { for (let i = 0; i < n; i++) { sim.updateGame(); sim.state.outbox.length = 0; } };

// A pad world with deliveries by pad, a second outpost on the home site with
// nobody in it (a Solar Array, an Oxygen Plant, a Control Center and a pad
// with a landed ship), and the crew all at home.
function remote() {
  const w = padWorld(loadSim);
  const { sim, site, spot } = w;
  sim.state.mission = { ...sim.state.mission, deliveries: "pad" };
  assert.ok(sim.build(site, "pad", spot)); finish(spot);
  const far = addOutpost(sim, [[50, 30, "solar"], [51, 30, "moxie"], [50, 31, "control"], [51, 32, "pad"]], { power: 100, materials: 500 });
  for (const t of sim.tilesWithin(site, sim.tileAt(site, 50, 31), 3)) {   // its ground explored
    site.fog[sim.tileIndex(site, t)] = 1;
    if (!t.building) t.terrain = "regolith";
  }
  sim.refreshFlows(far);
  const ship = sim.scheduleDelivery({ cargo: { materials: 50 } }, 1);
  // Land it on the far pad, by hand.
  sim.land(ship, { outpost: far, tile: sim.tileAt(site, 51, 32) });
  ship.tanks = { ...sim.SHIPS.cargo.tankCap };
  return { ...w, far, ship, moxie: sim.tileAt(site, 51, 30), solar: sim.tileAt(site, 50, 30), farPad: sim.tileAt(site, 51, 32) };
}

const at = (sim, site, t) => ({ site: 0, tile: sim.tileIndex(site, t) });

function deploy(sim) {
  sim.state.credits = 1e4;
  assert.equal(sim.act({ kind: "order", items: { relay: 1 } }), null);
  assert.equal(sim.state.ships.filter((s) => s.label === "ship from Earth").length, 0, "no lander: it goes straight to orbit");
  assert.equal(sim.relayActive(), false);
  steps(sim, Math.round(sim.ORDER_TRANSIT / sim.SIM_STEP));
  assert.equal(sim.relayActive(), true);
}

test("without a relay, every command at an outpost with nobody there is refused", () => {
  const { sim, site, moxie, solar, ship } = remote();
  assert.equal(sim.act({ kind: "priority", ...at(sim, site, moxie), to: "low" }), "Nobody's here to do that");
  assert.equal(sim.act({ kind: "output", ...at(sim, site, moxie), to: "lox" }), "Nobody's here to do that");
  assert.equal(sim.act({ kind: "fuel", ship: ship.id, on: true }), "Nobody's here to do that");
  assert.equal(sim.act({ kind: "ship-unload", ship: ship.id, resource: "materials", amount: 10 }), "Nobody's here to do that");
});

test("with a relay, switching works remotely and crew jobs are still refused", () => {
  const { sim, site, moxie, solar, ship, far } = remote();
  deploy(sim);
  assert.equal(sim.act({ kind: "priority", ...at(sim, site, moxie), to: "low" }), null);
  assert.equal(sim.act({ kind: "output", ...at(sim, site, moxie), to: "lox" }), null);
  assert.equal(sim.act({ kind: "ship-unload", ship: ship.id, resource: "materials", amount: 10 }), null);
  const needs = "Needs crew: the relay can switch things, not fix them";
  assert.equal(sim.act({ kind: "demolish", ...at(sim, site, solar) }), needs);
  assert.equal(sim.act({ kind: "reinforce", ...at(sim, site, solar) }), needs);
  const t = site.tiles.find((x) => !x.building && sim.outpostNear(site, x) === far && !sim.buildBlocker(site, "battery", x));
  assert.equal(sim.act({ kind: "build", ...at(sim, site, t), type: "battery" }), needs);
  // A crewless, fuelled ship can be launched to the station.
  assert.equal(sim.act({ kind: "fly", ship: ship.id, to: "orbit" }), null);
});

test("the relay gives every site a storm warning, station or not", () => {
  const { sim } = remote();
  const site = sim.state.sites[0];
  assert.equal(sim.forecastLead(site), 0);
  deploy(sim);
  assert.equal(sim.forecastLead(site), sim.RELAY_LEAD_SOLS * sim.SOL_SECONDS);
});

test("one relay is enough", () => {
  const { sim } = remote();
  deploy(sim);
  assert.equal(sim.orderBlocker({ relay: 1 }), "A relay is already in orbit, or on its way");
});

test("a save keeps the relay", () => {
  const { sim } = remote();
  deploy(sim);
  const other = loadSim();
  const restored = other.restore(sim.serialize(sim.state));
  assert.equal(restored.relayAt, sim.state.relayAt);
});

test("retired crew can switch things, as the relay can, and board, but not build or work", () => {
  const { sim, site, far, ship, moxie } = remote();
  // Only a retired crew member at the far outpost.
  const [m] = sim.state.crewMembers;
  m.retired = true;
  m.location = { kind: "outpost", outpost: far.id };
  const at = (t) => ({ site: 0, tile: sim.tileIndex(site, t) });
  assert.equal(sim.act({ kind: "priority", ...at(moxie), to: "low" }), null, "a switch");
  assert.equal(sim.act({ kind: "output", ...at(moxie), to: "lox" }), null);
  const free = sim.neighbors(site, moxie).find((t) => !t.building && !sim.buildBlocker(site, "battery", t));
  assert.equal(sim.act({ kind: "build", ...at(free), type: "battery" }), sim.RETIRED_ONLY);
  assert.equal(sim.act({ kind: "reinforce", ...at(moxie) }), sim.RETIRED_ONLY);
  // Boarding the ship to go home is theirs to do, with supplies aboard.
  ship.cargo = { water: 50, food: 50, oxygen: 50 };
  assert.equal(sim.act({ kind: "board-ship", ship: ship.id, member: m.arrival }), null);
  // A working crew member there lifts it all.
  m.retired = false;
  m.location = { kind: "outpost", outpost: far.id };
  assert.equal(sim.act({ kind: "build", ...at(free), type: "battery" }), null);
});

test("a crew member who retires alone out in a rover can still drive it home, but not work from it", () => {
  const sim = loadSim();
  sim.createState(sim.missionById("sample-return"), 1, "normal");
  const { site } = home(sim);
  const v = sim.state.vehicles[0];
  const back = v.tile;
  const m = sim.state.crewMembers.find((x) => x.arrival === 1);
  v.cargo = { water: 50, food: 50, oxygen: 50 };
  assert.equal(sim.act({ kind: "board", vehicle: v.id, member: m.arrival }), null);
  // Out on its own, well away from any outpost, with explored ground round it.
  const far = site.tiles.find((t) => !t.building && t.terrain === "regolith" &&
    sim.state.outposts.every((o) => o.site !== 0 || o.tiles.every((j) => sim.hexDistance(site.tiles[j], t) > 8)) &&
    sim.hexDistance(t, site.tiles[back]) < 14);
  v.tile = sim.tileIndex(site, far);
  sim.reveal(site, far, 14);
  assert.equal(sim.dockOf(v), null);
  m.retired = true;
  assert.equal(sim.act({ kind: "survey", vehicle: v.id }), "Retired crew don't work: it needs working crew aboard");
  // Exploring is work: not into the fog, and nothing new seen on the way.
  const fogged = site.tiles.find((t) => !sim.isDiscovered(site, t) && t.terrain === "regolith");
  assert.equal(sim.act({ kind: "drive", vehicle: v.id, site: 0, tile: sim.tileIndex(site, fogged) }), "Retired crew drive only over explored ground");
  const seen = site.fog.filter((x) => x).length;
  assert.equal(sim.act({ kind: "drive", vehicle: v.id, site: 0, tile: back }), null, "the way home");
  for (let i = 0; i < 600 && v.route; i++) sim.updateGame();
  assert.equal(sim.dockOf(v), sim.state.outposts[0], "home");
  assert.equal(site.fog.filter((x) => x).length, seen, "no fog lifted");
});

test("building where only retired crew are steps a working crew member out of a docked rover to do it", () => {
  for (const retiredInRover of [false, true]) {
    const sim = loadSim();
    sim.createState(sim.missionById("sample-return"), 1, "normal");
    const { site, outpost } = home(sim);
    const v = sim.state.vehicles[0];
    v.cargo = { water: 50, food: 50, oxygen: 50 };
    const [watney, okafor] = sim.state.crewMembers;
    // Okafor retired; both aboard the docked rover, or Okafor left at the outpost.
    okafor.retired = true;
    watney.location = { kind: "vehicle", vehicle: v.id };
    okafor.location = retiredInRover ? { kind: "vehicle", vehicle: v.id } : { kind: "outpost", outpost: outpost.id };
    if (retiredInRover) sim.state.crewMembers.sort((a, b) => (b.retired ? 1 : 0) - (a.retired ? 1 : 0));   // the retired one first aboard
    assert.equal(sim.dockOf(v), outpost);
    const t = site.tiles.find((x) => !sim.buildBlocker(site, "battery", x) && sim.outpostNear(site, x) === outpost);
    assert.equal(sim.act({ kind: "build", site: 0, tile: sim.tileIndex(site, t), type: "battery" }), null);
    assert.equal(watney.location.kind, "outpost", `Watney steps out (retired ${retiredInRover ? "aboard too" : "at the outpost"})`);
    for (let i = 0; i < 400; i++) sim.updateGame();
    assert.ok(!(t.building.construct > 0), "and builds it");
  }
});

test("a crew member who retires on a drive into the fog stops at the edge of explored ground, and says why", () => {
  const sim = loadSim();
  sim.createState(sim.missionById("sample-return"), 1, "normal");
  const { site } = home(sim);
  const v = sim.state.vehicles[0];
  const m = sim.state.crewMembers.find((x) => x.arrival === 1);
  v.cargo = { water: 50, food: 50, oxygen: 50 };
  assert.equal(sim.act({ kind: "board", vehicle: v.id, member: m.arrival }), null);
  const fog = site.tiles.find((t) => !sim.isDiscovered(site, t) && t.terrain === "regolith" && sim.hexDistance(t, site.tiles[v.tile]) === 10 &&
    !sim.routeBlocker(v, site, t));
  assert.equal(sim.act({ kind: "drive", vehicle: v.id, site: 0, tile: sim.tileIndex(site, fog) }), null);
  for (let i = 0; i < 30; i++) sim.updateGame();
  m.retired = true;
  const said = [];
  for (let i = 0; i < 600 && v.route; i++) { sim.updateGame(); said.push(...sim.state.outbox.splice(0).map((x) => x.text)); }
  assert.equal(v.route, null);
  assert.ok(sim.isDiscovered(site, site.tiles[v.tile]));
  assert.ok(said.some((t) => /keeps to explored ground/.test(t)), said.join(" | "));
});

test("a survey is run by a working crew member aboard, and waits while only retired crew are", () => {
  const sim = loadSim();
  sim.createState(sim.missionById("sample-return"), 1, "normal");
  const { outpost } = home(sim);
  const v = sim.state.vehicles[0];
  v.cargo = { water: 50, food: 50, oxygen: 50 };
  const [watney, okafor] = sim.state.crewMembers;
  okafor.retired = true;
  okafor.location = watney.location = { kind: "vehicle", vehicle: v.id };
  sim.state.crewMembers.sort((a, b) => (b.retired ? 1 : 0) - (a.retired ? 1 : 0));   // the retired one first aboard
  assert.equal(sim.act({ kind: "survey", vehicle: v.id }), null);
  sim.updateGame();
  assert.equal(watney.job && watney.job.kind, "survey");
  assert.equal(okafor.job, null);
  // Watney steps out: the survey waits.
  watney.location = { kind: "outpost", outpost: outpost.id };
  const left = v.survey.work;
  for (let i = 0; i < 20; i++) sim.updateGame();
  assert.equal(v.survey.work, left);
});

test("with only retired crew aboard, a rover can't start a survey or take samples: nobody would do the work", () => {
  const sim = loadSim();
  sim.createState(sim.missionById("sample-return"), 1, "normal");
  const v = sim.state.vehicles[0];
  v.cargo = { water: 50, food: 50, oxygen: 50 };
  const [, okafor] = sim.state.crewMembers;
  okafor.retired = true;
  okafor.location = { kind: "vehicle", vehicle: v.id };
  const charge = v.charge;
  assert.match(sim.act({ kind: "survey", vehicle: v.id }), /Retired crew don't work/);
  assert.equal(v.charge, charge, "no charge spent");
  const site = sim.vehicleSite(v);
  const t = sim.neighbors(site, sim.vehicleTile(v))[0];
  site.outcrops[sim.tileIndex(site, t)] = 1;
  sim.reveal(site, t, 0);
  assert.match(sim.sampleBlocker(v, site, t), /Retired crew don't work/);
});

test("a survey can't start while the crew are taking samples", () => {
  const sim = loadSim();
  sim.createState(sim.missionById("sample-return"), 1, "normal");
  const v = sim.state.vehicles[0];
  v.cargo = { water: 50, food: 50, oxygen: 50 };
  assert.equal(sim.act({ kind: "board", vehicle: v.id, member: 0 }), null);
  v.sampling = { tile: 0, work: 5, total: 10 };
  assert.equal(sim.surveyBlocker(v), "The crew are busy taking samples");
});
