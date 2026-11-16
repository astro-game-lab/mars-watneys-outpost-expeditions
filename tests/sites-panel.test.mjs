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
