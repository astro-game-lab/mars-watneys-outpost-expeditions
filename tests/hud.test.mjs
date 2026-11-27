// The HUD tells the player what the simulation is doing.

import test from "node:test";
import assert from "node:assert/strict";
import { home, setLocalTime } from "./helpers.mjs";
import { loadUi } from "./load-ui.mjs";

function at(mission, solFraction, setup) {
  const ui = loadUi();
  const m = ui.missionById(mission);
  ui.createState({ ...m, events: null }, m.seed ?? 1, "normal");
  setLocalTime(ui, solFraction);
  setup?.(ui);
  ui.refreshFlows(home(ui).outpost);
  ui.updateHud();
  return ui;
}

test("the clock's solar share is what a clean array makes, as a share of its rating", () => {
  for (const [mission, fraction, setup] of [
    ["the-outpost", 0.5], ["the-outpost", 0.3], ["the-outpost", 0.9],
    ["the-outpost", 0.5, (ui) => ui.addEffect("dust", "dust", 30, 0)],
    ["long-night", 0.5],
  ]) {
    const ui = at(mission, fraction, setup);
    const solar = home(ui).site.tiles.find((t) => t.building && t.building.type === "solar");
    const expected = Math.round(100 * ui.outputMultiplier(home(ui).outpost, solar));
    assert.equal(ui.$el("solar-pct").textContent, `Solar ${expected}%`, `${mission} at ${fraction}`);
  }
  assert.equal(at("long-night", 0.5).$el("solar-pct").textContent, "Solar 60%");
});

test("the HUD title names the site on screen", () => {
  assert.equal(at("long-night", 0.5).$el("hud-title").textContent, "🚀 UTOPIA PLANITIA");
  assert.equal(at("first-night", 0.5).$el("hud-title").textContent, "🚀 ACIDALIA PLANITIA");
  const ui = loadUi();
  ui.createState({ ...ui.missionById("the-outpost"), sites: undefined }, 1, "normal");
  ui.updateHud();
  assert.equal(ui.$el("hud-title").textContent, "🚀 MARS", "a mission's own map");
});

test("every mission is on a real site, and the mission screen names it", () => {
  const ui = loadUi();
  const want = {
    "first-night": "Acidalia Planitia", "ice-line": "Acidalia Planitia", "thin-air": "Oxia Planum",
    "dust-season": "Chryse Planitia", "long-night": "Utopia Planitia", "flare-watch": "Ares Vallis",
    "crew-rotation": "Acidalia Planitia", "the-outpost": "Acidalia Planitia",
    "field-trip": "Acidalia Planitia", "ice-run": "Acidalia Planitia",
    "outpost-two": "Ares Vallis", "supply-line": "Oxia Planum",
    pad: "Acidalia Planitia", "fill-it-up": "Acidalia Planitia", "first-hop": "Acidalia Planitia",
    "going-home": "Acidalia Planitia", "sample-return": "Ares Vallis", "mars-base": "Acidalia Planitia",
  };
  assert.deepEqual(Object.fromEntries(ui.MISSIONS.map((m) => [m.id, ui.missionSiteName(m)])), want);
  ui.run(`progress.won = Object.fromEntries(MISSIONS.map((m) => [m.id, "normal"])); showMissions("dust-season")`);
  const list = ui.$el("mission-list").innerHTML;
  for (const name of new Set(Object.values(want))) assert.ok(list.includes(`<span class="msite">${name}</span>`), name);
  assert.ok(ui.$el("briefing").innerHTML.includes("📍 Chryse Planitia"));
});

test("Going Home: the briefing names the retired crew member, and the roster drops them at lift-off", () => {
  const ui = at("going-home", 0.5);
  const retired = ui.state.crewMembers.filter((m) => m.retired);
  assert.equal(retired.length, 1);
  const m = ui.missionById("going-home");
  const others = ui.state.crewMembers.filter((x) => !x.retired && x.arrival !== 0).map((x) => x.name);
  for (const line of [...m.briefing, ...m.tips]) for (const name of others) assert.ok(!line.includes(name), `${name} isn't the one going home: ${line}`);
  assert.ok(m.briefing.some((line) => line.includes(retired[0].name)));

  const ship = ui.state.ships[0];
  assert.equal(ui.act({ kind: "board-ship", ship: ship.id, member: retired[0].arrival }), null);
  ship.tanks = { ...ui.SHIPS[ship.kind].tankCap };
  ui.updateHud();
  assert.ok(ui.$el("roster").innerHTML.includes(retired[0].name), "aboard, still on the pad");
  assert.equal(ui.act({ kind: "fly", ship: ship.id, to: "orbit" }), null);
  ui.updateHud();
  assert.ok(!ui.$el("roster").innerHTML.includes(retired[0].name), "gone once the ship lifts off");
  assert.ok(ui.$el("roster").innerHTML.includes("Watney"));
});

