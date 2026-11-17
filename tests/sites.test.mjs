// Sites (js/sites.js): real places, with sourced coordinates, and maps
// generated in layers from the mission's seed. docs/PHYSICS.md § Sites.

import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { ROOT, loadSim, snapshot } from "./load-sim.mjs";

const sim = loadSim();
const { SITES, TERRAIN, MARS_RADIUS_KM } = sim;
const KEYS = Object.keys(SITES);
const terrainOf = (site) => site.tiles.map((t) => t.terrain).join(",");

test("there are the seven sites, each with every field it needs", () => {
  assert.deepEqual([...KEYS].sort(), ["acidalia", "arcadia", "ares-vallis", "chryse", "mawrth-vallis", "oxia-planum", "utopia"]);
  for (const key of KEYS) {
    const s = SITES[key];
    assert.equal(typeof s.name, "string", key);
    assert.ok(s.lat_deg >= -90 && s.lat_deg <= 90, `${key} latitude`);
    assert.ok(s.lon_deg > -180 && s.lon_deg <= 180, `${key} longitude`);
    assert.ok(Number.isInteger(s.elevation_m) && s.elevation_m > -9000 && s.elevation_m < 22000, `${key} elevation`);
    const [cols, rows] = s.size;
    assert.ok(Number.isInteger(cols) && Number.isInteger(rows) && cols > 0 && rows > 0, `${key} size`);
    for (const k of Object.keys(s.terrain)) assert.ok(Object.hasOwn(TERRAIN, k), `${key} terrain ${k}`);
    for (const f of s.features) {
      assert.ok(Object.hasOwn(sim.SITE_FEATURE_TERRAIN, f.kind), `${key} feature ${f.kind}`);
      assert.ok(f.at || Number.isInteger(f.count), `${key} ${f.kind}: placed or counted`);
    }
    for (const [what, at] of [["start", s.start], ["landingZone", s.landingZone]]) {
      assert.ok(at[0] >= 2 && at[0] < cols - 2 && at[1] >= 2 && at[1] < rows - 2, `${key} ${what} is well inside the map`);
    }
    assert.match(s.background, /^assets\/sites\/[a-z-]+\.webp$/, `${key} background`);
    assert.equal(typeof s.blurb, "string", `${key} blurb`);
  }
});

test("the same mission seed always gives a site the same terrain, in any page", () => {
  for (const key of KEYS) {
    const a = sim.generateSite(key, 1234), b = loadSim().generateSite(key, 1234);
    assert.equal(terrainOf(a), terrainOf(b), key);
    assert.equal(a.tiles.length, SITES[key].size[0] * SITES[key].size[1]);
  }
});

test("each site's terrain is its own, and a different seed gives a different map", () => {
  const maps = KEYS.map((k) => terrainOf(sim.generateSite(k, 99)));
  assert.equal(new Set(maps).size, KEYS.length, "two sites came out the same");
  assert.notEqual(terrainOf(sim.generateSite("acidalia", 99)), terrainOf(sim.generateSite("acidalia", 100)));
  assert.notEqual(sim.siteSeed(99, "acidalia"), sim.siteSeed(99, "utopia"));
});

test("features land within their radius of where they were placed", () => {
  for (const key of KEYS) {
    for (const seed of [1, 2, 3]) {
      const placed = [];
      const base = sim.generateSite(key, seed, "base");
      const featured = sim.generateSite(key, seed, "features", placed);
      assert.ok(placed.length > 0, `${key} has features`);
      featured.tiles.forEach((t, i) => {
        if (t.terrain === base.tiles[i].terrain) return;
        const near = placed.some((p) => {
          const reach = p.kind === "ridge" ? 2 * p.radius + 1 : p.radius;
          return sim.SITE_FEATURE_TERRAIN[p.kind] === t.terrain && sim.hexDistance(t, { col: p.centre[0], row: p.centre[1] }) <= reach;
        });
        assert.ok(near, `${key} seed ${seed}: ${t.terrain} at ${t.col},${t.row} is out of any feature's reach`);
      });
    }
  }
});

