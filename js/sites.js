// Sites: real places on Mars, each one continuous hex map. A mission lists
// the sites it knows about (`sites`), and createState() generates each from
// the mission's seed. Missions without `sites` keep their 11 × 8 handmade or
// seeded maps on a site called "home", until step 12 moves them here.
//
// Coordinates are planetocentric, with longitude east-positive in
// (−180°, 180°]. Elevations are MOLA heights above the areoid, read from the
// MEGDR 16 pixel/degree grid at each site's coordinates (the nearest bin; the
// three landers come out within 20 m of their published MOLA heights).
// Every value's source is in docs/PHYSICS.md § Sites.
//
// A tile is about 50 m across (provisional, set in step 9; rover speeds in
// step 14 may revise it), so a 96 × 64 site is about 4.8 × 2.8 km.
//
// The terrain of a site is a game model, loosely after its character:
//   terrain      weights for the base layer (pickWeighted)
//   features     clumps laid over it: { kind, count, radius: [min, max] },
//                scattered by the seed, or { kind, at: [col, row], radius }
//                kinds: ice-field (ice), boulders (rocky), deposit
//                (resource), ridge (an impassable line)
//   start        where a mission's outpost starts, unless the mission says
//   landingZone  where a pioneer landing sets down (step 22)
// Both are cleared to buildable regolith, with the tiles around them.

const SITE_TILE_M = 50;   // metres across a tile (provisional)

const SITES = {
  acidalia: {
    name: "Acidalia Planitia",
    // The Ares 3 landing site of The Martian: NASA/JPL caption for PIA19913,
    // "31.3 degrees north latitude, 331.3 degrees east longitude".
    lat_deg: 31.3, lon_deg: -28.7,
    elevation_m: -4124,   // MOLA MEGDR at the coordinates above
    size: [96, 64],
    terrain: { regolith: 12, rocky: 2, ice: 1, resource: 1, impassable: 0.5 },
    features: [
      { kind: "ice-field", count: 5, radius: [3, 7] },
      { kind: "boulders", count: 3, radius: [2, 4] },
      { kind: "deposit", count: 2, radius: [2, 3] },
    ],
    background: "assets/sites/acidalia.webp",
    start: [48, 32],
    landingZone: [52, 36],
    blurb: "The plain where Ares 3 landed in The Martian.",
  },
  "ares-vallis": {
    name: "Ares Vallis",
    // Mars Pathfinder's landing site, 19.095° N 326.747° E: PDS Orbital Data
    // Explorer, "Existing and Proposed Landing Sites".
    lat_deg: 19.095, lon_deg: -33.253,
    elevation_m: -3681,
    size: [96, 64],
    terrain: { regolith: 6, rocky: 4, ice: 0.3, resource: 2, impassable: 1 },
    features: [
      { kind: "boulders", count: 8, radius: [2, 5] },
      { kind: "deposit", count: 4, radius: [2, 4] },
      { kind: "ridge", count: 3, radius: [6, 12] },
    ],
    background: "assets/sites/ares-vallis.webp",
    start: [48, 32],
    landingZone: [44, 28],
    blurb: "Where Mars Pathfinder landed in 1997.",
  },
  "oxia-planum": {
    name: "Oxia Planum",
    // The plain's centre in the USGS Gazetteer of Planetary Nomenclature
    // (feature 15821): 17.28° N 334.29° E. Rosalind Franklin's target ellipse
    // lies within it, but no single published centre for it was found.
    lat_deg: 17.28, lon_deg: -25.71,
    elevation_m: -2970,
    size: [96, 64],
    terrain: { regolith: 7, rocky: 2, ice: 0.2, resource: 3, impassable: 0.5 },
    features: [
      { kind: "deposit", count: 6, radius: [3, 6] },
      { kind: "boulders", count: 3, radius: [2, 4] },
    ],
    background: "assets/sites/oxia-planum.webp",
    start: [48, 32],
    landingZone: [54, 30],
    blurb: "A plain chosen as the landing site of ESA's Rosalind Franklin rover.",
  },
  "mawrth-vallis": {
    name: "Mawrth Vallis",
    // A candidate landing site for Curiosity, 23.9883° N 341.0399° E
    // (Golombek et al., 2011): PDS Orbital Data Explorer, as above.
    lat_deg: 23.9883, lon_deg: -18.9601,
    elevation_m: -2286,
    size: [96, 64],
    terrain: { regolith: 6, rocky: 3, ice: 0.2, resource: 4, impassable: 1 },
    features: [
      { kind: "deposit", count: 7, radius: [3, 6] },
      { kind: "ridge", count: 2, radius: [5, 10] },
    ],
    background: "assets/sites/mawrth-vallis.webp",
    start: [48, 32],
    landingZone: [42, 34],
    blurb: "A valley that was a candidate landing site for NASA's Curiosity rover.",
  },
  chryse: {
    name: "Chryse Planitia",
    // Viking 1's landing site, 22.269° N 312.049° E: PDS Orbital Data
    // Explorer, as above.
    lat_deg: 22.269, lon_deg: -47.951,
    elevation_m: -3643,
    size: [96, 64],
    terrain: { regolith: 10, rocky: 3, ice: 0.3, resource: 1, impassable: 0.5 },
    features: [
      { kind: "boulders", count: 6, radius: [2, 4] },
      { kind: "deposit", count: 2, radius: [2, 3] },
    ],
    background: "assets/sites/chryse.webp",
    start: [48, 32],
    landingZone: [50, 28],
    blurb: "The plain where Viking 1 landed in 1976.",
  },
  utopia: {
    name: "Utopia Planitia",
    // Viking 2's landing site, 47.668° N 134.280° E: PDS Orbital Data
    // Explorer, as above.
    lat_deg: 47.668, lon_deg: 134.28,
    elevation_m: -4500,
    size: [96, 64],
    terrain: { regolith: 8, rocky: 2, ice: 3, resource: 0.5, impassable: 0.5 },
    features: [
      { kind: "ice-field", count: 7, radius: [3, 8] },
      { kind: "boulders", count: 2, radius: [2, 3] },
    ],
    background: "assets/sites/utopia.webp",
    start: [48, 32],
    landingZone: [46, 36],
    blurb: "The plain where Viking 2 landed in 1976.",
  },
  arcadia: {
    name: "Arcadia Planitia",
    // The plain's centre in the USGS Gazetteer (feature 348): 46.66° N
    // 192.00° E, the first of its listed control networks.
    lat_deg: 46.66, lon_deg: -168,
    elevation_m: -4010,
    size: [96, 64],
    terrain: { regolith: 8, rocky: 1, ice: 4, resource: 0.3, impassable: 0.3 },
    features: [
      { kind: "ice-field", count: 9, radius: [4, 9] },
    ],
    background: "assets/sites/arcadia.webp",
    start: [48, 32],
    landingZone: [52, 30],
    blurb: "A northern plain about 2 200 km across.",
  },
};

