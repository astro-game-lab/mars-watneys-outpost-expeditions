// Outposts on the map (D11): a crewed rover founds a new outpost, paid for
// from its cargo; a building that touches two outposts merges them; nothing
// ever splits one. Each outpost keeps its own stores.

import test from "node:test";
import assert from "node:assert/strict";
import { home, roverWorld, addRover, addOutpost } from "./helpers.mjs";
import { loadSim, snapshot } from "./load-sim.mjs";

const steps = (sim, n) => { for (let i = 0; i < n; i++) { sim.updateGame(); sim.state.outbox.length = 0; } };

// Watney in a rover with materials and supplies, driven 12 tiles east of the
// outpost into open ground: parked away from every building.
function outThere() {
  const sim = roverWorld(loadSim, { open: true });
  const v = addRover(sim);
  v.cargo = { water: 30, food: 30, oxygen: 30, materials: 200 };
  assert.equal(sim.act({ kind: "board", vehicle: 0, member: 0 }), null);
  const { site } = home(sim);
  const at = sim.vehicleTile(v);
  assert.equal(sim.act({ kind: "drive", vehicle: 0, site: 0, tile: sim.tileIndex(site, sim.tileAt(site, at.col + 12, at.row)) }), null);
  while (v.route) steps(sim, 1);
  assert.equal(sim.dockOf(v), null);
  // A free tile beside the rover, for the first building.
  const spot = sim.neighbors(site, sim.vehicleTile(v)).find((t) => !t.building && !sim.vehicleOn(site, t));
  return { sim, v, site, spot };
}

const at = (sim, site, t) => ({ site: 0, tile: sim.tileIndex(site, t) });

test("a building beside a crewed rover founds a new outpost, paid for from the rover's cargo", () => {
  const { sim, v, site, spot } = outThere();
  const credits = sim.state.credits, homeStores = { ...home(sim).outpost.resources };
  assert.equal(sim.buildBlocker(site, "solar", spot), null);
  assert.equal(sim.act({ kind: "build", ...at(sim, site, spot), type: "solar" }), null);
  assert.equal(sim.state.outposts.length, 2);
  const o = sim.state.outposts[1];
  assert.equal(sim.outpostOf(site, spot), o);
  assert.equal(v.cargo.materials, 200 - sim.BUILDINGS.solar.cost.materials);
  assert.equal(sim.state.credits, credits - sim.BUILDINGS.solar.cost.credits);
  assert.deepEqual({ ...o.resources }, { water: 0, food: 0, oxygen: 0, power: 0, materials: 0, methane: 0, lox: 0 });
  assert.deepEqual({ ...home(sim).outpost.resources }, homeStores, "home pays nothing");
  assert.equal(o.name, "Outpost 2");
  assert.equal(sim.dockOf(v), o, "the rover is docked at its new outpost");
  // The next building joins it. Its own stores are empty, so it's paid for
  // from the materials in the rover docked there.
  const next = sim.neighbors(site, spot).find((t) => !t.building && !sim.vehicleOn(site, t) && sim.outpostNear(site, t) === o);
  const left = v.cargo.materials;
  assert.equal(sim.act({ kind: "build", ...at(sim, site, next), type: "solar" }), null);
  assert.equal(v.cargo.materials, left - sim.BUILDINGS.solar.cost.materials);
  assert.equal(o.resources.materials, 0);
  v.cargo.materials = 0;
  const third = sim.neighbors(site, next).find((t) => !t.building && !sim.vehicleOn(site, t) && sim.outpostNear(site, t) === o);
  assert.equal(sim.buildBlocker(site, "solar", third), "Not enough resources", "nothing left aboard either");
});

test("founding needs crew aboard, enough cargo, and a building that can stand on its own", () => {
  const { sim, v, site, spot } = outThere();
  assert.equal(sim.buildBlocker(site, "rover", spot), "A Rover has to be built at an outpost");
  assert.equal(sim.buildBlocker(site, "lab", spot), "Must touch a Habitat");
  v.cargo.materials = 10;
  assert.equal(sim.buildBlocker(site, "solar", spot), "A new outpost is built from the rover's cargo: it needs 20 materials aboard");
  v.cargo.materials = 200;
  sim.state.crewMembers[0].location = { kind: "outpost", outpost: 0 };   // nobody aboard now
  assert.equal(sim.buildBlocker(site, "solar", spot), "Must be next to an outpost, or next to a crewed rover");
});

