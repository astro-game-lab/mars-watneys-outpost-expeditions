// Landing Pads, Control Centers and ships (step 20). Only pads and Control
// Centers may stand next to a pad: pads chain into fields round a Control
// Center, and never found an outpost on their own.

import test from "node:test";
import assert from "node:assert/strict";
import { home, roverWorld, padWorld, finish, addOutpost } from "./helpers.mjs";
import { loadSim } from "./load-sim.mjs";

const free = (sim, site, t) => t && !t.building && !sim.vehicleOn(site, t) && t.terrain !== "impassable";

test("pads and Control Centers come only with a mission's `pads`", () => {
  const sim = roverWorld(loadSim, { open: true });
  assert.equal(sim.buildingUnlocked("control"), false);
  assert.equal(sim.buildingUnlocked("pad"), false);
  assert.equal(sim.buildingUnlocked("rover"), true);
  const { sim: withPads } = padWorld(loadSim);
  assert.equal(withPads.buildingUnlocked("pad"), true);
});

test("a pad goes next to a Control Center, joins its outpost, and pads chain", () => {
  const { sim, site, outpost, spot } = padWorld(loadSim);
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
  const { sim, site, control, spot } = padWorld(loadSim);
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
  const { sim, site, control, spot } = padWorld(loadSim);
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
  const { sim, site } = padWorld(loadSim);
  // Pretend a crewed rover parked out in the open: canPlaceOn() lets founding through,
  // and the plume rule still refuses a pad there.
  const t = site.tiles.find((x) => free(sim, site, x) && sim.neighbors(site, x).every((n) => !n.building));
  assert.equal(sim.padNeighbourBlocker(site, "pad", t), "A Landing Pad goes next to a Control Center or another pad");
});

test("rovers may drive across a pad", () => {
  const { sim, site, spot } = padWorld(loadSim);
  assert.ok(sim.build(site, "pad", spot));
  assert.equal(sim.passable(site, spot, { fog: "block" }), true);
  assert.equal(home(sim).outpost.tiles.includes(sim.tileIndex(site, spot)), true);
});

