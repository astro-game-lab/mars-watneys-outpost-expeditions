// The sites panel, focus and view-only rules in the UI (js/panels.js,
// js/ui.js): what the panel says about each site, how messages name their
// place, and when the side panel turns view-only.

import test from "node:test";
import assert from "node:assert/strict";
import { addOutpost, addRover } from "./helpers.mjs";
import { loadUi } from "./load-ui.mjs";

// A mission at Chryse (home) and Utopia, as the debug flag would make it.
function twoSites() {
  const ui = loadUi();
  ui.createState({ ...ui.missionById("the-outpost"), sites: ["chryse", "utopia"], rovers: true }, 3, "normal");
  return ui;
}

test("the panel sums up each site: reached or not, its local time, crew and share explored", () => {
  const ui = twoSites();
  const [chryse, utopia] = [ui.siteSummary(0), ui.siteSummary(1)];
  assert.equal(chryse.name, "Chryse Planitia");
  assert.equal(chryse.reached, true);
  assert.equal(chryse.crew, 1);
  assert.ok(chryse.explored > 0 && chryse.explored < 10);
  assert.equal(chryse.outposts.length, 1);
  assert.equal(chryse.outposts[0].name, "Home");
  assert.equal(utopia.reached, false);
  assert.equal(utopia.explored, 0);
  assert.notEqual(chryse.time, utopia.time, "far apart, different local times");
  assert.match(ui.siteEntryHtml(1, utopia), /Not yet reached/);
});

test("a site with only a landed ship and its crew is reached, and counts them", () => {
  const ui = twoSites();
  const away = ui.state.sites[1];
  const zone = ui.landingZoneTile(away);
  ui.state.ships.push({ id: 0, kind: "cargo", site: 1, pad: ui.tileIndex(away, zone), cargo: {}, crew: [],
    tanks: { methane: 0, lox: 0 }, status: "landed", eta: 0, landedAt: 0, pioneer: true });
  ui.state.crewMembers[0].location = { kind: "ship", ship: 0 };
  const s = ui.siteSummary(1);
  assert.equal(s.reached, true);
  assert.equal(s.crew, 1);
  assert.doesNotMatch(ui.siteEntryHtml(1, s), /Not yet reached/);
  assert.equal(ui.siteSummary(0).crew, 0, "the crew member isn't counted at home too");
});

test("an outpost's worst store shows when it's running short", () => {
  const ui = twoSites();
  const home = ui.state.outposts[0];
  home.resources.water = 0;   // the Habitats drink it, so it's short at once
  ui.refreshFlows(home);
  const worst = ui.siteSummary(0).outposts[0].worst;
  assert.ok(worst && worst.k === "water" && worst.status === "crit", JSON.stringify(worst));
});

test("messages name their place only once there's more than one to tell apart", () => {
  const ui = loadUi();
  ui.createState({ ...ui.missionById("the-outpost"), events: null }, 1, "normal");
  const site = ui.state.sites[0];
  const t = ui.buildings(ui.state.outposts[0])[0];
  const where = { site: 0, tile: ui.tileIndex(site, t) };
  assert.equal(ui.placeName(where), "", "one site, one outpost: no need");
  const two = twoSites();
  assert.equal(two.placeName({ site: 1 }), "Utopia Planitia");
  const homeTile = two.buildings(two.state.outposts[0])[0];
  addOutpost(two, [[5, 5, "solar"]], {});
  assert.equal(two.placeName({ site: 0, tile: two.tileIndex(two.state.sites[0], homeTile) }), "Chryse Planitia, Home");
});

test("the side panel turns view-only where nobody's there, and says why", () => {
  const ui = twoSites();
  const site = ui.state.sites[0];
  const habitat = ui.buildings(ui.state.outposts[0])[0];
  ui.selectTile(habitat);
  assert.equal(ui.viewOnlyReason(), null, "Watney's at home");
  ui.state.crewMembers[0].location = { kind: "outpost", outpost: 1 };   // gone somewhere else
  assert.equal(ui.viewOnlyReason(), "Nobody's here to do that");
  ui.selectTile(null);
  assert.equal(ui.viewOnlyReason(), null);
  assert.ok(site);
});

test("selecting a building brings its outpost into focus; a site switch leaves it be if the site has none", () => {
  const ui = twoSites();
  const camp = addOutpost(ui, [[5, 5, "solar"]], {});
  const solar = ui.tileAt(ui.state.sites[0], 5, 5);
  ui.selectTile(solar);
  assert.equal(ui.focusOutpost().id, camp.id);
  assert.equal(ui.focusSite(), ui.state.sites[0]);
});