test("a new outpost is named after the feature it's built by", () => {
  const { sim, site, spot } = outThere();
  site.features = [{ kind: "ice-field", centre: [spot.col + 2, spot.row], radius: 3 }];
  assert.equal(sim.act({ kind: "build", ...at(sim, site, spot), type: "water" }), null);
  assert.equal(sim.state.outposts[1].name, "Ice Field Outpost");
  assert.equal(sim.act({ kind: "rename", outpost: 1, name: "  Camp Ice  " }), null);
  assert.equal(sim.state.outposts[1].name, "Camp Ice");
  assert.equal(sim.act({ kind: "rename", outpost: 1, name: "Home" }), "Another outpost has that name");
  assert.equal(sim.act({ kind: "rename", outpost: 1, name: " " }), "A name needs at least one letter");
  assert.equal(sim.act({ kind: "rename", outpost: 7, name: "X" }), "No such outpost");
  assert.equal(sim.act({ kind: "rename", outpost: 1, name: "<svg onload=alert(1)>" }), "No < > & or \" in a name", "no markup, even from a replay file");
  assert.equal(sim.act({ kind: "rename", outpost: 1, name: "Watney's Camp" }), null, "an apostrophe is fine");
});

// A second outpost one free tile away from the home outpost's edge, and that tile.
function twoApart(sim) {
  const { site, outpost } = home(sim);
  for (const t of site.tiles) if (sim.isDiscovered(site, t) && !t.building) t.terrain = "regolith";
  for (const gap of site.tiles.filter((t) => !sim.buildBlocker(site, "solar", t))) {
    const far = sim.neighbors(site, gap).find((x) => !x.building && sim.isDiscovered(site, x) &&
      sim.neighbors(site, x).every((n) => !n.building || n === gap));
    if (!far) continue;
    const other = addOutpost(sim, [[far.col, far.row, "battery"]], { water: 70, food: 11, oxygen: 23, power: 40, materials: 300 });
    return { site, outpost, other, gap };
  }
  throw new Error("no gap");
}

test("a building that touches two outposts merges them: stores, batteries, buildings and crew add up exactly", () => {
  const sim = roverWorld(loadSim);
  const { site, outpost, other, gap } = twoApart(sim);
  const m = sim.addCrewMember(other);
  const before = { ...outpost.resources }, theirs = { ...other.resources };
  const tiles = [...outpost.tiles, ...other.tiles];
  const cost = sim.BUILDINGS.solar.cost;
  assert.match(sim.act({ kind: "build", ...at(sim, site, gap), type: "solar" }) ?? "ok", /^ok$/);
  for (const k of Object.keys(before)) {
    assert.equal(outpost.resources[k], before[k] + theirs[k] - (cost[k] || 0), k);
    assert.equal(other.resources[k], 0, k);
  }
  assert.deepEqual([...outpost.tiles], [...tiles, sim.tileIndex(site, gap)].sort((a, b) => a - b));
  assert.deepEqual([...other.tiles], []);
  assert.equal(other.mergedInto, outpost.id);
  assert.equal(outpost.baseCapacity, 2 * sim.POWER_CAPACITY);
  assert.equal(m.location.outpost, outpost.id, "its crew live at the merged outpost now");
  assert.deepEqual([...sim.liveOutposts()].map((o) => o.id), [0]);
});

test("a merged outpost never acts again", () => {
  const sim = roverWorld(loadSim);
  const { site, other, gap } = twoApart(sim);
  assert.ok(sim.build(site, "solar", gap));
  steps(sim, 200);
  assert.deepEqual({ ...other.rates }, {});
  assert.ok(Object.values(other.resources).every((x) => x === 0));
  assert.equal(other.jobsWaiting, 0);
});

test("an outpost's sampling in progress carries on after a merge", () => {
  const sim = roverWorld(loadSim);
  const { site, outpost, other, gap } = twoApart(sim);
  other.sampling = { tile: 0, work: 4, total: 10 };   // part done
  assert.ok(sim.build(site, "solar", gap));
  assert.equal(other.mergedInto, outpost.id);
  assert.deepEqual(outpost.sampling, { tile: 0, work: 4, total: 10 });
  assert.equal(other.sampling, null);
});

