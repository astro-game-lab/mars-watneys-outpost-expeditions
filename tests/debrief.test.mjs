// The end screen's debrief: a loss names its cause, and its advice is true for
// the mission being played.

import test from "node:test";
import assert from "node:assert/strict";
import { loadUi } from "./load-ui.mjs";

// A mission that's just been lost to running out of one need.
function lostTo(mission, need) {
  const ui = loadUi();
  ui.createState(ui.missionById(mission), ui.missionById(mission).seed ?? 1, "normal");
  ui.state.stats.damage[need] = 100;
  ui.state.stats.firstEmpty[need] = ui.state.time;
  ui.state.stats.lost = { name: "Watney", time: ui.state.time };
  return ui.lossDebrief("health");
}

test("an oxygen loss advises what makes oxygen in that mission", () => {
  const usual = lostTo("the-outpost", "oxygen");
  assert.match(usual.hints[0], /Habitats make oxygen/);
  // Thin Air's Habitats make no oxygen: the advice has to point at the Oxygen Plant.
  const thin = lostTo("thin-air", "oxygen");
  assert.doesNotMatch(thin.hints[0], /Habitats make oxygen/);
  assert.match(thin.hints[0], /Oxygen Plant/);
});

test("a water loss names only buildings that drink in that mission", () => {
  assert.match(lostTo("the-outpost", "water").hints[0], /Habitats and Greenhouses/);
  assert.doesNotMatch(lostTo("thin-air", "water").hints[0], /Habitats/);
});

test("a loss out in a rover blames the rover's hold, not how the outpost makes oxygen", () => {
  const ui = loadUi();
  ui.createState(ui.missionById("the-outpost"), 1, "normal");
  ui.state.stats.damage.oxygen = 100;
  ui.state.stats.firstEmpty.oxygen = ui.state.time;
  ui.state.stats.lost = { name: "Watney", time: ui.state.time };
  ui.state.crewMembers[0].location = { kind: "vehicle", vehicle: 0 };
  const { hints } = ui.lossDebrief("health");
  assert.match(hints[0], /out in a rover/);
  assert.ok(hints.every((h) => !/Habitats make oxygen/.test(h)));
});

test("a loss to nights outside says so, and how to give everyone a bed", () => {
  const d = lostTo("pad", "outside");
  assert.match(d.text, /nights spent outside with no bed, which began on/);
  assert.match(d.hints[0], /Everyone needs a bed/);
  assert.ok(d.hints.every((h) => !/stockpile/.test(h)), "nothing about stores");
});

test("a loss's time is home's local time, as the HUD's clock and sol show it", () => {
  const ui = loadUi();
  // Utopia runs hours ahead of the prime meridian: the clock there can be on
  // the next sol already.
  ui.createState(ui.missionById("long-night"), 1, "normal");
  ui.run("while (state.sol < 2) updateGame();");
  const hud = ui.run("`Sol ${state.sol} at ${clockText(localSolTime(homeSite()))}`");
  assert.equal(ui.run("whenText(state.time)"), hud);
});

test("a death from radiation isn't told to watch the stores' rates", () => {
  const d = lostTo("flare-watch", "radiation");
  assert.match(d.text, /radiation exposure/);
  assert.ok(d.hints.every((h) => !/stockpile/.test(h)), "nothing about stores");
});

test("a stores loss doesn't say loading takes crew time: cargo moves at once", () => {
  const ui = loadUi();
  ui.createState(ui.missionById("ice-run"), 1, "normal");
  const { hints } = ui.lossDebrief("stockBelow");
  assert.ok(hints.every((h) => !/crew time/.test(h)), hints.join(" | "));
  assert.match(hints.join(" "), /instant/);
});

test("a deadline lost with the crew still aboard a rover at home says to get them out", () => {
  const ui = loadUi();
  ui.createState(ui.missionById("field-trip"), 9101, "normal");
  const { site } = { site: ui.state.sites[0] };
  const t = site.tiles.find((x) => !ui.buildBlocker(site, "rover", x));
  ui.build(site, "rover", t);
  const v = ui.spawnVehicle(site, t);
  v.cargo = { water: 50, food: 50, oxygen: 50 };
  assert.equal(ui.act({ kind: "board", vehicle: 0, member: 0 }), null);
  assert.match(ui.lossDebrief("deadline").hints.join(" "), /press Leave/);
  assert.equal(ui.act({ kind: "leave", vehicle: 0, member: 0 }), null);
  assert.doesNotMatch(ui.lossDebrief("deadline").hints.join(" "), /press Leave/);
});

test("a deadline lost with an outpost's only crew sitting in a rover docked there says to get them out", () => {
  const ui = loadUi();
  ui.createState(ui.missionById("outpost-two"), 9301, "normal");
  const site = ui.state.sites[0];
  const t = site.tiles.find((x) => !ui.buildBlocker(site, "rover", x));
  ui.build(site, "rover", t);
  const v = ui.spawnVehicle(site, t);
  v.cargo = { water: 50, food: 50, oxygen: 50 };
  for (const m of [...ui.crewAt(ui.homeOutpost())].slice(0, 2)) assert.equal(ui.act({ kind: "board", vehicle: 0, member: m.arrival }), null);
  assert.doesNotMatch(ui.lossDebrief("deadline").hints.join(" "), /don't make it crewed/, "someone still lives at home");
  ui.crewAt(ui.homeOutpost())[0].location = { kind: "vehicle", vehicle: 0 };   // the last one aboard too, past the seats
  assert.match(ui.lossDebrief("deadline").hints.join(" "), /don't make it crewed/);
});
