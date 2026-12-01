// Awards on screen (js/awards.js, js/screens.js): a finished mission's award
// block, the stored best per mission and difficulty, the mission screen's
// award strip and the list's medals, and what records nothing.

import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { loadUi } from "./load-ui.mjs";
import { ROOT } from "./load-sim.mjs";
import { play } from "./bot.mjs";
import { STRATEGIES } from "./strategies.mjs";

const AWARDS = "mwoe-awards-v1";

// Play a mission in the page with the bot, keeping score as js/main.js does,
// then show the end screen.
function finish(ui, mission, { moves = STRATEGIES[mission].win, difficulty = "normal", recordable = true } = {}) {
  let started = false;
  play({
    mission, difficulty, moves, maxTicks: 20000, sim: ui,
    beforeStep: () => { if (!started) { ui.startScoring(recordable); started = true; } },
    afterStep: () => ui.stepScoring(),
  });
  ui.run("inMission = true");
  ui.endGame(ui.state.over, ui.state.endCause);
  return ui.$el("end-award").innerHTML;
}
const stored = (ui) => JSON.parse(ui.storage.get(AWARDS) || "null");

test("a win shows its patch, medal, score and a new best, and is kept", () => {
  const ui = loadUi();
  const html = finish(ui, "first-night");
  assert.match(html, /medal-gold/);
  assert.match(html, /🥇 GOLD/);
  assert.match(html, /New best/);
  const best = stored(ui).missions["first-night"].normal;
  assert.equal(best.medal, "gold");
  assert.ok(Number.isInteger(best.score) && best.score > 10000);
  assert.ok(html.includes(ui.fmt(best.score)));
  assert.ok(best.measures && best.rules === ui.SCORE_RULES);
});

test("a win that doesn't beat the best says what the best is", () => {
  const ui = loadUi();
  finish(ui, "first-night");
  const html = finish(ui, "first-night");
  assert.doesNotMatch(html, /New best/);
  assert.match(html, /Your best: 🥇/);
});