test("a merged outpost's name is free to take", () => {
  const sim = roverWorld(loadSim);
  const { site, outpost, other, gap } = twoApart(sim);
  assert.equal(sim.renameBlocker(outpost, other.name), "Another outpost has that name");
  assert.ok(sim.build(site, "solar", gap));
  assert.equal(other.mergedInto, outpost.id);
  assert.equal(sim.act({ kind: "rename", outpost: outpost.id, name: other.name }), null);
});

test("crew move between outposts by rover, and each outpost's stores are its own", () => {
  const { sim, v, site, spot } = outThere();
  assert.equal(sim.act({ kind: "build", ...at(sim, site, spot), type: "solar" }), null);
  const camp = sim.state.outposts[1];
  // With nobody at the new outpost, the driver stepped out to build it.
  assert.equal(sim.state.crewMembers[0].location.kind, "outpost");
  assert.equal(sim.state.crewMembers[0].location.outpost, camp.id);
  assert.equal(sim.crewIn(v).length, 0);
  assert.equal(sim.act({ kind: "unload", vehicle: 0, resource: "water", amount: 25 }), null);
  assert.ok(camp.resources.water > 20, `the camp's water: ${camp.resources.water}`);
  steps(sim, 10 / sim.SIM_STEP);
  // Home has nobody now, so nobody drinks there; the camp's crew drink the camp's water.
  assert.equal(sim.crewNeed(home(sim).outpost, "water"), 0);
  assert.equal(camp.rates.water, -sim.crewNeed(camp, "water"), "the camp's only water use is its crew's");
  assert.ok(camp.resources.water < 25);
});

for (const seed of [1, 2, 3]) {
  test(`no action ever splits an outpost, with two outposts on the site (seed ${seed})`, () => {
    const sim = roverWorld(loadSim);
    const { site } = twoApart(sim);
    const rng = sim.createRng(seed * 7717);
    const pick = (list) => list[Math.floor(sim.rngNext(rng) * list.length)];
    const types = ["solar", "battery", "mine", "water", "shield"];
    const connected = (o) => {
      const tiles = sim.buildings(o);
      if (!tiles.length) return true;
      const seen = new Set([tiles[0]]), stack = [tiles[0]];
      while (stack.length) for (const n of sim.neighbors(site, stack.pop())) if (tiles.includes(n) && !seen.has(n)) { seen.add(n); stack.push(n); }
      return seen.size === tiles.length;
    };
    for (let i = 0; i < 300; i++) {
      for (const o of sim.liveOutposts()) o.resources.materials = 1e6;
      sim.state.credits = 1e6;
      const built = site.tiles.filter((t) => t.building);
      if (sim.rngNext(rng) < 0.55) {
        const type = pick(types);
        const free = site.tiles.filter((t) => !sim.buildBlocker(site, type, t));
        if (free.length) sim.build(site, type, pick(free));
      } else {
        const t = pick(built);
        if (t.building.construct > 0) sim.cancel(site, t);
        else sim.demolish(site, t);
      }
      if (sim.rngNext(rng) < 0.3) {
        const sites = site.tiles.filter((t) => t.building && t.building.construct > 0);
        if (sites.length) pick(sites).building.construct = 0;
      }
      const all = sim.state.outposts.flatMap((o) => [...o.tiles]).sort((a, b) => a - b);
      assert.equal(snapshot(all), snapshot(site.tiles.flatMap((t, k) => (t.building ? [k] : []))), `move ${i}: every building in exactly one outpost`);
      for (const o of sim.liveOutposts()) assert.ok(connected(o), `move ${i}: ${o.name} split`);
    }
  });
}

