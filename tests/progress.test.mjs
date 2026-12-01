// Campaign progress (js/screens.js): what's saved, what unlocks, and what a
// damaged or missing save falls back to.

import test from "node:test";
import assert from "node:assert/strict";
import { loadUi } from "./load-ui.mjs";

const KEY = "mwoe-progress-v1";
const saved = (progress) => ({ [KEY]: JSON.stringify(progress) });

test("a first visit starts at the first mission, on Normal, with tips on", () => {
  const ui = loadUi();
  const p = ui.progress;
  assert.equal(p.seenIntro, false);
  assert.equal(p.last, ui.MISSIONS[0].id);
  assert.equal(p.difficulty, "normal");
  assert.equal(p.tips, true);
  assert.equal(ui.missionUnlocked(0), true);
  assert.equal(ui.missionUnlocked(1), false);
});

test("a damaged save, or an unknown difficulty, falls back to the defaults", () => {
  assert.equal(loadUi({ storage: { [KEY]: "{not json" } }).progress.seenIntro, false);
  assert.equal(loadUi({ storage: saved({ difficulty: "impossible" }) }).progress.difficulty, "normal");
});

test("winning a mission unlocks the next, and is saved", () => {
  const ui = loadUi();
  ui.recordWin(ui.MISSIONS[0].id, "normal");
  assert.equal(ui.missionUnlocked(1), true);
  assert.equal(ui.missionUnlocked(2), false);
  const again = loadUi({ storage: Object.fromEntries(ui.storage) });
  assert.equal(again.missionUnlocked(1), true);
});

test("a mission added mid-campaign doesn't lock the ones after it", () => {
  const last = loadUi().MISSIONS.at(-1).id;
  const ui = loadUi({ storage: saved({ won: { [last]: "normal" } }) });
  for (let i = 0; i < ui.MISSIONS.length; i++) assert.equal(ui.missionUnlocked(i), true, ui.MISSIONS[i].id);
});

test("a win is recorded at the hardest difficulty it was won on", () => {
  const ui = loadUi();
  const id = ui.MISSIONS[0].id;
  ui.recordWin(id, "hard");
  ui.recordWin(id, "normal");
  assert.equal(ui.progress.won[id], "hard");
  ui.recordWin(id, "martian");
  assert.equal(ui.progress.won[id], "martian");
});

test("difficulty tiers apply to a chapter only once its last mission is won", () => {
  const before = loadUi({ storage: saved({ difficulty: "martian" }) });
  assert.equal(before.chapterComplete(1), false);
  assert.equal(before.chosenDifficulty("first-night"), "normal");
  const after = loadUi({ storage: saved({ difficulty: "martian", won: { "the-outpost": "normal" } }) });
  assert.equal(after.chapterComplete(1), true);
  assert.equal(after.chosenDifficulty("first-night"), "martian");
  const ch2 = after.MISSIONS.find((m) => m.chapter === 2);
  if (ch2) assert.equal(after.chosenDifficulty(ch2.id), "normal", "chapter 2 isn't complete");
});

test("two tabs keep each other's wins, and the progress keeps its shape", () => {
  // Both tabs load before either wins; each used to write its whole copy.
  const a = loadUi();
  const b = loadUi();
  a.recordWin("first-night", "hard");
  b.storage.set("mwoe-progress-v1", a.storage.get("mwoe-progress-v1"));   // the same browser's storage
  b.recordWin("first-night", "normal");
  b.recordWin("ice-line", "normal");
  const saved = JSON.parse(b.storage.get("mwoe-progress-v1"));
  assert.equal(saved.won["first-night"], "hard");   // the harder win is kept
  assert.equal(saved.won["ice-line"], "normal");
  assert.deepEqual(Object.keys(saved).sort(), ["difficulty", "last", "seenIntro", "tips", "won"]);
  // A choice is the tab's own, the latest made; a win from the other tab survives it.
  a.storage.set("mwoe-progress-v1", b.storage.get("mwoe-progress-v1"));
  a.run('progress.tips = false; saveProgress();');
  const after = JSON.parse(a.storage.get("mwoe-progress-v1"));
  assert.equal(after.tips, false);
  assert.equal(after.won["ice-line"], "normal");
});

test("when two tabs save at once, the tab whose win was lost writes it back, and takes the other's choices", () => {
  const a = loadUi();
  const b = loadUi();
  a.recordWin("first-night", "normal");
  b.run('progress.tips = false;');
  b.recordWin("ice-line", "normal");   // read before A's write landed: leaves First Night out
  a.storage.set("mwoe-progress-v1", b.storage.get("mwoe-progress-v1"));
  assert.equal(JSON.parse(a.storage.get("mwoe-progress-v1")).won["first-night"], undefined);
  a.storedProgressChanged();
  const saved = JSON.parse(a.storage.get("mwoe-progress-v1"));
  assert.deepEqual(saved.won, { "first-night": "normal", "ice-line": "normal" });
  assert.equal(saved.tips, false);   // B's choice, the latest, isn't undone by the repair
  assert.deepEqual(Object.keys(saved).sort(), ["difficulty", "last", "seenIntro", "tips", "won"]);
  b.storage.set("mwoe-progress-v1", a.storage.get("mwoe-progress-v1"));
  const before = b.storage.get("mwoe-progress-v1");
  b.storedProgressChanged();
  assert.equal(b.storage.get("mwoe-progress-v1"), before);
  assert.ok(b.run('isWon("first-night")'));
});
