// Fog of war (D12). Each site keeps `site.fog`, one number per tile in tile
// order: 0 fogged, 1 discovered (step 18 adds 2, surveyed). A plain array, so
// it hashes and saves like the rest of the state; a save stores it as one
// character per tile (js/save.js).
//
// Only three things lift the fog: a mission's starting area, a crewed rover
// as it drives (radius 5, step 15), and a pioneer landing's area (step 22).
// Fogged ground can't be built on, and the game never shows its terrain. A
// mission's own 11 × 8 map, from before sites, starts fully discovered.

const LANDING_REVEAL = 4;   // tiles around a pioneer landing that it reveals (step 22)
// The starting area: an oval rx columns by ry rows of radius, its edge pushed
// in and out by up to `wobble` (a share of the radius) from the site's seed.
const START_AREA = { rx: 5.8, ry: 4.4, wobble: 0.15 };

// A site's fog, every tile set to `value`.
function createFog(site, value) {
  site.fog = new Array(site.tiles.length).fill(value);
}

// Discovered: 1, or 2 once a rover's radar has surveyed it (step 18).
function isDiscovered(site, t) {
  return site.fog[tileIndex(site, t)] > 0;
}

// The tiles of a site within hex distance `radius` of a tile.
function tilesWithin(site, centre, radius) {
  const out = [];
  for (let row = Math.max(0, centre.row - radius); row <= Math.min(site.rows - 1, centre.row + radius); row++) {
    for (let col = Math.max(0, centre.col - radius - 1); col <= Math.min(site.cols - 1, centre.col + radius + 1); col++) {
      const t = site.tiles[row * site.cols + col];
      if (hexDistance(t, centre) <= radius) out.push(t);
    }
  }
  return out;
}

// Discover every tile within `radius` steps of `centre`. Returns the tiles
// that were fogged until now, for discovery messages (step 17).
function reveal(site, centre, radius) {
  const changed = [];
  const r0 = Math.max(0, centre.row - radius), r1 = Math.min(site.rows - 1, centre.row + radius);
  const c0 = Math.max(0, centre.col - radius - 1), c1 = Math.min(site.cols - 1, centre.col + radius + 1);
  for (let row = r0; row <= r1; row++) {
    for (let col = c0; col <= c1; col++) {
      const i = row * site.cols + col, t = site.tiles[i];
      if (site.fog[i] === 0 && hexDistance(t, centre) <= radius) {
        site.fog[i] = 1;
        changed.push(t);
      }
    }
  }
  return changed;
}

// A mission's starting area: an irregular oval around the start, about 10
// tiles across and 70–90 tiles in all. Its edge comes from a generator of its
// own, seeded from the mission and the site, so it never touches the terrain.
// Returns the tiles it discovered.
function revealStartArea(site, at, missionSeed, shape = START_AREA) {
  const rng = createRng(siteSeed(missionSeed, `${site.id}:start`));
  // Three harmonics round the oval, with random phases and shares that sum to 1.
  const weights = [rngNext(rng) + 0.5, rngNext(rng) + 0.5, rngNext(rng) + 0.5];
  const total = weights[0] + weights[1] + weights[2];
  const harmonics = weights.map((w) => {
    const phase = rngNext(rng) * 2 * Math.PI;
    return { a: (w / total) * shape.wobble, c: detCos(phase), s: detSin(phase) };
  });
  const cx = at[0] + 0.5 * (at[1] & 1), cy = at[1];
  const changed = [];
  site.tiles.forEach((t, i) => {
    const dx = (t.col + 0.5 * (t.row & 1) - cx) / shape.rx, dy = (t.row - cy) / shape.ry;
    const d2 = dx * dx + dy * dy;
    let edge = 1;
    if (d2 > 0) {
      // The direction's cos θ and sin θ, and from them cos kθ and sin kθ.
      const d = Math.sqrt(d2), c1 = dx / d, s1 = dy / d;
      const c2 = c1 * c1 - s1 * s1, s2 = 2 * s1 * c1;
      const c3 = c1 * c2 - s1 * s2, s3 = s1 * c2 + c1 * s2;
      const k = [[c1, s1], [c2, s2], [c3, s3]];
      for (let j = 0; j < 3; j++) edge += harmonics[j].a * (k[j][0] * harmonics[j].c + k[j][1] * harmonics[j].s);
    }
    if (d2 <= edge && site.fog[i] === 0) {
      site.fog[i] = 1;
      changed.push(t);
    }
  });
  return changed;
}