test("found, unload, drive home with cargo: a save mid-haul carries on exactly", () => {
  const run = (saveAt) => {
    const { sim, v, site, spot } = outThere();
    assert.equal(sim.act({ kind: "build", ...at(sim, site, spot), type: "solar" }), null);
    // The driver stepped out to build it; back aboard for the haul home.
    assert.equal(sim.act({ kind: "board", vehicle: 0, member: 0 }), null);
    // Head home along the explored swath, past the outpost's edge.
    const homeEdge = site.tiles.find((t) => sim.isDiscovered(site, t) && !t.building && sim.outpostNear(site, t) === home(sim).outpost &&
      !sim.routeBlocker(v, site, t));
    assert.equal(sim.act({ kind: "drive", vehicle: 0, site: 0, tile: sim.tileIndex(site, homeEdge) }), null);
    for (let i = 0; i < 300; i++) {
      if (i === saveAt) sim.restore(sim.serialize(sim.state));
      steps(sim, 1);
    }
    assert.equal(sim.state.vehicles[0].route, null, "home");   // a restore makes a new state
    const { mission, events, specs, climate, outbox, ...played } = sim.state;
    return sim.canonicalJson(played);
  };
  assert.equal(run(40), run(-1));
});

test("building beside a crewed rover with nobody outside steps one crew member out to build it", () => {
  const { sim, v, site, spot } = outThere();
  const two = sim.addCrewMember(home(sim).outpost);
  two.location = { kind: "vehicle", vehicle: v.id };
  const said = [];
  assert.equal(sim.act({ kind: "build", ...at(sim, site, spot), type: "solar" }), null);
  said.push(...sim.state.outbox.map((m) => m.text || ""));
  const camp = sim.state.outposts[1];
  assert.deepEqual([...sim.crewAt(camp).map((m) => m.name)], ["Watney"], "one steps out, the first aboard");
  assert.deepEqual([...sim.crewIn(v).map((m) => m.name)], [two.name], "the other stays aboard");
  assert.ok(said.some((t) => /Watney stepped out of the rover to build the Solar Array/.test(t)), said.join(" | "));
  // They build it, and stay: a second building beside the outpost steps nobody else out.
  while (spot.building.construct > 0) steps(sim, 1);
  assert.equal(sim.crewAt(camp).length, 1);
  camp.resources.materials = 100;
  const next = sim.neighbors(site, spot).find((t) => !sim.buildBlocker(site, "solar", t) && sim.outpostNear(site, t) === camp);
  assert.equal(sim.act({ kind: "build", ...at(sim, site, next), type: "solar" }), null);
  assert.equal(sim.crewIn(v).length, 1);
});

test("crew at an outpost with empty stores breathe from the rover docked there", () => {
  const { sim, v, site, spot } = outThere();
  assert.equal(sim.act({ kind: "build", ...at(sim, site, spot), type: "solar" }), null);
  const camp = sim.state.outposts[1], w = sim.state.crewMembers[0];
  const o2 = v.cargo.oxygen;
  steps(sim, 20);
  assert.equal(camp.resources.oxygen, 0);
  assert.ok(v.cargo.oxygen < o2, `the rover's oxygen: ${o2} → ${v.cargo.oxygen}`);
  assert.equal(w.health, sim.maxHealth(w), "unharmed");
});

test("park with one crew member and a hold of materials, and build an outpost straight out of it", () => {
  const { sim, v, site, spot } = outThere();
  v.cargo.materials = 400;
  const w = sim.state.crewMembers[0];
  assert.equal(sim.act({ kind: "build", ...at(sim, site, spot), type: "habitat" }), null);
  const camp = sim.state.outposts[1];
  assert.equal(w.location.kind, "outpost", "stepped out to build it");
  while (spot.building.construct > 0) steps(sim, 1);
  // More buildings joined to it, paid from the hold, built by the same crew member.
  let last = spot;
  for (const type of ["solar", "battery"]) {
    const t = sim.neighbors(site, last).find((x) => !sim.buildBlocker(site, type, x) && sim.outpostNear(site, x) === camp);
    const before = v.cargo.materials;
    assert.equal(sim.act({ kind: "build", ...at(sim, site, t), type }), null, type);
    assert.equal(v.cargo.materials, before - sim.BUILDINGS[type].cost.materials, `${type} from the hold`);
    while (t.building.construct > 0) steps(sim, 1);
    last = t;
  }
  assert.equal(camp.resources.materials, 0, "nothing was unloaded");
  assert.equal(sim.crewIn(v).length, 0);
  assert.ok(w.health > 50, `alive and well on the rover's supplies: ${w.health}`);
});
