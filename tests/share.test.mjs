// Sharing an award (js/share.js): the share text and each network's link,
// when the end screen's share row shows, and the preview pages in share/
// that a shared link points at.

import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { loadUi } from "./load-ui.mjs";
import { ROOT } from "./load-sim.mjs";
import { play } from "./bot.mjs";
import { STRATEGIES } from "./strategies.mjs";

const GAME = "https://astro-game-lab.github.io/mars-watneys-outpost-expeditions/";
const MEDALS = ["gold", "silver", "bronze"];
const win = { mission: "first-hop", medal: "gold", score: 71541, difficulty: "hard" };

// Play a mission with the bot, keeping score as js/main.js does, then show
// the end screen; returns the share row's HTML.
function finish(ui, mission, { moves = STRATEGIES[mission].win, recordable = true } = {}) {
  let started = false;
  play({
    mission, difficulty: "normal", moves, maxTicks: 20000, sim: ui,
    beforeStep: () => { if (!started) { ui.startScoring(recordable); started = true; } },
    afterStep: () => ui.stepScoring(),
  });
  ui.run("inMission = true");
  ui.endGame(ui.state.over, ui.state.endCause);
  return ui.$el("end-share").innerHTML;
}

test("the share text names the medal, mission, score and difficulty, and the link its preview page", () => {
  const ui = loadUi();
  const text = ui.shareText(win);
  assert.ok(text.startsWith("🥇 Gold on First Hop · "), text);
  assert.ok(text.includes(ui.fmt(71541)));
  assert.match(text, / · Hard — Mars: Watney's Outpost – Expeditions\. Can you beat it\?$/);
  assert.doesNotMatch(text, /#/);
  assert.equal(ui.shareLink(win), `${GAME}share/first-hop-gold.html`);
});

test("each network's link is well formed, encoded, and carries the hashtag only on X and Bluesky", () => {
  const ui = loadUi();
  const text = ui.shareText(win);
  const link = ui.shareLink(win);
  const q = (network) => new URL(ui.networkUrl(network, win));

  const x = q("x");
  assert.equal(x.origin + x.pathname, "https://x.com/intent/post");
  assert.equal(x.searchParams.get("text"), `${text} #MarsWatneysOutpost`);
  assert.equal(x.searchParams.get("url"), link);

  const fb = q("facebook");
  assert.equal(fb.origin + fb.pathname, "https://www.facebook.com/sharer/sharer.php");
  assert.deepEqual([...fb.searchParams.keys()], ["u"]);
  assert.equal(fb.searchParams.get("u"), link);

  const bs = q("bluesky");
  assert.equal(bs.origin + bs.pathname, "https://bsky.app/intent/compose");
  assert.equal(bs.searchParams.get("text"), `${text} #MarsWatneysOutpost\n${link}`);

  const rd = q("reddit");
  assert.equal(rd.origin + rd.pathname, "https://www.reddit.com/submit");
  assert.equal(rd.searchParams.get("title"), text);
  assert.equal(rd.searchParams.get("url"), link);

  // An ampersand or a hash in the text must not break the query.
  for (const network of ["x", "facebook", "bluesky", "reddit"]) {
    assert.doesNotMatch(ui.networkUrl(network, win).split("?")[1], /[ #]|&(?!(text|url|u|title)=)/, network);
  }
});

test("a recorded win shows the share row, with a labelled link for each network", () => {
  const ui = loadUi();
  const html = finish(ui, "first-night");
  for (const name of ["X", "Facebook", "Bluesky", "Reddit"]) assert.match(html, new RegExp(`aria-label="Share on ${name}"`));
  assert.match(html, /target="_blank" rel="noopener"/);
  assert.match(html, /Copy text/);
  assert.match(html, /Save image/);
  // No browser here, so no system share menu: Share… is left out.
  assert.doesNotMatch(html, /Share award/);
  assert.match(html, /share%2Ffirst-night-gold\.html/);
});

test("a loss, a debug game and an unscored run show no share row", () => {
  const lost = loadUi();
  assert.equal(finish(lost, "first-night", { moves: STRATEGIES["first-night"].warned.moves }), "");
  assert.equal(lost.state.over, "lose");

  assert.equal(finish(loadUi(), "first-night", { recordable: false }), "");

  const unscored = loadUi();
  unscored.run(`createState(missionById("first-night"), 1111, "normal"); stopScoring();
    while (!state.over) updateGame(); inMission = true;`);
  unscored.endGame(unscored.state.over, unscored.state.endCause);
  assert.equal(unscored.$el("end-share").innerHTML, "");
});

test("an evacuation shows no share row", () => {
  const ui = loadUi();
  ui.renderShareRow({ ...win, mission: "mars-base", medal: null, ending: "evacuated" }, null);
  assert.equal(ui.$el("end-share").innerHTML, "");
});

test("every mission and medal has its preview page, with its tags, image and redirect", () => {
  const ui = loadUi();
  const dir = path.join(ROOT, "share");
  // Copied out of the page's realm, so they compare as plain arrays.
  const ids = JSON.parse(JSON.stringify(ui.MISSIONS.map((m) => m.id)));
  const expected = ids.flatMap((id) => MEDALS.map((medal) => `${id}-${medal}`)).sort();
  const pages = fs.readdirSync(dir).filter((f) => f.endsWith(".html")).map((f) => f.slice(0, -5)).sort();
  assert.deepEqual(pages, expected);
  const unescape = (s) => s.replace(/&#x27;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, "&");
  for (const id of ids) {
    const name = ui.missionById(id).name;
    for (const medal of MEDALS) {
      const slug = `${id}-${medal}`;
      const html = fs.readFileSync(path.join(dir, `${slug}.html`), "utf8");
      const tag = (attr, key) => {
        const m = html.match(new RegExp(`<meta ${attr}="${key}" content="([^"]*)">`));
        assert.ok(m, `${slug}: ${key}`);
        return unescape(m[1]);
      };
      const medalName = medal[0].toUpperCase() + medal.slice(1);
      assert.equal(tag("property", "og:title"), `${ui.MEDALS[medal].emoji} ${medalName} on ${name}`);
      assert.equal(tag("property", "og:url"), `${GAME}share/${slug}.html`);
      assert.equal(tag("property", "og:image"), `${GAME}share/${slug}.jpg`);
      assert.match(tag("property", "og:image:alt"), new RegExp(`${name} mission patch with a ${medal} ring`));
      assert.match(tag("property", "og:description"), /Can you beat it\?/);
      assert.equal(tag("name", "twitter:card"), "summary_large_image");
      assert.match(html, /location\.replace\("\.\.\/\?from=award"\)/);
      assert.match(html, /<a href="\.\.\/\?from=award"/);
      const image = path.join(dir, `${slug}.jpg`);
      assert.ok(fs.existsSync(image), `${slug}.jpg exists`);
      assert.ok(fs.statSync(image).size < 200 * 1024, `${slug}.jpg is under 200 KB`);
    }
  }
});

test("where files can be shared, Share award leads the row", () => {
  const ui = loadUi();
  ui.run(`globalThis.File = class { constructor() {} };
    globalThis.navigator = { canShare: () => true };`);
  const html = ui.shareRowHtml(win);
  assert.match(html, /^<div class="share-row"[^>]*>\s*<div class="share-line"><button type="button" class="primary" data-share="system"[^>]*>Share award…<\/button>/);
  // Disabled until its image is drawn, so a click can hand the file over at once.
  assert.match(html, /data-share="system" disabled/);
});

test("the row is two lines: sharing, then Copy text and Save image", () => {
  const html = loadUi().shareRowHtml(win);
  const lines = html.split('<div class="share-line">').slice(1);
  assert.equal(lines.length, 2);
  assert.match(lines[0], /Share on X.*Share on Facebook.*Share on Bluesky.*Share on Reddit/s);
  assert.doesNotMatch(lines[0], /Copy text|Save image/);
  assert.match(lines[1], /^<button type="button" data-share="copy">Copy text<\/button><button type="button" data-share="save">Save image<\/button><\/div>/);
});

test("an earlier result's image failing leaves the next result's Share award alone", () => {
  // Code review, 2026-12-01: the failure path didn't check which result it
  // belonged to, and removed the next end screen's button.
  const ui = loadUi();
  ui.run(`globalThis.HTMLCanvasElement = function () {};
    globalThis.__draws = [];
    drawAwardImage = () => new Promise((resolve, reject) => __draws.push({ resolve, reject }));`);
  const removed = [];
  ui.$el("end-share").querySelector = () => ({ remove: () => removed.push(1), removeAttribute() {}, disabled: true });
  ui.renderShareRow(win, { isBest: true });
  ui.renderShareRow({ ...win, mission: "first-night" }, { isBest: true });
  const second = ui.run("shareImage");
  ui.run("__draws[0].reject(new Error('failed'))");
  return new Promise((done) => setTimeout(done, 0)).then(() => {
    assert.equal(removed.length, 0);
    assert.equal(ui.run("shareImage"), second);
    ui.run("__draws[1].reject(new Error('failed'))");
    return new Promise((done) => setTimeout(done, 0));
  }).then(() => assert.equal(removed.length, 1));
});