// A pioneer landing's area, around the site's landing zone (step 22).
function revealLanding(site) {
  const [col, row] = SITES[site.id].landingZone;
  return reveal(site, tileAt(site, col, row), LANDING_REVEAL);
}

// The share of a site discovered, 0 to 1.
function exploredShare(site) {
  return site.fog.reduce((n, f) => n + (f > 0 ? 1 : 0), 0) / site.fog.length;
}

// ---------- Discoveries and points of interest (step 17) ----------
// What exploring finds is reported once, ever: the first ice of each ice
// field, the first high-resource ground of each deposit (site.features), and
// each point of interest (SITES[…].pois) as it comes out of the fog. The keys
// reported are kept in site.found. A crewed rover that comes within a tile of
// a point of interest visits it, once (site.visited), for science credits.

const sitePois = (site) => (Object.hasOwn(SITES, site.id) && SITES[site.id].pois) || [];

const DISCOVERY_LINES = {
  "ice-field": { terrain: "ice", text: (d) => `Ice field to the ${d}! That's water, if we can get an extractor out there.` },
  deposit: { terrain: "resource", text: (d) => `Mineral-rich ground to the ${d}. A Mine out there would pay.` },
};

// The compass direction from one tile to another, in eight points, map north
// up. Compared by ratios (tan 22.5° ≈ 0.414), so no trigonometry is needed.
function compass(from, to) {
  const dx = (to.col + 0.5 * (to.row & 1)) - (from.col + 0.5 * (from.row & 1));
  const dy = (to.row - from.row) * 0.866;
  const ax = Math.abs(dx), ay = Math.abs(dy);
  const ns = dy < 0 ? "north" : "south", ew = dx > 0 ? "east" : "west";
  if (ay < 0.414 * ax) return ew;
  if (ax < 0.414 * ay) return ns;
  return `${ns}-${ew}`;
}

// Mark as found whatever a mission starts in sight of, so it isn't announced
// when a rover later reveals more of it.
function markStartFound(site) {
  (site.features || []).forEach((f, i) => {
    const says = DISCOVERY_LINES[f.kind], centre = tileAt(site, f.centre[0], f.centre[1]);
    if (!says || !centre) return;
    if (site.tiles.some((t) => isDiscovered(site, t) && t.terrain === says.terrain && hexDistance(t, centre) <= f.radius)) site.found.push(`feature:${i}`);
  });
  for (const poi of sitePois(site)) if (isDiscovered(site, tileAt(site, poi.at[0], poi.at[1]))) site.found.push(`poi:${poi.id}`);
}

// Report what newly revealed tiles show, as seen from tile `from`.
function checkDiscoveries(site, tiles, from) {
  if (!tiles.length) return;
  const s = state.sites.indexOf(site);
  (site.features || []).forEach((f, i) => {
    const key = `feature:${i}`, says = DISCOVERY_LINES[f.kind];
    if (!says || site.found.includes(key)) return;
    const centre = tileAt(site, f.centre[0], f.centre[1]);
    const hit = centre && tiles.find((t) => t.terrain === says.terrain && hexDistance(t, centre) <= f.radius);
    if (!hit) return;
    site.found.push(key);
    emit(says.text(compass(from, hit)), "good", { site: s, tile: tileIndex(site, hit), pulse: true });
  });
  for (const poi of sitePois(site)) {
    const key = `poi:${poi.id}`, t = tileAt(site, poi.at[0], poi.at[1]);
    if (site.found.includes(key) || !tiles.includes(t)) continue;
    site.found.push(key);
    emit(`There's something out to the ${compass(from, t)}. It looks like ${poi.name}!`, "good", { site: s, tile: tileIndex(site, t), pulse: true });
  }
}

// A crewed rover on tile t visits any point of interest within a tile: its
// science credits, once.
function visitPois(site, t) {
  for (const poi of sitePois(site)) {
    const at = tileAt(site, poi.at[0], poi.at[1]);
    if (site.visited.includes(poi.id) || hexDistance(at, t) > 1) continue;
    site.visited.push(poi.id);
    state.credits += poi.science;
    state.creditsEarned += poi.science;
    emit(`${poi.text} (+${poi.science} credits of science)`, "good", { site: state.sites.indexOf(site), tile: tileIndex(site, at) });
  }
}