test("the start and the landing zone, and the tiles around them, are buildable", () => {
  for (const key of KEYS) {
    for (const seed of [1, 2, 3, 4]) {
      const site = sim.generateSite(key, seed);
      for (const at of [SITES[key].start, SITES[key].landingZone]) {
        const centre = sim.tileAt(site, at[0], at[1]);
        for (const t of site.tiles) {
          if (sim.hexDistance(t, centre) <= 2) assert.equal(t.terrain, "regolith", `${key} seed ${seed} at ${t.col},${t.row}`);
        }
      }
    }
  }
});

test("a mission with sites builds each one, and starts its outpost at the start", () => {
  const s = loadSim();
  const mission = { ...s.missionById("the-outpost"), map: null, sites: ["chryse", "utopia"], start: { site: "utopia" } };
  s.createState(mission, 77, "normal");
  const { state } = s;
  assert.deepEqual([...state.sites.map((x) => x.id)], ["chryse", "utopia"]);
  assert.equal(state.outposts[0].site, 1, "the outpost is on the start site");
  const site = state.sites[1], [c, r] = SITES.utopia.start;
  assert.ok(sim.tileAt(site, c, r) && site.tiles[r * site.cols + c].building, "a building on the start tile");
  assert.equal(terrainOf(state.sites[0]), terrainOf(sim.generateSite("chryse", 77)), "the sites are the generated ones");
  // A save keeps every site.
  const back = loadSim().restore(s.serialize(state));
  assert.equal(snapshot(back.sites.map((x) => [x.id, x.cols, x.rows, terrainOf(x)])), snapshot(state.sites.map((x) => [x.id, x.cols, x.rows, terrainOf(x)])));
});

test("siteDistanceKm agrees with the haversine formula done with Math, both ways round", () => {
  const rad = Math.PI / 180;
  const byMath = (a, b) => {
    const h = Math.sin(((b.lat_deg - a.lat_deg) * rad) / 2) ** 2 +
      Math.cos(a.lat_deg * rad) * Math.cos(b.lat_deg * rad) * Math.sin(((b.lon_deg - a.lon_deg) * rad) / 2) ** 2;
    return 2 * MARS_RADIUS_KM * Math.asin(Math.sqrt(h));
  };
  for (const a of KEYS) {
    for (const b of KEYS) {
      const d = sim.siteDistanceKm(SITES[a], SITES[b]);
      assert.ok(Math.abs(d - byMath(SITES[a], SITES[b])) < 1e-6, `${a}–${b}`);
      assert.equal(d, sim.siteDistanceKm(SITES[b], SITES[a]), "symmetric");
    }
    assert.equal(sim.siteDistanceKm(SITES[a], SITES[a]), 0);
  }
});

test("every site's coordinates and elevation are listed, with a source, in docs/PHYSICS.md", () => {
  const doc = fs.readFileSync(path.join(ROOT, "docs/PHYSICS.md"), "utf8");
  const section = doc.slice(doc.indexOf("## Sites"), doc.indexOf("\n## ", doc.indexOf("## Sites") + 1));
  assert.ok(section.length > 100, "a § Sites section");
  for (const key of KEYS) {
    const s = SITES[key];
    const row = section.split("\n").find((l) => l.startsWith(`| ${s.name} |`));
    assert.ok(row, `${s.name} has a row`);
    for (const v of [Math.abs(s.lat_deg), Math.abs(s.elevation_m).toLocaleString("en-US").replace(",", " ")]) {
      assert.ok(row.includes(String(v)), `${s.name}: ${v} in its row`);
    }
  }
});