test("a view-only panel is redrawn without its banner once crew are back", () => {
  const ui = twoSites();
  addRover(ui);
  ui.selectVehicle(0);
  assert.equal(ui.viewOnlyReason(), null, "docked at home, with Watney there");
  // As the panel stands after the rover was out on its own: a banner, buttons greyed.
  ui.$el("panel").innerHTML += `<div class="view-only">👁 View only</div>`;
  ui.applyViewOnly();
  assert.ok(!ui.$el("panel").innerHTML.includes('class="view-only"'), "the banner is gone");
  assert.match(ui.$el("panel").innerHTML, /data-act="drive-mode"/, "the panel is drawn afresh");
});

test("the rover panel says how long the supplies aboard last one crew member, and two", () => {
  const ui = twoSites();
  const v = addRover(ui);
  ui.selectVehicle(0);
  assert.match(ui.roverCrewHtml(v), /No water aboard: load water, food and oxygen before anyone boards/);
  // Oxygen goes first: 30 lasts one crew member 60 s at 0.5 a second.
  v.cargo = { water: 90, food: 75, oxygen: 30 };
  assert.match(ui.roverCrewHtml(v), /last 1 min 00 s for one crew member \(oxygen runs out first\)/);
  assert.match(ui.roverCargoHtml(v), /Water 90 <span class="prog"[^>]*>· 5 min 00 s/);
  ui.state.crewMembers[0].location = { kind: "vehicle", vehicle: 0 };
  ui.addCrewMember(ui.state.outposts[0]).location = { kind: "vehicle", vehicle: 0 };
  assert.match(ui.roverCrewHtml(v), /1 min 00 s for one crew member, 30 s for the 2 aboard/);
  assert.equal(ui.fmtMinSec(125.9), "2 min 05 s");
});

test("beside another parked rover, the panel offers to move crew across, both ways", () => {
  const ui = twoSites();
  ui.state.credits = 9999;
  ui.state.outposts[0].resources.materials = 999;
  const a = addRover(ui), b = addRover(ui);
  const site = ui.state.sites[0];
  const clear = (t) => t && ui.passable(site, t, {}) && !ui.neighbors(site, t).some((n) => n.building);
  const at = site.tiles.find((t) => ui.isDiscovered(site, t) && clear(t) && ui.hexDistance(t, ui.vehicleTile(a)) > 4 && ui.neighbors(site, t).some(clear));
  a.cargo = { water: 50, food: 50, oxygen: 50 };
  ui.state.crewMembers[0].location = { kind: "vehicle", vehicle: a.id };
  a.tile = ui.tileIndex(site, at);
  b.tile = ui.tileIndex(site, ui.neighbors(site, at).find(clear));
  assert.match(ui.roverCrewHtml(a), /data-act="transfer" data-key="0" data-from="0" data-to="1" disabled title="Rover 2 is short of supplies[^"]*">To Rover 2</);
  b.cargo = { water: 50, food: 50, oxygen: 50 };
  assert.match(ui.roverCrewHtml(a), /data-from="0" data-to="1"  title="To Rover 2">To Rover 2</);
  assert.match(ui.roverCrewHtml(b), /Watney · in Rover 1<\/span><button data-act="transfer" data-key="0" data-from="0" data-to="1"  title="Bring aboard">Bring aboard</);
});

test("a selected rover's or building's science note waits behind Why?", () => {
  const ui = twoSites();
  addRover(ui);
  ui.selectVehicle(0);
  const html = () => ui.$el("panel").innerHTML;
  assert.match(html(), /data-act="why" data-key="self"/);
  assert.ok(!html().includes(ui.spec("rover").why), "hidden at first");
  ui.run('openWhy = "self"; renderPanel();');
  assert.ok(html().includes(ui.spec("rover").why), "shown once asked");
  ui.selectTile(ui.buildings(ui.state.outposts[0])[0]);
  assert.ok(!html().includes('class="why"'), "closed again for the next selection");
});

test("an outpost's entry counts its crew without a bed", () => {
  const ui = loadUi();
  ui.createState({ ...ui.missionById("the-outpost"), events: null }, 1, "normal");
  const o = ui.state.outposts[0];
  const beds = ui.buildings(o).filter((t) => t.building.type === "habitat").length * 2;
  assert.equal(ui.siteSummary(0).outposts[0].bedless, 0);
  while (ui.crewAt(o).length < beds + 1) ui.addCrewMember(o);
  assert.equal(ui.siteSummary(0).outposts[0].bedless, 1);
});
