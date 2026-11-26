// Browser checks, opt-in: `npm run test:browser`. Not part of `npm test`,
// which needs nothing installed. These need a real browser, because the
// tests' stand-in page can't lay out text or time a click:
//
//   - the page loads with no console errors;
//   - stale panels: after random play, every panel, kept up to date as the
//     game does, matches a freshly drawn one, and nothing throws;
//   - lost clicks: a click held as long as a person's (120 ms) on the crew
//     roster and the sites list lands, though both are redrawn on a timer.
//
// Setup, once: `npm install --no-save playwright-core`, and a Chromium:
// CHROME_PATH=/path/to/chrome, or Playwright's own browser if one is
// installed for that playwright-core. It serves the game itself.

import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const MIME = { ".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".json": "application/json",
  ".svg": "image/svg+xml", ".png": "image/png", ".webp": "image/webp", ".jpg": "image/jpeg", ".ico": "image/x-icon" };

let chromium;
try {
  ({ chromium } = await import("playwright-core"));
} catch {
  console.error("The browser checks need playwright-core: npm install --no-save playwright-core");
  process.exit(2);
}

// A static server for the repo, on a free port, with nothing cached.
const server = http.createServer((req, res) => {
  const file = path.join(ROOT, decodeURIComponent(new URL(req.url, "http://x").pathname));
  if (!file.startsWith(ROOT)) { res.writeHead(403).end(); return; }
  const target = fs.existsSync(file) && fs.statSync(file).isDirectory() ? path.join(file, "index.html") : file;
  fs.readFile(target, (err, data) => {
    if (err) { res.writeHead(404).end(); return; }
    res.writeHead(200, { "Content-Type": MIME[path.extname(target)] || "application/octet-stream", "Cache-Control": "no-store" }).end(data);
  });
});
await new Promise((ok) => server.listen(0, "127.0.0.1", ok));
const url = `http://127.0.0.1:${server.address().port}/`;

let browser;
try {
  browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined, headless: true });
} catch (e) {
  console.error(`Couldn't start Chromium: ${e.message.split("\n")[0]}\nSet CHROME_PATH to a Chrome or Chromium executable.`);
  server.close();
  process.exit(2);
}

const results = [];
const check = async (name, fn) => {
  const page = await browser.newPage({ viewport: { width: 1366, height: 768 } });
  const errors = [];
  page.on("pageerror", (e) => errors.push(`${e.message} @ ${(e.stack || "").split("\n")[1] || ""}`));
  page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  let problems;
  try {
    await page.goto(url);
    await page.waitForTimeout(500);
    problems = await fn(page);
  } catch (e) {
    problems = [`threw: ${e.message.split("\n")[0]}`];
  }
  problems = [...problems, ...errors.map((e) => `page error: ${e}`)];
  results.push({ name, problems });
  console.log(`${problems.length ? "✖" : "✔"} ${name}`);
  for (const p of problems.slice(0, 10)) console.log(`    ${p}`);
  await page.close();
};

await check("the page loads with no console errors", async (page) =>
  page.evaluate(() => (document.getElementById("intro").hidden && document.getElementById("missions").hidden ? ["neither the intro nor the mission screen shows"] : [])));

await check("no stale panels after random play, and no panel throws", (page) => page.evaluate(async () => {
  const { randomPlay } = await import("/tests/random-commands.mjs");
  const sim = new Proxy({}, { get: (_, k) => (0, eval)(String(k)) });
  const problems = [];
  const missions = ["the-outpost", "field-trip", "ice-run", "supply-line", "pad", "fill-it-up", "first-hop", "sample-return", "mars-base"];
  missions.forEach((id, i) => {
    newGame(id, 9000 + i);
    ui.paused = true;
    const p = randomPlay(sim, 41 + i, 900);
    if (p) problems.push(`${id}: ${p}`);
    if (state.over) return;
    const targets = [];
    state.sites.forEach((site, si) => {
      for (const o of liveOutposts()) if (o.site === si) for (const t of o.tiles.slice(0, 10)) {
        targets.push({ si, t: site.tiles[t] });
        const n = neighbors(site, site.tiles[t]).find((x) => !x.building);
        if (n) targets.push({ si, t: n });
      }
    });
    for (const v of state.vehicles) if (v.site !== null) targets.push({ si: v.site, v: v.id });
    for (const tg of targets.slice(0, 24)) {
      if (state.over) break;
      const what = tg.v !== undefined ? `rover ${tg.v}` : tg.t.building ? tg.t.building.type : `empty ${tg.t.terrain}`;
      try {
        focusSiteIndex(tg.si);
        if (tg.v !== undefined) selectVehicle(tg.v); else selectTile(tg.t);
        for (let k = 0; k < 150 && !state.over; k++) {
          updateGame(); state.outbox.length = 0;
          if (k % 4 === 0) { updatePanelLive(); updateHud(); }   // as the frame loop does, five times a second
        }
        if (ui.selected === null && ui.vehicle === null) continue;   // e.g. a rover gone into a ship
        updatePanelLive();
        const live = document.getElementById("panel").innerText;
        renderPanel();
        const fresh = document.getElementById("panel").innerText;
        if (live !== fresh) {
          const a = live.split("\n"), b = fresh.split("\n");
          const diff = a.map((line, j) => (line !== b[j] ? `"${line}" should be "${b[j]}"` : null)).filter(Boolean);
          problems.push(`${id}, ${what}: stale panel: ${diff.slice(0, 2).join("; ")}`);
        }
      } catch (e) {
        problems.push(`${id}, ${what}: ${e.message}`);
      }
    }
  });
  return [...new Set(problems)];
}));

await check("held clicks on the crew roster and the sites list land", async (page) => {
  await page.evaluate(() => {
    if (!document.getElementById("intro").hidden) closeIntro();
    beginMission("sample-return", 4);
    ui.paused = false; ui.speed = 4;
    window.__hits = { member: 0, site: 0 };
    const fm = focusMember, fs = focusSiteIndex;
    window.focusMember = (...a) => { window.__hits.member++; return fm(...a); };
    window.focusSiteIndex = (...a) => { window.__hits.site++; return fs(...a); };
    toggleSitesPanel(true);
  });
  await page.waitForTimeout(500);
  const problems = [];
  for (const [what, selector, counter] of [["roster", "#roster [data-member]", "member"], ["sites list", "#sites-list [data-site]", "site"]]) {
    let landed = 0;
    const tries = 8;
    for (let i = 0; i < tries; i++) {
      const box = await page.locator(selector).first().boundingBox();
      const before = await page.evaluate((c) => window.__hits[c], counter);
      await page.mouse.move(box.x + 15, box.y + 6);
      await page.mouse.down();
      await page.waitForTimeout(120);
      await page.mouse.up();
      await page.waitForTimeout(60);
      if (await page.evaluate(([c, b]) => window.__hits[c] > b, [counter, before])) landed++;
    }
    if (landed < tries) problems.push(`${what}: ${tries - landed} of ${tries} held clicks were lost`);
  }
  return problems;
});

await browser.close();
server.close();
const failed = results.filter((r) => r.problems.length);
console.log(`\n${results.length - failed.length} of ${results.length} browser checks pass`);
process.exit(failed.length ? 1 : 0);