const SITE_FEATURE_TERRAIN = { "ice-field": "ice", boulders: "rocky", deposit: "resource", ridge: "impassable" };

// A site's own generator seed: FNV-1a over "missionSeed:siteKey", so a site's
// terrain depends only on the mission's seed and which site it is.
function siteSeed(missionSeed, key) {
  const text = `${missionSeed >>> 0}:${key}`;
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

// Great-circle distance between two sites, by the haversine formula, on a
// sphere of Mars's volumetric mean radius.
function siteDistanceKm(a, b) {
  const rad = Math.PI / 180;
  const p1 = a.lat_deg * rad, p2 = b.lat_deg * rad;
  const dp = p2 - p1, dl = (b.lon_deg - a.lon_deg) * rad;
  const s1 = detSin(dp / 2), s2 = detSin(dl / 2);
  const h = Math.min(1, s1 * s1 + detCos(p1) * detCos(p2) * s2 * s2);
  return 2 * MARS_RADIUS_KM * detAsin(Math.sqrt(h));
}

// Lay a clump of one terrain on the site: a random walk from `centre` that
// never strays more than `radius` steps from it, `radius² × 2` steps long. A
// ridge walks on in one direction instead, with a little wander.
function layFeature(site, rng, kind, centre, radius) {
  const terrain = SITE_FEATURE_TERRAIN[kind];
  let t = tileAt(site, centre[0], centre[1]);
  if (!t) return;
  if (kind === "ridge") {
    let dir = Math.floor(rngNext(rng) * 6);
    for (let i = 0; i <= radius * 2 && t; i++) {
      t.terrain = terrain;
      if (rngNext(rng) < 0.3) dir = (dir + (rngNext(rng) < 0.5 ? 5 : 1)) % 6;   // a slight bend
      t = neighbors(site, t)[dir] || null;
    }
    return;
  }
  const home = t;
  for (let i = 0; i < radius * radius * 2; i++) {
    t.terrain = terrain;
    const options = neighbors(site, t).filter((n) => hexDistance(n, home) <= radius);
    t = options.length ? options[Math.floor(rngNext(rng) * options.length)] : home;
  }
}

// Clear a tile and the ring around it to buildable regolith.
function clearArea(site, at, radius = 2) {
  const centre = tileAt(site, at[0], at[1]);
  if (!centre) return;
  for (const t of site.tiles) if (hexDistance(t, centre) <= radius) t.terrain = "regolith";
}

// A site's map, generated in layers from its own seed: weighted base terrain,
// then features, then the start and the landing zone cleared. For tests,
// `layers` can stop early ("base", "features"), and `placed`, an array,
// collects each feature's { kind, centre, radius }.
function generateSite(key, missionSeed, layers = "all", placed = null) {
  const def = SITES[key];
  const [cols, rows] = def.size;
  const rng = createRng(siteSeed(missionSeed, key));
  const weights = Object.entries(def.terrain);
  const tiles = [];
  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < cols; col++) tiles.push({ col, row, terrain: pickWeighted(rng, weights), building: null });
  }
  const site = { id: key, cols, rows, tiles };
  if (layers === "base") return site;
  for (const f of def.features) {
    const radii = Array.isArray(f.radius) ? f.radius : [f.radius, f.radius];
    const centres = f.at ? [f.at] : Array.from({ length: f.count }, () => [Math.floor(rngNext(rng) * cols), Math.floor(rngNext(rng) * rows)]);
    for (const centre of centres) {
      const radius = radii[0] + Math.floor(rngNext(rng) * (radii[1] - radii[0] + 1));
      if (placed) placed.push({ kind: f.kind, centre, radius });
      layFeature(site, rng, f.kind, centre, radius);
    }
  }
  if (layers === "features") return site;
  clearArea(site, def.start);
  clearArea(site, def.landingZone);
  return site;
}
