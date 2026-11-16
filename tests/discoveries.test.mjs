// What exploring finds (js/fog.js), and where the player can act (D3,
// presenceBlocker() in js/commands.js).

import test from "node:test";
import assert from "node:assert/strict";
import { home, roverWorld, addRover, addOutpost, setLocalTime } from "./helpers.mjs";
import { loadSim } from "./load-sim.mjs";

const steps = (sim, n) => { for (let i = 0; i < n; i++) { sim.updateGame(); sim.state.outbox.length = 0; } };

// Drive to a tile, and collect what's said on the way.
function driveTo(sim, v, t) {
  const site = sim.state.sites[v.site];
  assert.equal(sim.act({ kind: "drive", vehicle: v.id, site: v.site, tile: sim.tileIndex(site, t) }), null);
  const said = [...sim.state.outbox];
  sim.state.outbox.length = 0;
  for (let i = 0; i < 4000 && v.route; i++) {
    sim.updateGame();
    said.push(...sim.state.outbox);
    sim.state.outbox.length = 0;
  }
  return said.filter((m) => m.kind === "say");
}

// Watney in a rover with supplies, on open ground.
function crewed(mission = {}) {
  const sim = roverWorld(loadSim, { open: true, mission });
  const v = addRover(sim);
  v.cargo = { water: 40, food: 40, oxygen: 40 };
  assert.equal(sim.act({ kind: "board", vehicle: 0, member: 0 }), null);
  return { sim, v, site: sim.state.sites[v.site] };
}

test("an ice field is announced once, with its direction, when a crewed rover first sees its ice", () => {
  const { sim, v, site } = crewed();
  const at = sim.vehicleTile(v);
  const centre = sim.tileAt(site, at.col + 14, at.row);
  for (const t of site.tiles) if (sim.hexDistance(t, centre) <= 2) t.terrain = "ice";
  site.features = [{ kind: "ice-field", centre: [centre.col, centre.row], radius: 2 }];
  site.found = [];
  const said = driveTo(sim, v, sim.tileAt(site, at.col + 9, at.row));
  const ice = said.filter((m) => /Ice field/.test(m.text));
  assert.equal(ice.length, 1, said.map((m) => m.text).join(" | "));
  assert.match(ice[0].text, /to the east/);
  assert.deepEqual({ ...ice[0].where, tile: undefined }, { site: 0, tile: undefined, pulse: true });
  assert.ok(site.tiles[ice[0].where.tile].terrain === "ice");
  // Driving round it again says nothing more.
  const again = driveTo(sim, v, sim.tileAt(site, at.col + 9, at.row + 6));
  assert.equal(again.filter((m) => /Ice field/.test(m.text)).length, 0);
});

test("what a mission starts in sight of is never announced", () => {
  const sim = loadSim();
  sim.createState(sim.missionById("ice-line"), sim.missionById("ice-line").seed, "normal");
  const site = sim.homeSite();
  // The mission's own ice field, laid behind the ridge at [38, 19].
  const ice = site.features.findIndex((f) => f.kind === "ice-field" && f.centre[0] === 38 && f.centre[1] === 19);
  assert.ok(ice >= 0);
  assert.ok(site.found.includes(`feature:${ice}`), "Ice Line's ice field is in the starting area");
});

test("a point of interest is found once, and visited once for its science credits", () => {
  const { sim, v, site } = crewed({ sites: ["chryse"] });
  for (const t of sim.buildings(home(sim).outpost)) if (t.building.type === "lab") t.building.priority = "off";   // no other credits
  const [poi] = sim.SITES.chryse.pois;
  const at = sim.tileAt(site, poi.at[0], poi.at[1]);
  assert.ok(!sim.isDiscovered(site, at), "out in the fog");
  const credits = sim.state.credits, earned = sim.state.creditsEarned;
  const next = sim.tileAt(site, poi.at[0] + 1, poi.at[1]);
  const said = driveTo(sim, v, next);
  assert.equal(said.filter((m) => /It looks like Viking 1/.test(m.text)).length, 1);
  assert.equal(said.filter((m) => m.text.startsWith(poi.text)).length, 1);
  assert.deepEqual([...site.visited], ["viking-1"]);
  assert.equal(sim.state.credits, credits + poi.science);
  assert.equal(sim.state.creditsEarned, earned + poi.science);
  // Leaving and coming back earns nothing more.
  driveTo(sim, v, sim.tileAt(site, poi.at[0] + 4, poi.at[1]));
  const back = driveTo(sim, v, next);
  assert.equal(back.filter((m) => m.text.startsWith(poi.text)).length, 0);
  assert.equal(sim.state.creditsEarned, earned + poi.science);
});