test("a pad goes only on flat ground: not on rocky ground or ice", () => {
  const { sim, site, spot } = padWorld(loadSim);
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
  const w = padWorld(loadSim);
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

test("a rover parked on a pad keeps ships off it, and can't park on a pad a ship is bound for", () => {
  const { sim, site, outpost, spot } = padReady();
  const s = sim.state.sites.indexOf(site);
  // A robotic rover beside the pad drives onto it and parks.
  const beside = sim.neighbors(site, spot).find((n) => !n.building && !sim.vehicleOn(site, n) && n.terrain !== "impassable");
  const v = sim.makeVehicle(s, sim.tileIndex(site, beside));
  v.autonomous = true;
  assert.equal(sim.act({ kind: "drive", vehicle: v.id, site: s, tile: sim.tileIndex(site, spot) }), null);
  steps(sim, 200);
  assert.equal(v.tile, sim.tileIndex(site, spot), "parked on the pad");
  assert.equal(sim.freePads(outpost).length, 0, "a pad with a rover on it isn't free");
  const ship = sim.scheduleDelivery({ cargo: { materials: 50 } }, 10);
  steps(sim, transitSteps(sim, 10) + 1);
  assert.equal(ship.status, "orbit", "no landing on the rover: it holds in orbit");
  // Moved off, the ship lands; and a rover can't be sent to stop on a reserved pad.
  assert.equal(sim.act({ kind: "drive", vehicle: v.id, site: s, tile: sim.tileIndex(site, beside) }), null);
  steps(sim, 200);
  assert.equal(ship.status, "landed");
  assert.equal(ship.pad, sim.tileIndex(site, spot));
  const next = sim.scheduleDelivery({ cargo: { materials: 50 } }, 10);
  assert.equal(next.pad, null, "the only pad is taken");
  assert.notEqual(sim.routeBlocker(v, site, spot), null, "a landed ship blocks the pad");
});

test("a rover can't be sent to stop on a pad a ship is coming down on", () => {
  const { sim, site, spot } = padReady();
  const s = sim.state.sites.indexOf(site);
  const beside = sim.neighbors(site, spot).find((n) => !n.building && !sim.vehicleOn(site, n) && n.terrain !== "impassable");
  const v = sim.makeVehicle(s, sim.tileIndex(site, beside));
  v.autonomous = true;
  const ship = sim.scheduleDelivery({ cargo: { materials: 50 } }, 10);
  assert.equal(ship.pad, sim.tileIndex(site, spot));
  assert.equal(sim.routeBlocker(v, site, spot), "A ship is coming down there: park beside the pad");
  assert.equal(sim.passable(site, spot, { fog: "block" }), false, "nor cross it, so it can't be stopped or run flat on it");
});

test("a rover already driving across a pad stops short when a ship reserves it", () => {
  const { sim, site, spot } = padReady();
  const s = sim.state.sites.indexOf(site);
  // Two free tiles beside the pad whose shortest way runs across it.
  const free = sim.neighbors(site, spot).filter((t) => !t.building && !sim.vehicleOn(site, t) && t.terrain !== "impassable" && t.terrain !== "rocky");
  const v = sim.makeVehicle(s, sim.tileIndex(site, free[0]));
  v.autonomous = true;
  let before = null, after = null;
  for (const a of free) for (const b of free) {
    if (before || sim.hexDistance(a, b) !== 2) continue;
    v.tile = sim.tileIndex(site, a);
    const plan = sim.planRoute(v, site, b);
    if (plan.path && plan.path.includes(sim.tileIndex(site, spot))) [before, after] = [a, b];
  }
  assert.ok(before, "a way across the pad");
  v.tile = sim.tileIndex(site, before);
  assert.equal(sim.act({ kind: "drive", vehicle: v.id, site: s, tile: sim.tileIndex(site, after) }), null);
  sim.scheduleDelivery({ cargo: { materials: 50 } }, 30);
  steps(sim, 200);
  assert.equal(v.tile, sim.tileIndex(site, before), "stopped before the pad");
  assert.equal(v.route, null);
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

test("what's unloaded from ships counts net: loading it back and unloading it again lands nothing", () => {
  const { sim } = padReady();
  const ship = sim.scheduleDelivery({ cargo: { materials: 200 } }, 1);
  steps(sim, transitSteps(sim, 1));
  const unload = (n) => sim.act({ kind: "ship-unload", ship: ship.id, resource: "materials", amount: n });
  assert.equal(unload(200), null);
  assert.equal(sim.state.stats.unloaded, 200);
  for (let i = 0; i < 3; i++) {
    assert.equal(sim.act({ kind: "ship-load", ship: ship.id, resource: "materials", amount: 50 }), null);
    assert.equal(unload(50), null);
  }
  assert.equal(sim.state.stats.unloaded, 200, "the same 50, shuffled, counts once");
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

// ---------- Flight maths (step 22) ----------

// A ballistic flight over a spherical, airless, non-rotating Mars, integrated
// numerically (RK4, 0.05 s steps) from a launch speed and angle: an
// independent check of the closed-form hop, returning its ground range (km)
// and time of flight (s).
function integrateHop(sim, v, gamma) {
  const mu = sim.MARS_MU, R = sim.MARS_RADIUS_KM;
  let s = [R, 0, v * Math.sin(gamma), v * Math.cos(gamma)];   // x (radial), y, vx, vy
  const f = ([x, y, vx, vy]) => { const r3 = Math.hypot(x, y) ** 3; return [vx, vy, (-mu * x) / r3, (-mu * y) / r3]; };
  const h = 0.05;
  let t = 0;
  for (;;) {
    const k1 = f(s), k2 = f(s.map((q, i) => q + (h / 2) * k1[i])), k3 = f(s.map((q, i) => q + (h / 2) * k2[i])), k4 = f(s.map((q, i) => q + h * k3[i]));
    const next = s.map((q, i) => q + (h / 6) * (k1[i] + 2 * k2[i] + 2 * k3[i] + k4[i]));
    t += h;
    if (Math.hypot(next[0], next[1]) < R && t > 1) {
      // Interpolate the moment it crosses the surface.
      const r0 = Math.hypot(s[0], s[1]) - R, r1 = Math.hypot(next[0], next[1]) - R, k = r0 / (r0 - r1);
      const x = s[0] + k * (next[0] - s[0]), y = s[1] + k * (next[1] - s[1]);
      return { range: R * Math.atan2(y, x), time: t - h + k * h };
    }
    s = next;
  }
}

test("the hop's launch speed is the circular speed halfway round, √(μ/R) ≈ 3.55 km/s", () => {
  const sim = loadSim();
  const half = Math.PI * sim.MARS_RADIUS_KM;
  assert.ok(Math.abs(sim.hopLaunchSpeed(half) - Math.sqrt(sim.MARS_MU / sim.MARS_RADIUS_KM)) < 1e-9);
  assert.ok(Math.abs(sim.hopLaunchSpeed(half) - 3.555) < 0.001);
  // Half a circular orbit at the surface: π √(R³/μ).
  assert.ok(Math.abs(sim.hopFlightSeconds(half) - Math.PI * Math.sqrt(sim.MARS_RADIUS_KM ** 3 / sim.MARS_MU)) < 1e-6);
});

test("the closed-form hop matches a numerically integrated trajectory: range, time, and minimum energy", () => {
  const sim = loadSim();
  for (const d of [437, 762, 1146, 2267, 5551]) {
    const psi = d / sim.MARS_RADIUS_KM, v = sim.hopLaunchSpeed(d), gamma = (Math.PI - psi) / 4;
    const flown = integrateHop(sim, v, gamma);
    assert.ok(Math.abs(flown.range - d) < 0.5, `${d} km: flew ${flown.range.toFixed(2)}`);
    assert.ok(Math.abs(flown.time - sim.hopFlightSeconds(d)) < 0.5, `${d} km: ${flown.time.toFixed(1)} s vs ${sim.hopFlightSeconds(d).toFixed(1)}`);
    // Any other launch angle at that speed falls short: it's the cheapest way there.
    for (const dg of [-0.05, 0.05]) assert.ok(integrateHop(sim, v, gamma + dg).range < d, `${d} km, angle ${dg}`);
  }
});

test("hop launch speeds match plan.md's table to 0.05 km/s", () => {
  const sim = loadSim();
  const km = (a, b) => sim.siteDistanceKm(sim.SITES[a], sim.SITES[b]);
  // plan.md § Where the sites are (recomputed in step 22 from the sourced coordinates).
  for (const [a, b, v] of [["ares-vallis", "oxia-planum", 1.24], ["acidalia", "ares-vallis", 1.60], ["acidalia", "oxia-planum", 1.67],
    ["acidalia", "chryse", 1.91], ["acidalia", "arcadia", 3.27]]) {
    assert.ok(Math.abs(sim.hopLaunchSpeed(km(a, b)) - v) < 0.05, `${a}–${b}: ${sim.hopLaunchSpeed(km(a, b)).toFixed(3)}`);
  }
});

test("the rocket equation: Δv = Isp g0 ln(m0/mf), split 3.5 : 1", () => {
  const sim = loadSim();
  const ve = sim.ENGINE.isp * sim.G0_KM;   // 3.530 km/s
  // Tsiolkovsky (e.g. Curtis, Orbital Mechanics for Engineering Students, ch. 11, rocket vehicle dynamics):
  // a Δv of ve · ln 2 doubles the mass, so 1 000 of ship needs 1 000 of propellant.
  const p = sim.propellantFor(1000, ve * Math.log(2));
  assert.ok(Math.abs(p.total - 1000) < 1e-9);
  assert.ok(Math.abs(p.lox / p.methane - 3.5) < 1e-12);
  // And back: the propellant gives the Δv asked for.
  for (const dv of [0.5, 2.546, 4.5, 6]) {
    const m = 4500, q = sim.propellantFor(m, dv);
    assert.ok(Math.abs(ve * Math.log((m + q.total) / m) - dv) < 1e-12, `${dv} km/s`);
  }
  // More payload, more propellant.
  assert.ok(sim.propellantFor(5000, 2.5).total > sim.propellantFor(4000, 2.5).total);
});

// ---------- Hops (step 22) ----------

// Acidalia (home) and Ares Vallis, each with a Control Center and a pad, a
// ship landed at home with full tanks and a week of supplies, and a rover
// parked beside its pad, empty of crew. With `far: false`, Ares Vallis is
// untouched: nobody has landed there.
function twoSites({ far: withFar = true } = {}) {
  const sim = loadSim();
  sim.createState({ ...sim.missionById("the-outpost"), sites: ["acidalia", "ares-vallis"], events: null, rovers: true, pads: true }, 3, "normal");
  const { site, outpost } = home(sim);
  for (const t of site.tiles) if (sim.isDiscovered(site, t) && !t.building) t.terrain = "regolith";
  for (const k of ["materials", "water", "food", "oxygen"]) outpost.resources[k] = 1e4;
  outpost.resources.power = outpost.powerCapacity;
  sim.state.credits = 1e4;
  // Home: a Control Center and a pad where the rules allow.
  const c = site.tiles.find((x) => !x.building && !sim.buildBlocker(site, "control", x) &&
    sim.neighbors(site, x).some((n) => !n.building && sim.neighbors(site, n).every((m) => m === x || !m.building)));
  assert.ok(sim.build(site, "control", c)); finish(c);
  const p = sim.neighbors(site, c).find((n) => !n.building && !sim.buildBlocker(site, "pad", n));
  assert.ok(sim.build(site, "pad", p)); finish(p);
  sim.refreshFlows(outpost);
  // Ares Vallis: an outpost of its own with a Control Center and a pad.
  const away = sim.state.sites[1];
  let far = null;
  if (withFar) {
    far = addOutpost(sim, [[20, 20, "control"], [21, 20, "pad"], [19, 20, "solar"]], { power: 100 }, 1);
    // Its ground round the pad explored and flat, as a pioneer landing leaves it.
    for (const t of sim.tilesWithin(away, sim.tileAt(away, 21, 20), 3)) {
      away.fog[sim.tileIndex(away, t)] = 1;
      if (!t.building) t.terrain = "regolith";
    }
    sim.refreshFlows(far);
    assert.ok(sim.landingControl(far));
  }
  // The ship lands at home, and gets full tanks and supplies.
  const ship = sim.scheduleDelivery({ cargo: { water: 100, food: 100, oxygen: 200 } }, 1);
  steps(sim, Math.round(1 / sim.SIM_STEP));
  assert.equal(ship.status, "landed");
  ship.tanks = { ...sim.SHIPS.cargo.tankCap };
  // A rover beside the pad.
  const r = site.tiles.find((x) => !x.building && !sim.buildBlocker(site, "rover", x));
  assert.ok(sim.build(site, "rover", r));
  const v = sim.spawnVehicle(site, r);
  const beside = sim.neighbors(site, p).find((n) => !n.building && !sim.vehicleOn(site, n));
  v.tile = sim.tileIndex(site, beside);
  v.cargo = { materials: 300, water: 40 };
  return { sim, site, outpost, away, far, ship, v, pad: p };
}

test("a hop flies a ship with crew and a rover to another site's pad, spending the rocket equation's propellant", () => {
  const { sim, ship, v, away, far } = twoSites();
  const watney = sim.state.crewMembers[0];
  assert.equal(sim.act({ kind: "board-ship", ship: ship.id, member: watney.arrival }), null);
  assert.equal(sim.act({ kind: "load-rover", ship: ship.id, vehicle: v.id }), null);
  assert.equal(v.aboard, ship.id);
  assert.equal(v.site, null);
  const cargoBefore = JSON.stringify(v.cargo), charge = v.charge;
  const plan = sim.flightPlan(ship, 1);
  assert.equal(plan.blocker, null);
  // Payload: the ship's cargo, the rover and its cargo, and the crew member.
  const payload = sim.shipCargoMass(ship) + sim.ROVER.mass + sim.cargoMass(v) + sim.CREW_MASS;
  assert.ok(Math.abs(sim.payloadMass(ship) - payload) < 1e-9);
  const expected = sim.propellantFor(sim.SHIPS.cargo.dry + payload, sim.hopDeltaV(plan.distKm));
  const tanks = { ...ship.tanks };
  assert.equal(sim.act({ kind: "fly", ship: ship.id, to: 1 }), null);
  assert.equal(ship.status, "hop");
  assert.ok(Math.abs(tanks.methane - ship.tanks.methane - expected.methane) < 1e-9);
  assert.ok(Math.abs(tanks.lox - ship.tanks.lox - expected.lox) < 1e-9);
  assert.equal(sim.shipOn(away, away.tiles[ship.pad]), ship, "its pad at Ares Vallis is reserved");
  steps(sim, Math.round(plan.time / sim.SIM_STEP) + 1);
  assert.equal(ship.status, "landed");
  assert.equal(ship.site, 1);
  assert.equal(sim.shipDock(ship), far);
  assert.equal(watney.location.kind, "ship", "the crew stay aboard until they leave");
  // The rover comes out as it went in.
  assert.equal(sim.act({ kind: "unload-rover", ship: ship.id, vehicle: v.id }), null);
  assert.equal(v.site, 1);
  assert.equal(JSON.stringify(v.cargo), cargoBefore);
  assert.equal(v.charge, charge);
  assert.equal(sim.dockOf(v), far);
  assert.equal(sim.act({ kind: "leave-ship", ship: ship.id, member: watney.arrival }), null);
  assert.equal(watney.location.outpost, far.id);
});

test("a hop with no working Control Center at its pad lands hard: it loses cargo, and crew there repair it before it flies", () => {
  const { sim, ship, far } = twoSites();
  ship.cargo = { water: 100, food: 100, oxygen: 200 };
  const plan = sim.flightPlan(ship, 1);
  assert.equal(sim.act({ kind: "fly", ship: ship.id, to: 1 }), null);
  const site = sim.state.sites[1];
  const control = site.tiles[far.tiles.find((i) => site.tiles[i].building.type === "control")].building;
  control.priority = "off";   // out of power on the way (set directly: the command refuses it now)
  sim.refreshFlows(far);
  const cargo = { ...ship.cargo };
  let said = [];
  for (let i = 0; i < Math.round(plan.time / sim.SIM_STEP) + 1; i++) {
    sim.updateGame();
    said.push(...sim.state.outbox.map((m) => m.text));
    sim.state.outbox.length = 0;
  }
  assert.equal(ship.status, "landed", "it doesn't wait");
  assert.equal(ship.damage, sim.HARD_LANDING.repair);
  for (const k of Object.keys(cargo)) {
    assert.ok(Math.abs(ship.cargo[k] - cargo[k] * (1 - sim.HARD_LANDING.cargoLoss)) < 1e-6, `lost ${k}`);
  }
  assert.ok(said.some((t) => /came down hard at Ares Vallis.*Lost 25 water, 25 food, 50 oxygen\. It needs repairs/.test(t)), said.join("\n"));
  ship.tanks = { ...sim.SHIPS.cargo.tankCap };
  assert.match(sim.flightPlan(ship, 0).blocker, /^Damaged in a hard landing: it needs \d+ s of repairs first$/);
  // Nobody at Ares Vallis yet: nothing gets repaired until someone's there.
  steps(sim, 10);
  assert.equal(ship.damage, sim.HARD_LANDING.repair);
  const m = sim.state.crewMembers[0];
  m.location = { kind: "outpost", outpost: far.id };
  steps(sim, 1);
  assert.equal(m.job.ship, ship.id, "a crew member takes the repair");
  steps(sim, Math.ceil(sim.HARD_LANDING.repair / sim.SIM_STEP) + 1);
  assert.equal(ship.damage, 0);
  assert.equal(sim.flightPlan(ship, 0).blocker, null, "fit to fly again");
});

test("crew at the outpost repair its buildings before a ship damaged in a hard landing", () => {
  const { sim, ship, far } = twoSites();
  const plan = sim.flightPlan(ship, 1);
  assert.equal(sim.act({ kind: "fly", ship: ship.id, to: 1 }), null);
  const site = sim.state.sites[1];
  const solar = site.tiles[far.tiles.find((i) => site.tiles[i].building.type === "solar")];
  site.tiles[far.tiles.find((i) => site.tiles[i].building.type === "control")].building.priority = "off";
  sim.refreshFlows(far);
  steps(sim, Math.round(plan.time / sim.SIM_STEP) + 1);
  assert.ok(ship.damage > 0);
  sim.startJob(solar, "repair", 5);   // a meteor hits the array after the landing
  const m = sim.state.crewMembers[0];
  m.location = { kind: "outpost", outpost: far.id };
  steps(sim, 1);
  assert.equal(m.job.tile.index, sim.tileIndex(site, solar), "the array first");
  assert.equal(m.job.ship, undefined);
  steps(sim, Math.ceil(5 / sim.SIM_STEP) + 1);
  assert.equal(m.job.ship, ship.id, "then the ship");
});

test("a hop with a working Control Center lands without damage or loss", () => {
  const { sim, ship } = twoSites();
  const cargo = JSON.stringify(ship.cargo);
  const plan = sim.flightPlan(ship, 1);
  assert.equal(sim.act({ kind: "fly", ship: ship.id, to: 1 }), null);
  steps(sim, Math.round(plan.time / sim.SIM_STEP) + 1);
  assert.equal(ship.status, "landed");
  assert.equal(ship.damage, 0);
  assert.equal(JSON.stringify(ship.cargo), cargo);
});

test("a Control Center can't be switched off or demolished while a ship is on its way to its outpost's pad, unless another one works", () => {
  const { sim, ship, far } = twoSites();
  const site = sim.state.sites[1];
  const cc = site.tiles[far.tiles.find((i) => site.tiles[i].building.type === "control")];
  assert.equal(sim.priorityBlocker(site, cc, "off"), null, "nothing on its way: it can go off");
  assert.equal(sim.act({ kind: "fly", ship: ship.id, to: 1 }), null);
  const why = "A ship is on its way to this outpost's pad: keep its Control Center working";
  assert.equal(sim.priorityBlocker(site, cc, "off"), why);
  assert.equal(sim.priorityBlocker(site, cc, "low"), null, "a lower priority is still allowed");
  assert.equal(sim.controlNeededBlocker(site, cc), why, "nor can it be demolished");
  ship.eta = sim.state.tick;   // land it now
  steps(sim, 2);
  assert.equal(ship.status, "landed");
  assert.equal(sim.priorityBlocker(site, cc, "off"), null, "once it's down, it can go off");
});

test("hop blockers: propellant, fuelling, a pad to land on, a rover beside the pad with nobody in it", () => {
  const { sim, ship, v, far, site, pad } = twoSites();
  ship.tanks = { methane: 10, lox: 10 };
  assert.match(sim.flightPlan(ship, 1).blocker, /^Needs \d+ methane and \d+ LOX, has 10 and 10$/);
  ship.fuelling = true;   // still filling: the shortfall is what matters, not the pump
  assert.match(sim.flightPlan(ship, 1).blocker, /^Needs \d+ methane/);
  ship.fuelling = false;
  ship.tanks = { ...sim.SHIPS.cargo.tankCap };
  ship.fuelling = true;
  assert.equal(sim.flightPlan(ship, 1).blocker, "Stop fuelling first");
  ship.fuelling = false;
  sim.state.sites[1].tiles[far.tiles.find((i) => sim.state.sites[1].tiles[i].building.type === "control")].building.priority = "off";
  sim.refreshFlows(far); sim.refreshFlows(far);
  assert.equal(sim.flightPlan(ship, 1).blocker, "Nowhere to land at Ares Vallis: no free Landing Pad with a working Control Center");
  assert.equal(sim.flightPlan(ship, 0).blocker, "It's already here");
  // A rover away from the pad can't be loaded; one with crew aboard can't either.
  const t = sim.vehicleTile(v);
  v.tile = sim.tileIndex(site, site.tiles.find((x) => !x.building && !sim.vehicleOn(site, x) && sim.hexDistance(x, pad) > 2));
  assert.equal(sim.loadRoverBlocker(ship, v), "Park the rover next to the pad to load it");
  v.tile = sim.tileIndex(site, t);
  sim.state.crewMembers[0].location = { kind: "vehicle", vehicle: v.id };
  assert.equal(sim.loadRoverBlocker(ship, v), "The crew have to leave the rover first: they fly in the ship's seats");
});

test("crew aboard a ship live off its cargo, and step out at its outpost when it runs out", () => {
  const { sim, ship, outpost } = twoSites();
  const m = sim.state.crewMembers[0];
  assert.equal(sim.act({ kind: "board-ship", ship: ship.id, member: m.arrival }), null);
  const o2 = ship.cargo.oxygen;
  steps(sim, 20);
  assert.ok(ship.cargo.oxygen < o2, "they breathe the ship's oxygen");
  ship.cargo.oxygen = 0.001;
  steps(sim, 2);
  assert.equal(m.location.kind, "outpost");
  assert.equal(m.location.outpost, outpost.id);
});

test("boarding a ship needs a seat and supplies", () => {
  const { sim, ship } = twoSites();
  const m = sim.state.crewMembers[0];
  ship.cargo = {};
  assert.match(sim.boardShipBlocker(ship, m), /^Load supplies first:/);
});

test("a save keeps crew and rovers aboard a ship in flight", () => {
  const { sim, ship, v } = twoSites();
  sim.act({ kind: "board-ship", ship: ship.id, member: 0 });
  sim.act({ kind: "load-rover", ship: ship.id, vehicle: v.id });
  sim.act({ kind: "fly", ship: ship.id, to: 1 });
  const json = sim.serialize(sim.state);
  const other = loadSim();
  const restored = other.restore(json);
  assert.equal(JSON.stringify(restored.ships), JSON.stringify(sim.state.ships));
  assert.equal(JSON.stringify(restored.vehicles), JSON.stringify(sim.state.vehicles));
  assert.equal(restored.crewMembers[0].location.kind, "ship");
});

// ---------- Pioneer landings (step 22) ----------

// Two sites, Acidalia with a fuelled ship on its pad, and Ares Vallis untouched.
function pioneerWorld() {
  const w = twoSites({ far: false });
  w.ship.cargo.materials = 500;
  return w;
}

test("no pioneer landing without working crew aboard: nobody could build its pad", () => {
  const { sim, ship } = pioneerWorld();
  assert.equal(sim.pioneerAllowed(1), true);
  assert.match(sim.flightPlan(ship, 1).blocker, /needs working crew aboard/);
  assert.equal(sim.act({ kind: "fly", ship: ship.id, to: 1 }), sim.flightPlan(ship, 1).blocker);
  const watney = sim.state.crewMembers[0];
  assert.equal(sim.act({ kind: "board-ship", ship: ship.id, member: watney.arrival }), null);
  watney.retired = true;   // retired crew don't build
  assert.match(sim.flightPlan(ship, 1).blocker, /needs working crew aboard/);
  watney.retired = false;
  assert.equal(sim.flightPlan(ship, 1).blocker, null);
});

test("a pioneer landing: once, on the landing zone, revealing it; then a Control Center founds the outpost from the ship's cargo", () => {
  const { sim, ship, away } = pioneerWorld();
  const watney = sim.state.crewMembers[0];
  assert.equal(sim.act({ kind: "board-ship", ship: ship.id, member: watney.arrival }), null);
  assert.equal(sim.pioneerAllowed(1), true);
  const plan = sim.flightPlan(ship, 1);
  assert.equal(plan.blocker, null);
  assert.equal(sim.act({ kind: "fly", ship: ship.id, to: 1 }), null);
  const zone = sim.landingZoneTile(away);
  assert.equal(ship.pad, sim.tileIndex(away, zone));
  assert.equal(sim.pioneerAllowed(1), false, "only one at a time");
  steps(sim, Math.round(plan.time / sim.SIM_STEP) + 1);
  assert.equal(ship.status, "landed");
  assert.equal(ship.pioneer, true);
  assert.ok(sim.isDiscovered(away, zone));
  assert.ok(sim.tilesWithin(away, zone, 4).every((t) => sim.isDiscovered(away, t)), "radius 4 revealed");
  assert.equal(sim.shipDock(ship), null);
  assert.equal(sim.leaveShipBlocker(ship, watney), "There's no outpost here yet: the crew stay with the ship");
  assert.equal(sim.fuelBlocker(ship, true), "The pumps need a working Control Center", "no outpost, no pumps, and no throw");
  ship.tanks = { ...sim.SHIPS.cargo.tankCap };
  assert.equal(sim.flightPlan(ship, 0).blocker, "Needs a Landing Pad under it before it can take off");
  // Beside the ship, only a Control Center; under it, only a pad.
  for (const t of sim.neighbors(away, zone)) t.terrain = "regolith";
  const beside = sim.neighbors(away, zone)[0];
  assert.equal(sim.buildBlocker(away, "habitat", beside), "Keep clear of the ship: only a Control Center goes beside it, and its Landing Pad under it");
  assert.equal(sim.buildBlocker(away, "solar", zone), "The ship is standing there: only its Landing Pad goes under it");
  const materials = ship.cargo.materials;
  assert.equal(sim.buildBlocker(away, "control", beside), null);
  assert.equal(sim.act({ kind: "build", site: 1, tile: sim.tileIndex(away, beside), type: "control" }), null);
  const outpost = sim.outpostOf(away, beside);
  assert.ok(outpost, "founded");
  assert.equal(ship.cargo.materials, materials - sim.BUILDINGS.control.cost.materials, "paid from the ship's cargo");
  assert.equal(watney.location.kind, "outpost", "stepped out to build it");
  assert.equal(sim.shipDock(ship), outpost, "docked beside it, as a rover");
  // The pad under the ship, paid from the docked ship's cargo too.
  assert.equal(sim.buildBlocker(away, "pad", zone), null);
  assert.equal(sim.act({ kind: "build", site: 1, tile: sim.tileIndex(away, zone), type: "pad" }), null);
  assert.equal(sim.flightPlan(ship, 0).blocker, "Needs a Landing Pad under it before it can take off", "until it's finished");
  finish(beside); finish(zone);
  outpost.resources.power = 100;
  sim.refreshFlows(outpost);
  assert.equal(sim.flightPlan(ship, 0).blocker, null, "and now it can fly home");
});

test("no pioneer landing where anything stands within two tiles of the zone, or an outpost exists", () => {
  const { sim, away } = pioneerWorld();
  const zone = sim.landingZoneTile(away);
  const near = sim.tilesWithin(away, zone, 2).find((t) => t !== zone);
  near.building = sim.makeBuilding("solar");
  assert.equal(sim.pioneerAllowed(1), false);
  near.building = null;
  assert.equal(sim.pioneerAllowed(1), true);
  assert.equal(sim.pioneerAllowed(0), false, "home has an outpost");
});

// ---------- The station in orbit (step 23) ----------

test("a flight to the station climbs 3.9 km/s on Mars-made propellant, and comes back refuelled for the descent", () => {
  const { sim, ship, outpost } = twoSites();
  const dv = sim.orbitDeltaV();
  // √(μ/R) + losses: 3.555 + 0.35, against Polsgrove et al.'s 3.901 km/s powered ascent.
  assert.ok(Math.abs(dv - 3.905) < 0.002, `${dv}`);
  const plan = sim.flightPlan(ship, "orbit");
  assert.equal(plan.blocker, null);
  const need = sim.propellantFor(sim.SHIPS.cargo.dry + sim.payloadMass(ship), dv);
  const tanks = { ...ship.tanks };
  assert.equal(sim.act({ kind: "fly", ship: ship.id, to: "orbit" }), null);
  assert.equal(ship.status, "station");
  assert.ok(Math.abs(tanks.methane - ship.tanks.methane - need.methane) < 1e-9);
  // Its pad stays its own while it's away.
  const site = sim.state.sites[ship.site];
  assert.equal(sim.shipOn(site, site.tiles[ship.pad]), ship);
  // Run the tanks dry in orbit: the station fills them for the descent.
  ship.tanks = { methane: 0, lox: 0 };
  steps(sim, Math.round(sim.STATION_TRIP / sim.SIM_STEP) + 1);
  assert.equal(ship.status, "landed");
  assert.equal(sim.shipDock(ship), outpost);
  const descent = sim.propellantFor(sim.SHIPS.cargo.dry + sim.payloadMass(ship), sim.LANDING_DV);
  assert.ok(Math.abs(ship.tanks.methane - descent.methane) < 1e-9);
});

test("the climb needs its propellant aboard", () => {
  const { sim, ship } = twoSites();
  ship.tanks = { methane: 100, lox: 300 };
  assert.match(sim.flightPlan(ship, "orbit").blocker, /^Needs \d+ methane and \d+ LOX, has 100 and 300$/);
});

test("crew rotation: with pads, a member at the dose limit retires, stops work, and goes home only from the station", () => {
  const { sim, ship, outpost } = twoSites();
  sim.state.mission = { ...sim.state.mission, deliveries: "pad" };
  const m = sim.addCrewMember(outpost);
  m.dose = sim.DOSE_LIMIT;
  steps(sim, 1);
  assert.equal(m.retired, true);
  assert.ok(sim.state.crewMembers.includes(m), "still on Mars");
  steps(sim, 1);
  assert.equal(m.job, null, "out of the work roster");
  assert.equal(sim.act({ kind: "board-ship", ship: ship.id, member: m.arrival }), null);
  assert.equal(sim.act({ kind: "fly", ship: ship.id, to: "orbit" }), null);
  const crew = sim.state.crew;
  steps(sim, Math.round(sim.STATION_TRIP / sim.SIM_STEP) + 1);
  assert.equal(sim.state.crew, crew - 1);
  assert.ok(!sim.state.crewMembers.includes(m));
  assert.equal(sim.state.stats.left.at(-1).name, m.name);
});

test("with drops, a member at the dose limit still goes home at once", () => {
  const { sim, outpost } = twoSites();
  const m = sim.addCrewMember(outpost);
  m.dose = sim.DOSE_LIMIT;
  steps(sim, 1);
  assert.ok(!sim.state.crewMembers.includes(m));
});

test("evacuation: in a mission that allows it, lifting every crew member to the station ends the run", () => {
  const { sim, ship } = twoSites();
  sim.state.mission = { ...sim.state.mission, evacuation: true };
  for (const m of sim.state.crewMembers) assert.equal(sim.act({ kind: "board-ship", ship: ship.id, member: m.arrival }), null);
  assert.equal(sim.act({ kind: "fly", ship: ship.id, to: "orbit" }), null);
  assert.equal(sim.state.over, "evacuated");
  // Without the rule, it's just a flight.
  const w = twoSites();
  w.sim.act({ kind: "board-ship", ship: w.ship.id, member: 0 });
  w.sim.act({ kind: "fly", ship: w.ship.id, to: "orbit" });
  assert.equal(w.sim.state.over, null);
});

// ---------- Orders from Earth (step 23) ----------

test("an order is paid at once, refused past the hold, seats or credits, and lands after its transit", () => {
  const { sim, outpost } = padReady();
  sim.state.credits = 2000;
  assert.match(sim.orderBlocker({ crate: 31 }), /^Too heavy for one ship: 6200 of 6000$/);
  assert.equal(sim.orderBlocker({ crew: 5 }), "One ship seats 4");
  assert.equal(sim.orderBlocker({ nuclear: 5 }), "Not enough credits: 2250 needed");
  assert.equal(sim.orderBlocker({ bogus: 1 }), "Not in the catalogue");
  assert.equal(sim.orderBlocker({}), "Nothing ordered");
  outpost.resources.materials = 0;
  assert.equal(sim.act({ kind: "order", items: { crate: 2, nuclear: 1 } }), null);
  assert.equal(sim.state.credits, 2000 - 2 * sim.ORDERS.crate.credits - sim.ORDERS.nuclear.credits);
  const ship = sim.state.ships.at(-1);
  steps(sim, Math.round(sim.ORDER_TRANSIT / sim.SIM_STEP) - 1);
  assert.equal(ship.status, "inbound");
  steps(sim, 1);
  assert.equal(ship.status, "landed");
  assert.equal(ship.cargo.materials, 400);
  assert.equal(outpost.kits.nuclear, 1, "the kit went into the outpost");
});

test("a kit builds its building without its cost, once", () => {
  const { sim, site, outpost } = padReady();
  outpost.kits.nuclear = 1;
  outpost.resources.materials = 0;
  sim.state.credits = 0;
  const t = site.tiles.find((x) => !x.building && !sim.vehicleOn(site, x) && sim.isDiscovered(site, x) &&
    sim.outpostNear(site, x) && !sim.padNeighbourBlocker(site, "nuclear", x));
  assert.equal(sim.buildBlocker(site, "nuclear", t), null);
  assert.equal(sim.act({ kind: "build", site: 0, tile: sim.tileIndex(site, t), type: "nuclear" }), null);
  assert.equal(outpost.kits.nuclear, 0);
  assert.equal(sim.state.credits, 0, "nothing paid");
  const u = site.tiles.find((x) => !x.building && !sim.vehicleOn(site, x) && sim.isDiscovered(site, x) &&
    sim.outpostNear(site, x) && !sim.padNeighbourBlocker(site, "nuclear", x));
  assert.equal(sim.buildBlocker(site, "nuclear", u), "Not enough resources", "the kit is used up");
});

test("cancelling a building started from a kit gives the kit back, not its cost", () => {
  const { sim, site, outpost } = padReady();
  outpost.kits.nuclear = 1;
  outpost.resources.materials = 0;
  sim.state.credits = 0;
  const t = site.tiles.find((x) => !x.building && !sim.vehicleOn(site, x) && sim.isDiscovered(site, x) &&
    sim.outpostNear(site, x) && !sim.padNeighbourBlocker(site, "nuclear", x));
  const at = { site: 0, tile: sim.tileIndex(site, t) };
  assert.equal(sim.act({ kind: "build", ...at, type: "nuclear" }), null);
  assert.equal(sim.act({ kind: "cancel", ...at }), null);
  assert.equal(outpost.kits.nuclear, 1, "the kit is back");
  assert.equal(outpost.resources.materials, 0, "no materials it never paid");
  assert.equal(sim.state.credits, 0, "no credits it never paid");
});

test("no kit can be ordered for a building the mission hasn't got", () => {
  const sim = loadSim();
  sim.createState(sim.missionById("pad"), 3, "normal");
  sim.state.credits = 5000;
  assert.equal(sim.buildingUnlocked("rover"), false);
  assert.equal(sim.orderBlocker({ rover: 1 }), "There's no Rover in this mission");
  assert.equal(sim.orderBlocker({ crate: 1, rover: 1 }), "There's no Rover in this mission");
  assert.equal(sim.orderBlocker({ nuclear: 1 }), null, "a Nuclear Generator it has");
});

test("orders need deliveries by pad", () => {
  const sim = roverWorld(loadSim);
  assert.equal(sim.orderBlocker({ crate: 1 }), "Orders from Earth come by ship: not in this mission");
});

test("crew with no Habitat bed sleep aboard a ship on the pad; once it leaves, they spend the night outside", async () => {
  const { setLocalTime } = await import("./helpers.mjs");
  const { sim, outpost } = padReady();
  const beds = sim.buildings(outpost).filter((t) => t.building.type === "habitat").length * sim.BUILDINGS.habitat.crew;
  const ship = sim.scheduleDelivery({ crew: beds - sim.crewAt(outpost).length + 1 }, 1);   // one more than the beds
  steps(sim, transitSteps(sim, 1) + 1);
  assert.equal(ship.status, "landed");
  const crew = sim.crewAt(outpost);
  assert.equal(crew.length, beds + 1);
  const places = sim.assignBeds(outpost);
  const aboard = crew.filter((m) => places.get(m) && places.get(m).ship === ship.id);
  assert.equal(aboard.length, 1, "the one without a Habitat bed sleeps aboard");
  const m = aboard[0];
  for (const x of crew) x.health = 80;
  setLocalTime(sim, 0.95);   // night
  steps(sim, 20);
  assert.ok(m.health > 80, "asleep on the ship, they recover");
  // The ship lifts off for the station: now they've nowhere to sleep.
  ship.tanks = { ...sim.SHIPS.cargo.tankCap };
  assert.equal(sim.act({ kind: "fly", ship: ship.id, to: "orbit" }), null);
  assert.equal(sim.assignBeds(outpost).get(m), undefined);
  const before = m.health;
  setLocalTime(sim, 0.95);
  steps(sim, 20);
  assert.ok(m.health < before - 0.9, `a night outside hurts: ${before} → ${m.health}`);
  assert.ok(sim.state.stats.damage.outside > 0, "and the debrief can say why");
  // By day, outside or not, nobody's hurt.
  setLocalTime(sim, 0.5);
  const day = m.health;
  steps(sim, 20);
  assert.ok(m.health >= day, "no harm by day");
});

test("a rover docked at the outpost has beds in its cabin for the outpost's crew", () => {
  const { sim, outpost, site, spot } = padReady();
  const habitats = sim.buildings(outpost).filter((t) => t.building.type === "habitat");
  for (const t of habitats) t.building.disabled = 999;   // no Habitat beds at all
  const v = sim.makeVehicle(sim.state.sites.indexOf(site), sim.tileIndex(site, spot));   // parked beside the outpost
  assert.equal(sim.dockOf(v), outpost);
  const places = sim.assignBeds(outpost);
  const crew = sim.crewAt(outpost);
  assert.ok(crew.slice(0, sim.ROVER.seats).every((m) => places.get(m) && places.get(m).vehicle === v.id));
});
