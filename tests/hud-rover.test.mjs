// The HUD follows a selected rover: its own stores while it's away from any
// outpost, and the outpost it docks at, with its cargo, once it arrives.

import test from "node:test";
import assert from "node:assert/strict";
import { home, roverWorld, addRover, addOutpost } from "./helpers.mjs";
import { loadUi } from "./load-ui.mjs";

// A rover docked at home, and a second outpost a drive away with a free tile
// beside it to park on.
function world() {
  const sim = roverWorld(loadUi);
  const { site, outpost } = home(sim);
  const v = addRover(sim);
  v.cargo.water = 77;
  // Discovered open ground well away from home's buildings, with room round it.
  const open = (t) => sim.isDiscovered(site, t) && t.terrain === "regolith" && !t.building;
  const far = site.tiles.find((t) => open(t) &&
    outpost.tiles.every((i) => sim.hexDistance(site.tiles[i], t) > 4) &&
    sim.neighbors(site, t).filter(open).length === 6);
  const away = addOutpost(sim, [[far.col, far.row, "solar"]], { water: 5 });
  sim.refreshFlows(away);
  const park = sim.neighbors(site, far)[0];
  return { sim, site, v, home: outpost, away, park };
}

const title = (sim) => `${sim.$el("hud-title").textContent} · ${sim.$el("hud-place").textContent}`;
// The water row as the HUD shows it now.
const water = (sim) => sim.run(`ui.hudRover === null ? hudRow(focusOutpost(), "water").value : hudRoverRow(state.vehicles[ui.hudRover], "water").value`);

test("a selected rover's HUD shows its own stores while driving, and its new dock's once it arrives", () => {
  const { sim, site, v, away, park } = world();
  sim.selectVehicle(v.id);
  sim.updateHud();
  assert.equal(sim.run("ui.outpost"), 0);
  assert.match(water(sim), /\+77🚙$/, "docked at home: its stores, the rover's cargo with them");
  assert.equal(sim.act({ kind: "drive", vehicle: v.id, site: v.site, tile: sim.tileIndex(site, park) }), null);
  sim.updateGame();
  sim.updateHud();
  assert.match(title(sim), /Rover/, "driving: the HUD names the rover");
  assert.equal(water(sim), "77", "driving: the rover's own water, nothing else");
  while (v.route) sim.updateGame();
  assert.equal(sim.dockOf(v), away);
  sim.updateHud();
  assert.equal(sim.run("ui.outpost"), away.id, "docked: the HUD shows the outpost it docked at");
  assert.match(water(sim), /^5 \+77🚙$/);
});

test("selecting a building brings the HUD back to its outpost, and a rover left in focus doesn't take it again", () => {
  const { sim, site, v, away, park } = world();
  sim.selectVehicle(v.id);
  assert.equal(sim.act({ kind: "drive", vehicle: v.id, site: v.site, tile: sim.tileIndex(site, park) }), null);
  sim.updateGame();
  sim.updateHud();
  assert.equal(sim.run("ui.hudRover"), v.id);
  const homeBuilding = site.tiles.find((t) => t.building && sim.outpostOf(site, t) === sim.state.outposts[0]);
  sim.selectTile(homeBuilding);
  sim.updateHud();
  assert.equal(sim.run("ui.hudRover"), null, "a building's outpost, not the rover");
  assert.equal(sim.run("ui.outpost"), 0);
  while (v.route) sim.updateGame();
  sim.updateHud();
  assert.equal(sim.run("ui.outpost"), 0, "a rover nobody selected doesn't move the HUD when it docks");
  assert.equal(sim.dockOf(v), away);
});

test("a rover's own HUD row counts what its crew aboard use", () => {
  const { sim, v } = world();
  const m = sim.state.crewMembers[0];
  m.location = { kind: "vehicle", vehicle: v.id };
  const row = sim.hudRoverRow(v, "water");
  assert.equal(row.value, "77");
  assert.ok(Math.abs(row.rate + sim.CREW_NEEDS.water * sim.difficulty().needs) < 1e-12);
  assert.equal(sim.hudRoverRow(v, "power").value, `${Math.floor(v.charge)}/${sim.ROVER.battery}`);
});