test("a ship with nowhere to land says why: no pad, a Control Center not working, or every pad taken", () => {
  const ui = at("pad", 0.5);
  assert.equal(ui.noLandingReason(), "no Landing Pad");
  ui.placeStartPad(home(ui).outpost);
  const cc = home(ui).site.tiles.find((t) => t.building && t.building.type === "control");
  cc.building.disabled = 5;   // a micrometeorite: no guidance until it's repaired
  ui.refreshFlows(home(ui).outpost);
  assert.equal(ui.noLandingReason(), "no working Control Center");
  cc.building.disabled = 0;
  ui.refreshFlows(home(ui).outpost);
  const pad = home(ui).site.tiles.find((t) => t.building && t.building.type === "pad");
  const rover = ui.makeVehicle(0, ui.tileIndex(home(ui).site, pad));
  assert.equal(ui.noLandingReason(), "a rover is parked on the pad");
  rover.site = null; rover.tile = null;   // gone (into a hold)
  ui.state.ships.push({ id: 0, kind: "cargo", site: 0, pad: ui.tileIndex(home(ui).site, pad), cargo: {}, crew: [],
    tanks: { methane: 0, lox: 0 }, status: "landed", eta: 0, landedAt: 0 });
  assert.equal(ui.noLandingReason(), "no free pad");
});

test("rates never read −0.0/s: a slow drain shows two decimals, nothing shows +0.0", () => {
  const ui = loadUi();
  assert.equal(ui.fmtRate(-0.03), "−0.03/s");
  assert.equal(ui.fmtRate(-0.001), "+0.0/s");
  assert.equal(ui.fmtRate(0), "+0.0/s");
  assert.equal(ui.fmtRate(-1.25), "−1.3/s");
  assert.equal(ui.fmtRate(2.04), "+2.0/s");
});

test("on a site without an outpost, the HUD says which site the stores it shows are at", () => {
  const ui = loadUi();
  ui.createState(ui.missionById("sample-return"), 5, "normal");
  ui.run("ui.site = 2");   // Mawrth Vallis, not yet reached
  ui.updateHud();
  assert.equal(ui.$el("hud-title").textContent, "🚀 MAWRTH VALLIS");
  assert.equal(ui.$el("hud-place").textContent, "🏠 Home, at Ares Vallis");
  ui.run("ui.site = 0");
  ui.updateHud();
  assert.equal(ui.$el("hud-place").textContent, "🏠 Home", "at its own site, just its name");
});

test("the order screen's Send button follows the credits as they come in", () => {
  const ui = loadUi();
  ui.createState(ui.missionById("pad"), 3, "normal");
  ui.state.credits = 140;
  ui.run("ui.order = { crate: 1 }");
  ui.renderOrders();
  assert.match(ui.$el("orders-total").innerHTML, /id="orders-send" disabled/);
  ui.state.credits = 200;
  ui.renderOrderTotal();
  assert.doesNotMatch(ui.$el("orders-total").innerHTML, /id="orders-send" disabled/);
});

test("the HUD's crew line says who sleeps aboard, and who has no bed", () => {
  const ui = loadUi();
  ui.createState({ ...ui.missionById("the-outpost"), events: null }, 1, "normal");
  const { outpost } = home(ui);
  const beds = ui.buildings(outpost).filter((t) => t.building.type === "habitat").length * 2;
  while (ui.crewAt(outpost).length < beds + 2) ui.addCrewMember(outpost);
  ui.updateHud();
  assert.match(ui.$el("crew").textContent, new RegExp(`^${beds + 2} / ${beds} · 2 without a bed`));
});

test("the crew line says whether crew can still be ordered when none land by themselves", () => {
  assert.equal(at("first-night", 0.5).$el("arrival").textContent, "No crew landings this mission");
  assert.equal(at("pad", 0.5).$el("arrival").textContent, "Crew land only when ordered (📦 Order)");
});

test("the credits rate counts what Labs make analysing samples", () => {
  const ui = at("sample-return", 0.5);
  const { outpost } = home(ui);
  const lab = outpost.tiles.map((i) => home(ui).site.tiles[i]).find((t) => t.building.type === "lab");
  const before = ui.hudRate(outpost, "credits");
  lab.building.analyse = true;
  assert.equal(ui.hudRate(outpost, "credits"), before, "no samples, nothing to analyse");
  outpost.samples = { 0: 5 };
  assert.equal(ui.hudRate(outpost, "credits"), before + ui.LAB_SAMPLES * ui.LAB_SAMPLE_CREDITS);
  // And that's what the purse gains, over a second with no other change.
  ui.refreshFlows(outpost);
  const credits = ui.state.credits;
  for (let i = 0; i < 20; i++) ui.updateGame();
  assert.ok(Math.abs(ui.state.credits - credits - ui.hudRate(outpost, "credits")) < 0.05);
});

test("propellant made with nowhere to keep it shows as vented, not as piling up", () => {
  const ui = at("fill-it-up", 0.5);
  const { site, outpost } = home(ui);
  const t = site.tiles.find((x) => !x.building && !ui.buildBlocker(site, "moxie", x));
  t.building = ui.makeBuilding("moxie");
  t.building.output = "lox";
  ui.addOutpostTile(outpost, ui.tileIndex(site, t));
  ui.refreshFlows(outpost);
  assert.equal(outpost.tankCapacity.lox, 0, "no Propellant Tank");
  const row = ui.hudRow(outpost, "lox");
  assert.ok(row.rate > 0);
  assert.equal(row.left, "no tank: vented");
  assert.equal(ui.hudRow(outpost, "water").left, "", "other rows as before");
});
