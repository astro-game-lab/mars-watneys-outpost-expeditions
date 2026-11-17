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
