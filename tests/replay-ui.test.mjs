// Replays as the screens handle them (js/screens.js): watching one never
// touches the saved game, and starting a mission leaves it. That a replay's
// ending records no win is the frame loop's job (js/main.js), checked in a
// browser.

import test from "node:test";
import assert from "node:assert/strict";
import { play } from "./bot.mjs";
import { loadUi } from "./load-ui.mjs";
import { STRATEGIES } from "./strategies.mjs";

const SAVE_KEY = "mwoe-save-v1";

// First Night, won by the bot, as a replay file.
function firstNightReplay() {
  const { sim, state } = play({ mission: "first-night", seed: 1101, moves: STRATEGIES["first-night"].win });
  assert.equal(state.over, "win");
  return JSON.stringify(sim.replayOf(state));
}

// A page with js/main.js's newGame() and resetView() stood in for.
function page() {
  const ui = loadUi();
  ui.run(`function newGame(id, seed) { createState(missionById(id), seed ?? missionById(id).seed ?? 1, "normal"); }
          function resetView() { ui.speed = 1; ui.paused = false; ui.hovered = null; }`);
  return ui;
}

test("watching a replay mid-mission saves the mission first, and never writes over it", () => {
  const ui = page();
  ui.beginMission("the-outpost");
  for (let i = 0; i < 500; i++) ui.updateGame();
  const tick = ui.state.tick;
  ui.watchReplay(ui.readReplay(firstNightReplay()));
  assert.equal(ui.readSave(ui.storage.get(SAVE_KEY)).state.tick, tick, "the mission was saved as it was");
  assert.equal(ui.state.mission.id, "first-night", "the replay is on screen");
  assert.equal(ui.run("inMission"), false);
  for (let i = 0; i < 2600; i++) { ui.stepPlayback(); ui.autosave(); }
  ui.writeSave();
  const save = ui.readSave(ui.storage.get(SAVE_KEY));
  assert.equal(save.mission, "the-outpost", "the replay didn't replace the save");
  assert.equal(save.state.tick, tick);
});

test("while a replay is on screen, commands are refused; starting a mission leaves it", () => {
  const ui = page();
  ui.watchReplay(ui.readReplay(firstNightReplay()));
  const site = ui.state.sites[0];
  const tile = site.tiles.findIndex((t) => ui.canPlaceOn(site, t));
  assert.equal(ui.act({ kind: "build", site: 0, tile, type: "solar" }), "Watching a replay");
  ui.beginMission("ice-line");
  assert.equal(ui.playback, null);
  assert.equal(ui.run("replayView"), null);
  assert.equal(ui.state.mission.id, "ice-line");
  const t = ui.state.sites[0].tiles.findIndex((x) => !ui.buildBlocker(ui.state.sites[0], "solar", x));
  assert.equal(ui.act({ kind: "build", site: 0, tile: t, type: "solar" }), null);
});

test("closing a replay of the run just won offers the next mission; any other replay, its own", () => {
  const ui = page();
  ui.run(`progress.last = "first-night"; recordWin("first-night", "normal");`);
  ui.watchReplay(ui.readReplay(firstNightReplay()));
  ui.stopReplay();
  assert.equal(ui.run("shownMission"), "ice-line", "the next mission, as Next mission would");
  ui.run(`progress.last = "thin-air";`);
  ui.watchReplay(ui.readReplay(firstNightReplay()));
  ui.stopReplay();
  assert.equal(ui.run("shownMission"), "first-night", "a replay loaded from a file stays on its mission");
});

test("a jump along the timeline is clamped to the replay", () => {
  const ui = page();
  const file = firstNightReplay();
  ui.watchReplay(ui.readReplay(file));
  ui.seekReplay(1e9);
  assert.equal(ui.run("replayView.seeking"), JSON.parse(file).end.tick);
  ui.seekReplay(-5);
  assert.equal(ui.run("replayView.seeking"), 0);
});

test("a replay's end says how the mission ended, an evacuation included", () => {
  const ui = page();
  const say = (result) => {
    const r = ui.readReplay(firstNightReplay());
    r.end.result = result;
    ui.watchReplay(r);
    ui.run("while (stepPlayback() === 'playing') {}");
    ui.updateReplayBar();
    return ui.$el("replay-status").textContent;
  };
  assert.match(say("evacuated"), /the crew evacuated to the station/);
  assert.match(say("win"), /the mission was won/);
});
