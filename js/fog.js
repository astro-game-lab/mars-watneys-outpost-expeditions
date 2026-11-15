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

function isDiscovered(site, t) {
  return site.fog[tileIndex(site, t)] > 0;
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
