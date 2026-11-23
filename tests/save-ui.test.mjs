// The saved game, as the screens handle it (js/screens.js): when it's written
// and cleared, and what the mission screen offers. Restoring itself is tested
// in save.test.mjs; continuing in the real page is checked in a browser.

import test from "node:test";
import assert from "node:assert/strict";
import { loadSim } from "./load-sim.mjs";
import { loadUi } from "./load-ui.mjs";

const SAVE_KEY = "mwoe-save-v1";

// Step until a sol starts. Every loop stops if the mission ends, so a test
// that goes wrong fails rather than hanging.
function toSol(s, step, sol) {
  while (s.state.sol < sol && !s.state.over) step();
  assert.equal(s.state.over, null, `the mission ended before Sol ${sol}`);
}

// A real save of The Outpost at the start of Sol 3. With nothing built it
// still gets that far; First Night blacks out in its first night.
function outpostSave() {
  const sim = loadSim();
  sim.createState(sim.missionById("the-outpost"), 4242, "normal");
  toSol(sim, () => sim.updateGame(), 3);
  return sim.serialize(sim.state, { tipsShown: ["nightPower"] });
}

// A page with js/main.js's newGame() stood in for, enough for beginMission().
function page(storage = {}) {
  const ui = loadUi({ storage });
  ui.run(`function newGame(id, seed) { createState(missionById(id), seed ?? missionById(id).seed ?? 1, "normal"); }`);
  return ui;
}
const briefing = (ui) => { ui.renderMissions(); return ui.$el("briefing").innerHTML; };

test("with no save, the mission screen offers only to begin", () => {
  const ui = page();
  ui.run(`createState(missionById("first-night"), 1101, "normal")`);
  const html = briefing(ui);
  assert.match(html, /Begin mission ▶/);
  assert.doesNotMatch(html, /Continue/);
});

test("with a save, it offers to continue it, and a new game beside it", () => {
  const ui = page({ [SAVE_KEY]: outpostSave() });
  ui.run(`createState(missionById("first-night"), 1101, "normal")`);
  const html = briefing(ui);
  assert.match(html, /id="continue"[^>]*>Continue: The Outpost, Sol 3</);
  assert.match(html, /New game ▶/);
});

test("a save from another format is explained, not offered", () => {
  const old = JSON.stringify({ ...JSON.parse(outpostSave()), format: 0 });
  const ui = page({ [SAVE_KEY]: old });
  ui.run(`createState(missionById("first-night"), 1101, "normal")`);
  const html = briefing(ui);
  assert.doesNotMatch(html, /id="continue"/);
  assert.match(html, /another version and can't be continued\. Starting a mission replaces it\./);
  assert.match(html, /Begin mission ▶/);
});

test("a save that fails to continue isn't offered again, and a new mission forgets it", () => {
  const bad = JSON.parse(outpostSave());
  bad.state.sites = "damaged";   // the envelope reads, the state doesn't
  const ui = page({ [SAVE_KEY]: JSON.stringify(bad) });
  ui.run(`createState(missionById("first-night"), 1101, "normal")`);
  assert.match(briefing(ui), /id="continue"/);
  ui.continueMission();
  const html = briefing(ui);
  assert.doesNotMatch(html, /id="continue"/, "not offered again");
  assert.match(html, /damaged and can't be continued/);
  assert.match(html, /Begin mission ▶/);
  ui.beginMission("ice-line");
  assert.equal(ui.run("saveProblem"), null);
});

test("beginning a mission replaces the save with the new one", () => {
  const ui = page({ [SAVE_KEY]: outpostSave() });
  ui.beginMission("ice-line");
  const save = ui.readSave(ui.storage.get(SAVE_KEY));
  assert.equal(save.mission, "ice-line");
  assert.equal(save.sol, 1);
  assert.equal(save.state.tick, 0);
});

test("autosave writes once a sol, with the tips shown so far", () => {
  const ui = page();
  ui.beginMission("the-outpost");
  ui.run(`tipsShown.add("iceNearby")`);
  const atStart = ui.storage.get(SAVE_KEY);
  for (let i = 0; i < 50; i++) { ui.updateGame(); ui.autosave(); }
  assert.equal(ui.storage.get(SAVE_KEY), atStart, "no new save within the sol");
  toSol(ui, () => ui.updateGame(), 2);
  ui.autosave();
  const save = ui.readSave(ui.storage.get(SAVE_KEY));
  assert.equal(save.sol, 2);
  assert.equal(save.state.tick, ui.state.tick);
  assert.deepEqual([...save.ui.tipsShown], ["iceNearby"]);
});

test("nothing is saved when no mission is running, or once it has ended", () => {
  const ui = page();
  ui.run(`createState(missionById("first-night"), 1101, "normal")`);   // the backdrop behind the first screen
  ui.writeSave();
  assert.equal(ui.storage.has(SAVE_KEY), false, "the backdrop isn't saved");
  ui.beginMission("first-night");
  ui.finish("lose", "health");
  ui.storage.delete(SAVE_KEY);
  ui.writeSave();
  assert.equal(ui.storage.has(SAVE_KEY), false, "an ended mission isn't saved");
});

test("winning or losing clears the save", () => {
  for (const result of ["win", "lose"]) {
    const ui = page();
    ui.beginMission("first-night");
    assert.ok(ui.storage.has(SAVE_KEY));
    ui.finish(result, result === "win" ? "objectives" : "health");
    ui.endGame(result, ui.state.endCause);
    assert.equal(ui.storage.has(SAVE_KEY), false, result);
    assert.doesNotMatch(briefing(ui), /Continue/);
  }
});
