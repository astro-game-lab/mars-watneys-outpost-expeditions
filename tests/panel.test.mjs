// The side panel follows the selected tile: when what the tile needs changes
// under an open panel, the panel is drawn again.

import test from "node:test";
import assert from "node:assert/strict";
import { home } from "./helpers.mjs";
import { loadUi } from "./load-ui.mjs";

function outpost() {
  const ui = loadUi();
  ui.createState({ ...ui.missionById("the-outpost"), events: null }, 1, "normal");
  ui.refreshFlows(home(ui).outpost);
  return ui;
}

test("a site's panel becomes the building's panel when construction finishes", () => {
  const ui = outpost();
  const t = home(ui).site.tiles.find((t) => ui.canPlaceOn(home(ui).site, t));
  assert.ok(ui.build(home(ui).site, "solar", t));
  ui.selectTile(t);
  assert.match(ui.$el("panel").innerHTML, /under construction/);
  while (t.building.construct > 0) ui.updateGame();
  ui.updatePanelLive();
  const html = ui.$el("panel").innerHTML;
  assert.doesNotMatch(html, /under construction|data-act="cancel"/);
  assert.match(html, /data-act="demolish"/);
  assert.match(html, /data-act="clean"/);
});

test("an empty tile's panel stops offering to build once nothing connects it", () => {
  const ui = outpost();
  const { state } = ui;
  // A site on the edge of the outpost, and a free tile that only it connects.
  let site, lonely;
  for (const s of state.sites[0].tiles.filter((t) => ui.canPlaceOn(home(ui).site, t))) {
    lonely = ui.neighbors(home(ui).site, s).find((n) => !n.building && n.terrain !== "impassable" &&
      ui.neighbors(home(ui).site, n).every((m) => !m.building));
    if (lonely) { site = s; break; }
  }
  assert.ok(ui.build(home(ui).site, "solar", site));
  ui.selectTile(lonely);
  assert.match(ui.$el("panel").innerHTML, /Build/);
  assert.ok(ui.cancel(home(ui).site, site));
  ui.updatePanelLive();
  assert.match(ui.$el("panel").innerHTML, /Too far from an outpost/);
});

test("a construction site's priority can be set before it's finished, and it holds", () => {
  const ui = outpost();
  const t = home(ui).site.tiles.find((t) => !ui.buildBlocker(home(ui).site, "lab", t));
  assert.ok(ui.build(home(ui).site, "lab", t));
  ui.selectTile(t);
  assert.match(ui.$el("panel").innerHTML, /data-act="priority" data-key="off"/);
  assert.ok(ui.setPriority(home(ui).site, t, "off"));
  while (t.building.construct > 0) ui.updateGame();
  assert.equal(t.building.priority, "off");
});

test("a pioneer ship on bare ground shows its panel on its tile, without a Fuel crash", () => {
  const ui = loadUi();
  ui.createState({ ...ui.missionById("first-hop"), events: null }, 55, "normal");
  const { state } = ui;
  const ship = state.ships[0];
  assert.equal(ui.act({ kind: "board-ship", ship: 0, member: state.crewMembers[2].arrival }), null);
  assert.equal(ui.act({ kind: "fly", ship: 0, to: 1 }), null);
  while (ship.status !== "landed") ui.updateGame();
  assert.equal(ship.pioneer, true);
  ui.run("ui.site = 1");
  const t = state.sites[1].tiles[ship.pad];
  ui.selectTile(t);
  let html = ui.$el("panel").innerHTML;
  assert.match(html, /Cargo Lander/, "the ship's panel");
  assert.match(html, /build a Control Center beside it/);
  assert.doesNotMatch(html, /Too far from an outpost/);
  assert.doesNotMatch(html, /tanks nearly empty/, "it hopped in with propellant to spare");
  ui.updatePanelLive();
  assert.match(ui.$el("panel").innerHTML, /Cargo Lander/);
});