test("every site's background is in the repo, and small", () => {
  for (const key of KEYS) {
    const file = path.join(ROOT, SITES[key].background);
    assert.ok(fs.existsSync(file), `${key}: ${SITES[key].background}`);
    const bytes = fs.statSync(file).size;
    assert.ok(bytes < 1024 * 1024, `${key}: ${bytes} bytes, over 1 MB`);
    assert.equal(fs.readFileSync(file).subarray(8, 12).toString(), "WEBP", `${key} is a WebP`);
  }
});

test("a tiled background has every tile, each a small WebP covering its square and bleed", () => {
  for (const key of KEYS) {
    const bt = SITES[key].backgroundTiles;
    if (!bt) continue;
    assert.equal(bt.cols, Math.ceil(bt.width / bt.tile), `${key}: columns`);
    assert.equal(bt.rows, Math.ceil(bt.height / bt.tile), `${key}: rows`);
    // The tiles stand in for the whole image, so it has the map's shape too.
    const SQRT3 = Math.sqrt(3), band = (sim.SITE_BAND_M / sim.SITE_TILE_M) * SQRT3;
    const [cols, rows] = SITES[key].size;
    const ratio = (SQRT3 * (cols + 0.5) + 2 * band) / (1.5 * (rows - 1) + 2 + 2 * band);
    assert.ok(Math.abs(bt.width / bt.height - ratio) < 0.001, `${key}: ${bt.width} × ${bt.height} isn't the footprint's shape, ${ratio.toFixed(4)}`);
    const names = new Set(fs.readdirSync(path.join(ROOT, bt.dir)));
    assert.equal(names.size, bt.rows * bt.cols, `${key}: only the tiles in ${bt.dir}`);
    for (let r = 0; r < bt.rows; r++) {
      for (let c = 0; c < bt.cols; c++) {
        const name = `r${r}-c${c}.webp`, file = path.join(ROOT, bt.dir, name);
        assert.ok(names.has(name), `${key}: ${name}`);
        const data = fs.readFileSync(file);
        assert.ok(data.length < 1024 * 1024, `${key}: ${name} is over 1 MB`);
        assert.equal(data.subarray(8, 12).toString(), "WEBP", `${key}: ${name} is a WebP`);
      }
    }
  }
});

test("every site has a climate and a surface pressure from the Mars Climate Database", () => {
  for (const key of KEYS) {
    const { climate: c, pressure_pa: p } = SITES[key];
    assert.ok(c.min > 140 && c.max < 300 && c.min < c.max, `${key} temperatures ${c.min}–${c.max} K`);
    assert.ok(c.minAt >= 0 && c.minAt < c.maxAt && c.maxAt < 1, `${key}: coldest before warmest`);
    assert.ok(p > 400 && p < 1200, `${key} pressure ${p} Pa`);
  }
});

test("a site's radiation follows its air: Gale's pressure gives the 35% baseline, thinner air more", () => {
  const sim2 = loadSim();
  sim2.SITES.galeLike = { ...SITES.acidalia, pressure_pa: sim2.GALE_PRESSURE_PA };
  assert.equal(sim2.siteRadiation({ id: "galeLike" }), sim2.BASE_RADIATION);
  assert.equal(sim2.siteRadiation({ id: "home" }), sim2.BASE_RADIATION, "a mission's own map keeps the baseline");
  const byPressure = [...KEYS].sort((a, b) => SITES[a].pressure_pa - SITES[b].pressure_pa);
  for (let i = 1; i < byPressure.length; i++) {
    assert.ok(sim2.siteRadiation({ id: byPressure[i] }) < sim2.siteRadiation({ id: byPressure[i - 1] }),
      `${byPressure[i]} has more air above it than ${byPressure[i - 1]}, so less radiation`);
  }
  // Guo et al. (2017): D = 217.82 − 0.027 P, scaled from Gale.
  const p = SITES["mawrth-vallis"].pressure_pa;
  const want = 35 * (217.82 - 0.027 * p) / (217.82 - 0.027 * 853.0);
  assert.ok(Math.abs(sim2.siteRadiation({ id: "mawrth-vallis" }) - want) < 1e-12);
});