test("a loss shows a score, with no patch and no medal, and keeps nothing", () => {
  const ui = loadUi();
  const html = finish(ui, "first-night", { moves: STRATEGIES["first-night"].warned.moves });
  assert.equal(ui.state.over, "lose");
  assert.match(html, /Score/);
  assert.match(html, /earns no medal/);
  assert.doesNotMatch(html, /class="patch/);
  assert.equal(ui.storage.get(AWARDS), undefined);
});

test("a debug game shows its award but keeps nothing", () => {
  const ui = loadUi();
  const html = finish(ui, "first-night", { recordable: false });
  assert.match(html, /GOLD/);
  assert.doesNotMatch(html, /New best|Your best/);
  assert.equal(ui.storage.get(AWARDS), undefined);
});

test("the mission screen shows the best award, each difficulty's, and the list's medal", () => {
  const ui = loadUi();
  finish(ui, "first-night");
  ui.run('shownMission = "first-night"');
  ui.renderMissions();
  const briefing = ui.$el("briefing").innerHTML;
  assert.match(briefing, /Best: 🥇 Gold · [\d,]+ · Normal/);
  assert.match(briefing, /Scores best: keep the batteries charged all night\./);
  assert.match(briefing, /medal-gold/);
  assert.match(ui.$el("mission-list").innerHTML, /<span class="mmark">🥇<\/span>/);
});

test("a mission with no award shows a greyed patch; one won before awards says so", () => {
  const ui = loadUi({ storage: { "mwoe-progress-v1": JSON.stringify({ won: { "first-night": "normal" } }) } });
  ui.run('shownMission = "ice-line"');
  ui.renderMissions();
  assert.match(ui.$el("briefing").innerHTML, /unearned/);
  assert.match(ui.$el("briefing").innerHTML, /No award yet/);
  ui.run('shownMission = "first-night"');
  ui.renderMissions();
  assert.match(ui.$el("briefing").innerHTML, /Won before awards: play again for a medal/);
  assert.match(ui.$el("mission-list").innerHTML, /<span class="mmark">✓<\/span>/);
});

test("the best award is the highest medal, then the higher score", () => {
  const missions = { "first-night": {
    normal: { score: 17000, medal: "gold" },
    hard: { score: 24000, medal: "silver" },
    martian: { score: 31000, medal: "gold" },
  } };
  const ui = loadUi({ storage: { [AWARDS]: JSON.stringify({ rules: "r1", missions }) } });
  const best = ui.bestAward("first-night");
  assert.equal(best.difficulty, "martian");
  assert.equal(best.medal, "gold");
});

test("a mission continued from a save scores the same as one played through", () => {
  // No moves: First Night ends in a blackout, after a save part-way.
  const through = loadUi();
  through.run(`createState(missionById("first-night"), 1111, "normal"); startScoring(true);
    for (let i = 0; i < 600; i++) { updateGame(); stepScoring(); }`);
  const json = through.run('serialize(state, { tipsShown: [], score: scoringSave() })');
  through.run("while (!state.over) { updateGame(); stepScoring(); }");
  const whole = through.finishScoring();

  const resumed = loadUi();
  resumed.run(`restore(${JSON.stringify(json)}); resumeScoring(JSON.parse(${JSON.stringify(json)}).ui.score);
    while (!state.over) { updateGame(); stepScoring(); }`);
  const after = resumed.finishScoring();
  assert.equal(after.score, whole.score);
  assert.deepEqual(JSON.parse(JSON.stringify(after.measures)), JSON.parse(JSON.stringify(whole.measures)));
});

test("a mission continued from a save made before awards has no score, and keeps nothing", () => {
  const ui = loadUi();
  ui.run(`createState(missionById("first-night"), 1111, "normal");
    for (let i = 0; i < 300; i++) updateGame();`);
  const json = ui.run("serialize(state, { tipsShown: [] })");
  ui.run(`restore(${JSON.stringify(json)}); resumeScoring(undefined); while (!state.over) updateGame();`);
  ui.run("inMission = true");
  ui.endGame(ui.state.over, ui.state.endCause);
  assert.match(ui.$el("end-award").innerHTML, /began before scoring/);
  assert.equal(ui.storage.get(AWARDS), undefined);
});

test("campaign progress keeps its shape", () => {
  const ui = loadUi();
  finish(ui, "first-night");
  const progress = JSON.parse(ui.storage.get("mwoe-progress-v1"));
  assert.deepEqual(Object.keys(progress).sort(), ["difficulty", "last", "seenIntro", "tips", "won"]);
});

test("every mission has patch art, with its file, and draws it", () => {
  const ui = loadUi();
  // Copied out of the page's realm, so they compare as plain arrays.
  assert.deepEqual(JSON.parse(JSON.stringify([...ui.PATCH_ART].sort())), JSON.parse(JSON.stringify(ui.MISSIONS.map((m) => m.id).sort())));
  for (const id of ui.PATCH_ART) {
    assert.ok(ui.MISSIONS.some((m) => m.id === id), `${id} is a mission`);
    const file = path.join(ROOT, "assets", "patches", `${id}.webp`);
    assert.ok(fs.existsSync(file), `${file} exists`);
    assert.ok(fs.statSync(file).size < 200 * 1024, `${id}.webp is under 200 KB`);
    assert.match(ui.patchHtml(id, "gold", 72), new RegExp(`<img src="assets/patches/${id}\\.webp"`));
  }
});

test("a higher score with a lower medal doesn't replace the best, and is never shown with its medal", () => {
  // A win lifted by the score's floor can outscore a better-played one with
  // a lower medal (code review, 2026-12-01: 104,550 Gold replaced by 135,300
  // Bronze).
  const ui = loadUi();
  const run = (medal, score) => ({ mission: "first-night", difficulty: "normal", ending: "win", medal, score, rating: 1, rules: ui.SCORE_RULES, seed: 1, measures: {} });
  assert.equal(ui.recordAward(run("gold", 104550)).isBest, true);
  const bronze = ui.recordAward(run("bronze", 135300));
  assert.equal(bronze.isBest, false);
  assert.equal(stored(ui).missions["first-night"].normal.medal, "gold");
  assert.equal(stored(ui).missions["first-night"].normal.score, 104550);
  assert.match(ui.awardBlockHtml(run("bronze", 135300), bronze), /Your best: 🥇 104,550/);
  // The same medal with more points is a new best; a higher medal with fewer is too.
  assert.equal(ui.recordAward(run("gold", 110000)).isBest, true);
  assert.equal(ui.recordAward(run("silver", 90000)).isBest, false);
  const ui2 = loadUi();
  ui2.recordAward(run("silver", 120000));
  assert.equal(ui2.recordAward(run("gold", 100000)).isBest, true);
  assert.equal(ui2.bestAward("first-night").score, 100000);
});

test("two tabs keep each other's awards", () => {
  // Both tabs load before either wins (code review, 2026-12-01: First Night
  // Gold in one tab was lost when Ice Line Gold was won in the other).
  const run = (ui, mission, medal, score) => ({ mission, difficulty: "normal", ending: "win", medal, score, rating: 1, rules: ui.SCORE_RULES, seed: 1, measures: {} });
  const a = loadUi();
  const b = loadUi();
  a.recordAward(run(a, "first-night", "gold", 17000));
  b.storage.set(AWARDS, a.storage.get(AWARDS));   // the same browser's storage
  b.recordAward(run(b, "ice-line", "gold", 21000));
  const missions = stored(b).missions;
  assert.equal(missions["first-night"].normal.medal, "gold");
  assert.equal(missions["ice-line"].normal.medal, "gold");
  // A better award from the other tab wins over this tab's older copy; a worse one doesn't.
  a.storage.set(AWARDS, b.storage.get(AWARDS));
  assert.equal(a.recordAward(run(a, "ice-line", "silver", 30000)).isBest, false);
  assert.equal(stored(a).missions["ice-line"].normal.score, 21000);
});

test("blocked storage still keeps this tab's awards", () => {
  const ui = loadUi();
  ui.run('localStorage.getItem = () => { throw new Error("blocked"); }; localStorage.setItem = () => { throw new Error("blocked"); };');
  const run = (mission, score) => ({ mission, difficulty: "normal", ending: "win", medal: "gold", score, rating: 1, rules: ui.SCORE_RULES, seed: 1, measures: {} });
  ui.recordAward(run("first-night", 17000));
  ui.recordAward(run("ice-line", 21000));
  assert.equal(ui.bestAward("first-night").score, 17000);
  assert.equal(ui.bestAward("ice-line").score, 21000);
});

test("when two tabs save at once, the tab whose medal was lost writes it back", () => {
  // Code review, 2026-12-01: both tabs read the stored awards before either
  // writes, so the second write leaves out the first tab's medal. Storage has
  // no lock across tabs; the storage event the second write sends repairs it.
  const run = (ui, mission, medal, score) => ({ mission, difficulty: "normal", ending: "win", medal, score, rating: 1, rules: ui.SCORE_RULES, seed: 1, measures: {} });
  for (const [first, second] of [[["first-night", "gold", 17000], ["ice-line", "gold", 21000]],
                                 [["first-night", "gold", 17000], ["first-night", "silver", 30000]]]) {
    const a = loadUi();
    const b = loadUi();
    a.recordAward(run(a, ...first));   // A reads (nothing), writes its medal
    b.recordAward(run(b, ...second));  // B read before A's write landed: its write leaves A's out
    a.storage.set(AWARDS, b.storage.get(AWARDS));   // the shared storage now holds B's write
    assert.equal(stored(a).missions[first[0]]?.normal?.medal ?? null, first[0] === second[0] ? second[1] : null);
    a.storedAwardsChanged();           // A hears B's write
    const missions = stored(a).missions;
    assert.equal(missions["first-night"].normal.medal, "gold");
    if (first[0] !== second[0]) assert.equal(missions["ice-line"].normal.medal, "gold");
    // B hears A's repair; nothing is missing now, so it writes nothing more.
    b.storage.set(AWARDS, a.storage.get(AWARDS));
    const before = b.storage.get(AWARDS);
    b.storedAwardsChanged();
    assert.equal(b.storage.get(AWARDS), before);
    assert.equal(b.bestAward("first-night").medal, "gold");
  }
});