test("compass directions, north up", () => {
  const sim = loadSim();
  const t = (col, row) => ({ col, row });
  assert.equal(sim.compass(t(10, 10), t(15, 10)), "east");
  assert.equal(sim.compass(t(10, 10), t(5, 10)), "west");
  assert.equal(sim.compass(t(10, 10), t(10, 4)), "north");
  assert.equal(sim.compass(t(10, 10), t(10, 16)), "south");
  assert.equal(sim.compass(t(10, 10), t(15, 4)), "north-east");
  assert.equal(sim.compass(t(10, 10), t(5, 16)), "south-west");
});

// ---------- Where the player can act (D3) ----------

test("at an outpost with nobody there, every action is refused; renaming and stopping aren't", () => {
  const sim = roverWorld(loadSim);
  const { site } = home(sim);
  const far = site.tiles.find((t) => sim.isDiscovered(site, t) && !t.building &&
    sim.neighbors(site, t).every((n) => !n.building) && sim.neighbors(site, t).every((n) => sim.neighbors(site, n).every((m) => !m.building)));
  const camp = addOutpost(sim, [[far.col, far.row, "shield"]], { water: 50, materials: 500, power: 50 });
  const shield = sim.tileAt(site, far.col, far.row);
  const nobody = "Nobody's here to do that";
  const at = { site: 0, tile: sim.tileIndex(site, shield) };
  assert.equal(sim.priorityBlocker(site, shield, "off"), null, "allowed by the building's own rules");
  assert.equal(sim.act({ kind: "priority", ...at, to: "off" }), nobody);
  assert.equal(sim.reinforceBlocker(site, shield), null);
  assert.equal(sim.act({ kind: "reinforce", ...at }), nobody);
  assert.equal(sim.state.log.length, 0, "nothing refused is logged");
  const beside = sim.neighbors(site, shield).find((t) => !sim.buildBlocker(site, "battery", t));
  assert.equal(sim.act({ kind: "build", site: 0, tile: sim.tileIndex(site, beside), type: "battery" }), nobody);
  assert.equal(sim.act({ kind: "rename", outpost: camp.id, name: "Far Camp" }), null);
  // Crew there: it's allowed.
  sim.addCrewMember(camp);
  assert.equal(sim.act({ kind: "build", site: 0, tile: sim.tileIndex(site, beside), type: "battery" }), null);
  // At home, Watney's there, as ever.
  const homeSpot = site.tiles.find((t) => sim.outpostNear(site, t) === home(sim).outpost && !sim.buildBlocker(site, "solar", t));
  assert.equal(sim.act({ kind: "build", site: 0, tile: sim.tileIndex(site, homeSpot), type: "solar" }), null);
});

test("a rover with nobody aboard answers only to crew at its dock, but can always be stopped", () => {
  const sim = roverWorld(loadSim);
  const v = addRover(sim);
  const { site } = home(sim);
  const t = site.tiles.filter((x) => sim.isDiscovered(site, x) && !sim.routeBlocker(v, site, x) && sim.neighbors(site, x).every((n) => !n.building))
    .sort((a, b) => sim.hexDistance(b, sim.vehicleTile(v)) - sim.hexDistance(a, sim.vehicleTile(v)))[0];
  assert.equal(sim.act({ kind: "drive", vehicle: 0, site: 0, tile: sim.tileIndex(site, t) }), null, "Watney's at the dock");
  steps(sim, 3);
  // On the move, with nobody aboard, it's docked nowhere: nobody can tell it anything...
  assert.equal(sim.dockOf(v), null);
  assert.equal(sim.act({ kind: "vehicle-priority", vehicle: 0, to: "low" }), "Nobody's here to do that");
  // ...except to stop.
  assert.equal(sim.act({ kind: "stop", vehicle: 0 }), null);
  while (v.route) steps(sim, 1);
});