test("an outcrop's note follows its sampling while its panel is open", () => {
  const ui = loadUi();
  ui.createState({ ...ui.missionById("sample-return"), events: null }, 5, "normal");
  const { state } = ui;
  const o = state.outposts[0], site = state.sites[o.site];
  ui.run(`ui.site = ${o.site}`);
  const t = site.tiles.find((x) => !x.building && ui.isDiscovered(site, x) && ui.neighbors(site, x).some((n) => n.building));
  const i = ui.tileIndex(site, t);
  site.outcrops[i] = 1;
  ui.selectTile(t);
  assert.match(ui.$el("panel").innerHTML, /Take samples/);
  o.sampling = { tile: i, work: 5, total: 10 };
  ui.updatePanelLive();   // the stand-in page keeps the refreshed note in its own element
  assert.match(ui.$el("ground-notes").innerHTML, /being sampled · 50%/);
  o.sampling = null;
  site.outcrops[i] = 2;
  ui.updatePanelLive();
  const html = ui.$el("ground-notes").innerHTML;
  assert.match(html, /Outcrop: sampled/);
  assert.doesNotMatch(html, /being sampled/);
});

test("a Lab's Analyse samples line counts the samples as they go", () => {
  const ui = loadUi();
  ui.createState({ ...ui.missionById("sample-return"), events: null }, 5, "normal");
  const o = ui.state.outposts[0], site = ui.state.sites[o.site];
  ui.run(`ui.site = ${o.site}`);
  const lab = ui.buildings(o).find((t) => t.building.type === "lab");
  o.samples = { 0: 20 };
  ui.selectTile(lab);
  assert.match(ui.$el("panel").innerHTML, /20 here and in docked rovers/);
  o.samples = { 0: 9 };
  ui.updatePanelLive();
  assert.match(ui.$el("lab-analyse").innerHTML, /9 here and in docked rovers/);
});

test("a Greenhouse warns only of frost; a Habitat of cold below 10 °C", async () => {
  const { buildNow } = await import("./helpers.mjs");
  const ui = loadUi();
  ui.createState({ ...ui.missionById("long-night"), events: null }, 3, "normal");
  const { site, outpost } = home(ui);
  const spot = site.tiles.find((t) => !ui.buildBlocker(site, "greenhouse", t));
  assert.ok(buildNow(ui, "greenhouse", spot));
  const gh = spot;
  ui.refreshFlows(outpost);
  const temp = (t, c) => { t.building.tempK = 273.15 + c; ui.selectTile(t); return ui.$el("live").innerHTML; };
  assert.doesNotMatch(temp(gh, 8), /too cold|frost/, "8 °C hurts no crop");
  assert.match(temp(gh, -2), /frost!/);
  const hab = ui.buildings(outpost).find((t) => t.building.type === "habitat");
  assert.match(temp(hab, 8), /too cold/);
});

test("a disabled Reinforce button says why", () => {
  const ui = loadUi();
  ui.createState({ ...ui.missionById("the-outpost"), events: null }, 1, "normal");
  const { outpost } = home(ui);
  outpost.resources.materials = 0;
  ui.refreshFlows(outpost);
  ui.selectTile(ui.buildings(outpost).find((t) => t.building.type === "habitat"));
  assert.match(ui.$el("panel").innerHTML, /data-act="reinforce" disabled title="Not enough materials"/);
});

test("a building's panel follows its outpost through a rename", () => {
  const ui = loadUi();
  ui.createState({ ...ui.missionById("the-outpost"), events: null }, 1, "normal");
  const { outpost } = home(ui);
  const t = ui.buildings(outpost).find((x) => x.building.type === "habitat");
  ui.selectTile(t);
  assert.match(ui.$el("panel").innerHTML, /🏠 Home /);
  assert.equal(ui.act({ kind: "rename", outpost: outpost.id, name: "Hab Town" }), null);
  ui.updatePanelLive();
  assert.match(ui.$el("panel").innerHTML, /🏠 Hab Town /);
});

test("a building's panel redraws when its reinforcement is done", () => {
  const ui = loadUi();
  ui.createState({ ...ui.missionById("the-outpost"), events: null }, 1, "normal");
  const { outpost } = home(ui);
  const t = ui.buildings(outpost).find((x) => x.building.type === "habitat");
  ui.selectTile(t);
  assert.match(ui.$el("panel").innerHTML, /data-act="reinforce"/);
  t.building.reinforced = true;
  ui.updatePanelLive();
  const html = ui.$el("panel").innerHTML;
  assert.match(html, /Reinforced \(−\d+% rad\)/);
  assert.doesNotMatch(html, /data-act="reinforce"/, "no button or cost left over");
});
