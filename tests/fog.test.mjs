// Fog of war (js/fog.js, D12): only discovered ground shows and can be built
// on. A mission's home site starts with its starting area discovered; other
// sites start fogged.

import test from "node:test";
import assert from "node:assert/strict";
import { home } from "./helpers.mjs";
import { loadSim, snapshot } from "./load-sim.mjs";

const sim = loadSim();
const { SITES } = sim;
const KEYS = Object.keys(SITES);

// A mission at the given sites, the first one home.
function mission(s, sites, seed = 7) {
  s.createState({ ...s.missionById("the-outpost"), map: null, events: null, sites, startArea: undefined }, seed, "normal");
  return s.state;
}
const discovered = (site) => site.fog.reduce((n, f) => n + (f > 0 ? 1 : 0), 0);

test("reveal discovers exactly the hex disc of its radius, and says which tiles were new", () => {
  const site = sim.generateSite("chryse", 1);
  sim.createFog(site, 0);
  const centre = sim.tileAt(site, 40, 30);
  const first = sim.reveal(site, centre, 5);
  assert.equal(first.length, 91, "1 + 6 + 12 + 18 + 24 + 30");
  for (const t of site.tiles) assert.equal(sim.isDiscovered(site, t), sim.hexDistance(t, centre) <= 5, `${t.col},${t.row}`);
  assert.equal(sim.reveal(site, centre, 5).length, 0, "nothing new the second time");
  assert.equal(sim.reveal(site, sim.tileAt(site, 41, 30), 5).length, 11, "one step east uncovers one new edge of 11 tiles");
  // At a corner the disc is clipped, not wrapped.
  const corner = sim.generateSite("chryse", 1);
  sim.createFog(corner, 0);
  assert.equal(sim.reveal(corner, sim.tileAt(corner, 0, 0), 2).length, discovered(corner));
  assert.ok(discovered(corner) < 19);
});

test("a starting area holds 70–90 tiles round the start, for every site and many seeds", () => {
  const page = loadSim();   // one page, many missions
  for (const key of KEYS) {
    for (let seed = 1; seed <= 60; seed++) {
      const state = mission(page, [key], seed);
      const site = state.sites[0];
      const n = discovered(site);
      assert.ok(n >= 70 && n <= 90, `${key} seed ${seed}: ${n} tiles`);
      const [c, r] = SITES[key].start;
      const centre = sim.tileAt(site, c, r);
      for (const t of site.tiles) {
        if (sim.hexDistance(t, centre) <= 2) assert.ok(sim.isDiscovered(site, t), `${key} seed ${seed}: the start's ring at ${t.col},${t.row}`);
      }
      for (const t of page.buildings(state.outposts[0])) assert.ok(page.isDiscovered(site, t), "the outpost stands on discovered ground");
    }
  }
});

test("the starting area's edge is irregular, and depends on the seed", () => {
  const shapes = new Set();
  for (let seed = 1; seed <= 6; seed++) shapes.add(mission(loadSim(), ["acidalia"], seed).sites[0].fog.join(""));
  assert.equal(shapes.size, 6);
});

test("fogged ground can't be built on, and says why", () => {
  const s = loadSim();
  const state = mission(s, ["chryse"]);
  const { site, outpost } = home(s);
  outpost.resources.materials = state.credits = 1e6;
  // A fogged tile on the edge of the starting area.
  const edge = site.tiles.find((t) => !sim.isDiscovered(site, t) && s.neighbors(site, t).some((n) => s.isDiscovered(site, n)));
  assert.ok(edge);
  assert.equal(s.canPlaceOn(site, edge), false);
  // No rovers in this mission: nothing to send.
  assert.equal(s.buildBlocker(site, "solar", edge), "Unexplored ground: nobody has been out there yet.");
  assert.equal(s.act({ kind: "build", site: 0, tile: s.tileIndex(site, edge), type: "solar" }), "Unexplored ground: nobody has been out there yet.");
  // With rovers, the way to explore it.
  s.state.mission = { ...s.state.mission, rovers: true };
  assert.equal(s.buildBlocker(site, "solar", edge), "Unexplored ground. Send a crewed rover to explore it.");
  // Once discovered, the fog is no longer the reason.
  s.reveal(site, edge, 0);
  assert.doesNotMatch(s.buildBlocker(site, "solar", edge) || "", /Unexplored ground/);
});

test("other sites start fogged; their landing zone stays fogged until something lands", () => {
  const s = loadSim();
  const state = mission(s, ["chryse", "acidalia", "utopia"]);
  for (const site of state.sites.slice(1)) {
    assert.equal(discovered(site), 0, site.id);
    const [c, r] = SITES[site.id].landingZone;
    assert.equal(s.isDiscovered(site, s.tileAt(site, c, r)), false);
  }
  const landed = s.revealLanding(state.sites[1]);
  assert.equal(landed.length, 61, "radius 4: 1 + 6 + 12 + 18 + 24");
  assert.equal(s.exploredShare(state.sites[1]), 61 / (60 * 40));
});

test("a mission's own map, from before sites, starts fully discovered", () => {
  const s = loadSim();
  s.createState({ ...s.missionById("first-night"), sites: undefined }, 1101, "normal");
  assert.equal(s.exploredShare(home(s).site), 1);
});

test("fog survives a save and a restore", () => {
  const s = loadSim();
  const state = mission(s, ["chryse", "utopia"]);
  s.reveal(state.sites[1], s.tileAt(state.sites[1], 10, 10), 3);
  const back = loadSim().restore(s.serialize(state));
  assert.equal(snapshot(back.sites.map((x) => x.fog)), snapshot(state.sites.map((x) => x.fog)));
  // A damaged fog string is refused.
  const save = JSON.parse(s.serialize(state));
  save.state.sites[0].fog = save.state.sites[0].fog.slice(1);
  assert.throws(() => loadSim().restore(JSON.stringify(save)), (e) => e.name === "SaveError");
});

test("fog never changes terrain: the map is the same discovered or not", () => {
  for (const key of KEYS) {
    const s = loadSim();
    const state = mission(s, [key, KEYS[(KEYS.indexOf(key) + 1) % KEYS.length]], 31);
    const plain = sim.generateSite(key, 31);
    // The start clears its outpost's tiles to regolith (as before fog); compare the rest.
    const outpostTiles = new Set(state.outposts[0].tiles);
    state.sites[0].tiles.forEach((t, i) => { if (!outpostTiles.has(i)) assert.equal(t.terrain, plain.tiles[i].terrain, `${key} ${t.col},${t.row}`); });
    s.reveal(state.sites[1], s.tileAt(state.sites[1], 50, 30), 8);
    assert.equal(state.sites[1].tiles.map((t) => t.terrain).join(), sim.generateSite(state.sites[1].id, 31).tiles.map((t) => t.terrain).join());
  }
});
