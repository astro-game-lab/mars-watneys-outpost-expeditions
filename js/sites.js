// Sites: real places on Mars, each one continuous hex map. A mission lists
// the sites it knows about (`sites`), and createState() generates each from
// the mission's seed. Missions without `sites` keep their 11 × 8 handmade or
// seeded maps on a site called "home", until step 12 moves them here.
//
// Coordinates are planetocentric, with longitude east-positive in
// (−180°, 180°]. Elevations are MOLA heights above the areoid, read from the
// MEGDR 16 pixel/degree grid at each site's coordinates (the nearest bin; the
// three landers come out within 20 m of their published MOLA heights).
// Every value's source is in docs/PHYSICS.md § Sites. Each site's climate
// (the outside temperature curve, as OUTSIDE_K) and mean surface pressure come
// from the Mars Climate Database at one season, northern spring equinox: the
// game has no seasons. The pressure sets the site's radiation (siteRadiation).
//
// A tile is about 50 m across (provisional, set in step 9; rover speeds in
// step 14 may revise it), so a 60 × 40 site is about 3.0 × 1.75 km.
//
// The terrain of a site is a game model, loosely after its character:
//   terrain      weights for the base layer (pickWeighted)
//   features     clumps laid over it: { kind, count, radius: [min, max] },
//                scattered by the seed, or { kind, at: [col, row], radius };
//                a ridge may set `dir`, a neighbour index (0 E, 1 W, 2 NW,
//                3 NE, 4 SW, 5 SE), to run straight that way
//                kinds: ice-field (ice), boulders (rocky), deposit
//                (resource), ridge (an impassable line)
//   start        where a mission's outpost starts, unless the mission says
//   landingZone  where a pioneer landing sets down (step 22)
//   outcrops     how many outcrop tiles to lay, in small clusters (step 23): exposed rock
//                layers to sample, most where old water left clays and sediments
//   buriedIce    zones of ice under the regolith: { count, radius: [min, max] },
//                scattered by the seed. Ice is also buried round every ice
//                field. A rover's radar survey finds it (js/vehicles.js).
//   orbitalIce   true where orbital radar has mapped the buried ice: its zones
//                show faintly through the fog
//   pois         points of interest: { id, name, at: [col, row], science,
//                text }. A crewed rover that reaches one earns its science
//                credits once, and the crew say its `text` (js/fog.js).
// All of these are cleared to buildable regolith, with the tiles around them.
//
// The three landers (Pathfinder, Viking 1 and 2) are at their sites'
// coordinates, so they belong at the middle of the map, where the starting
// outpost is. Each is drawn about 12 tiles (600 m) away instead, out in the
// fog, for a crewed rover to find: a departure in docs/PHYSICS.md.

const SITE_TILE_M = 50;   // metres across a tile (provisional)
// Each background shows this much ground past every edge of the map, so the
// ground runs on to the window's edge where the camera pans past the map.
const SITE_BAND_M = 360;
// A site's `background` is one image of the map and its band. A site may also
// have `backgroundTiles`: the same ground at full resolution, cut into
// `tile`-px squares, rows × cols, named `<dir>/r<row>-c<col>.webp`, each with
// `bleed` px of its neighbours round it (clipped at the image's edge). The
// renderer draws `background` first and the tiles in view over it, loading
// them as they come into view.

const SITES = {
  acidalia: {
    name: "Acidalia Planitia",
    // The Ares 3 landing site of The Martian: NASA/JPL caption for PIA19913,
    // "31.3 degrees north latitude, 331.3 degrees east longitude".
    lat_deg: 31.3, lon_deg: -28.7,
    elevation_m: -4124,   // MOLA MEGDR at the coordinates above
    // Mars Climate Database v6.2, northern spring equinox (Ls 0°), average
    // climatology: air at 2 m, and the mean surface pressure over the sol.
    climate: { min: 187.5, max: 229.9, minAt: 6/24, maxAt: 16/24 },
    pressure_pa: 840.2,
    size: [60, 40],
    terrain: { regolith: 12, rocky: 2, ice: 1, resource: 1, impassable: 0.5 },
    features: [
      { kind: "ice-field", count: 2, radius: [3, 7] },
      { kind: "boulders", count: 1, radius: [2, 4] },
      { kind: "deposit", count: 1, radius: [2, 3] },
    ],
    background: "assets/sites/acidalia.webp",
    backgroundTiles: { dir: "assets/sites/acidalia", width: 6800, height: 4478, tile: 1024, bleed: 2, rows: 5, cols: 7 },
    start: [30, 20],
    landingZone: [34, 24],
    outcrops: 6,
    blurb: "The plain where Ares 3 landed in The Martian.",
  },
  "ares-vallis": {
    name: "Ares Vallis",
    // Mars Pathfinder's landing site, 19.095° N 326.747° E: PDS Orbital Data
    // Explorer, "Existing and Proposed Landing Sites".
    lat_deg: 19.095, lon_deg: -33.253,
    elevation_m: -3681,
    // Mars Climate Database v6.2, northern spring equinox (Ls 0°), average
    // climatology: air at 2 m, and the mean surface pressure over the sol.
    climate: { min: 195.9, max: 240.6, minAt: 6/24, maxAt: 15/24 },
    pressure_pa: 793.6,
    size: [60, 40],
    terrain: { regolith: 6, rocky: 4, ice: 0.3, resource: 2, impassable: 1 },
    features: [
      { kind: "boulders", count: 3, radius: [2, 5] },
      { kind: "deposit", count: 2, radius: [2, 4] },
      { kind: "ridge", count: 1, radius: [4, 8] },
    ],
    background: "assets/sites/ares-vallis.webp",
    backgroundTiles: { dir: "assets/sites/ares-vallis", width: 6800, height: 4478, tile: 1024, bleed: 2, rows: 5, cols: 7 },
    start: [30, 20],
    landingZone: [26, 16],
    outcrops: 12,
    pois: [{
      id: "pathfinder", name: "Mars Pathfinder", at: [42, 14], science: 300,
      // NASA/JPL, "Mars Pathfinder Winds Down After Phenomenal Mission", Nov. 1997.
      text: "That's Mars Pathfinder! It landed here on 4 July 1997, with a little rover called Sojourner. The lander lasted nearly three times its 30-day design life, and Sojourner twelve times its seven.",
    }],
    blurb: "Where Mars Pathfinder landed in 1997.",
  },
  "oxia-planum": {
    name: "Oxia Planum",
    // The plain's centre in the USGS Gazetteer of Planetary Nomenclature
    // (feature 15821): 17.28° N 334.29° E. Rosalind Franklin's target ellipse
    // lies within it, but no single published centre for it was found.
    lat_deg: 17.28, lon_deg: -25.71,
    elevation_m: -2970,
    // Mars Climate Database v6.2, northern spring equinox (Ls 0°), average
    // climatology: air at 2 m, and the mean surface pressure over the sol.
    climate: { min: 193.4, max: 242.9, minAt: 6/24, maxAt: 14/24 },
    pressure_pa: 742.4,
    size: [60, 40],
    terrain: { regolith: 7, rocky: 2, ice: 0.2, resource: 3, impassable: 0.5 },
    features: [
      { kind: "deposit", count: 2, radius: [3, 6] },
      { kind: "boulders", count: 1, radius: [2, 4] },
    ],
    background: "assets/sites/oxia-planum.webp",
    backgroundTiles: { dir: "assets/sites/oxia-planum", width: 6800, height: 4478, tile: 1024, bleed: 2, rows: 5, cols: 7 },   // Acidalia's for now
    start: [30, 20],
    landingZone: [36, 18],
    outcrops: 20,
    blurb: "A plain chosen as the landing site of ESA's Rosalind Franklin rover.",
  },
  "mawrth-vallis": {
    name: "Mawrth Vallis",
    // A candidate landing site for Curiosity, 23.9883° N 341.0399° E
    // (Golombek et al., 2011): PDS Orbital Data Explorer, as above.
    lat_deg: 23.9883, lon_deg: -18.9601,
    elevation_m: -2286,
    // Mars Climate Database v6.2, northern spring equinox (Ls 0°), average
    // climatology: air at 2 m, and the mean surface pressure over the sol.
    climate: { min: 190.1, max: 239.2, minAt: 5/24, maxAt: 15/24 },
    pressure_pa: 698.7,
    size: [60, 40],
    terrain: { regolith: 6, rocky: 3, ice: 0.2, resource: 4, impassable: 1 },
    features: [
      { kind: "deposit", count: 3, radius: [3, 6] },
      { kind: "ridge", count: 1, radius: [4, 8] },
    ],
    background: "assets/sites/mawrth-vallis.webp",
    backgroundTiles: { dir: "assets/sites/mawrth-vallis", width: 6800, height: 4478, tile: 1024, bleed: 2, rows: 5, cols: 7 },   // Acidalia's for now
    start: [30, 20],
    landingZone: [24, 22],
    outcrops: 24,
    blurb: "A valley that was a candidate landing site for NASA's Curiosity rover.",
  },
  chryse: {
    name: "Chryse Planitia",
    // Viking 1's landing site, 22.269° N 312.049° E: PDS Orbital Data
    // Explorer, as above.
    lat_deg: 22.269, lon_deg: -47.951,
    elevation_m: -3643,
    // Mars Climate Database v6.2, northern spring equinox (Ls 0°), average
    // climatology: air at 2 m, and the mean surface pressure over the sol.
    climate: { min: 192.4, max: 237.4, minAt: 5/24, maxAt: 15/24 },
    pressure_pa: 797.9,
    size: [60, 40],
    terrain: { regolith: 10, rocky: 3, ice: 0.3, resource: 1, impassable: 0.5 },
    features: [
      { kind: "boulders", count: 2, radius: [2, 4] },
      { kind: "deposit", count: 1, radius: [2, 3] },
    ],
    background: "assets/sites/chryse.webp",
    backgroundTiles: { dir: "assets/sites/chryse", width: 6800, height: 4478, tile: 1024, bleed: 2, rows: 5, cols: 7 },
    start: [30, 20],
    landingZone: [32, 16],
    outcrops: 8,
    pois: [{
      id: "viking-1", name: "Viking 1", at: [18, 26], science: 300,
      // NASA Science, Viking 1: landed 20 July 1976, "operated until Nov. 11, 1982".
      text: "Viking 1! It set down here on 20 July 1976, the first of the two Viking landers, and kept working until November 1982.",
    }],
    blurb: "The plain where Viking 1 landed in 1976.",
  },
  utopia: {
    name: "Utopia Planitia",
    // Viking 2's landing site, 47.668° N 134.280° E: PDS Orbital Data
    // Explorer, as above.
    lat_deg: 47.668, lon_deg: 134.28,
    elevation_m: -4500,
    // Mars Climate Database v6.2, northern spring equinox (Ls 0°), average
    // climatology: air at 2 m, and the mean surface pressure over the sol.
    climate: { min: 172.0, max: 207.1, minAt: 5/24, maxAt: 15/24 },
    pressure_pa: 876.2,
    size: [60, 40],
    terrain: { regolith: 8, rocky: 2, ice: 3, resource: 0.5, impassable: 0.5 },
    features: [
      { kind: "ice-field", count: 3, radius: [3, 8] },
      { kind: "boulders", count: 1, radius: [2, 3] },
    ],
    background: "assets/sites/utopia.webp",
    backgroundTiles: { dir: "assets/sites/utopia", width: 6800, height: 4478, tile: 1024, bleed: 2, rows: 5, cols: 7 },   // Acidalia's for now
    start: [30, 20],
    landingZone: [28, 24],
    outcrops: 4,
    pois: [{
      id: "viking-2", name: "Viking 2", at: [40, 27], science: 300,
      // NASA Science, Viking 2: landed at Utopia Planitia on 3 Sept. 1976; "The
      // last data from Viking Lander 2 arrived at Earth on April 11, 1980."
      text: "That's Viking 2. It landed here on 3 September 1976, and its last data reached Earth on 11 April 1980.",
    }],
    blurb: "The plain where Viking 2 landed in 1976.",
  },
  arcadia: {
    name: "Arcadia Planitia",
    // The plain's centre in the USGS Gazetteer (feature 348): 46.66° N
    // 192.00° E, the first of its listed control networks.
    lat_deg: 46.66, lon_deg: -168,
    elevation_m: -4010,
    // Mars Climate Database v6.2, northern spring equinox (Ls 0°), average
    // climatology: air at 2 m, and the mean surface pressure over the sol.
    climate: { min: 171.5, max: 212.0, minAt: 5/24, maxAt: 15/24 },
    pressure_pa: 836.8,
    size: [60, 40],
    terrain: { regolith: 8, rocky: 1, ice: 4, resource: 0.3, impassable: 0.3 },
    features: [
      { kind: "ice-field", count: 4, radius: [4, 9] },
    ],
    // Ice buried under the plain, mapped from orbit by SHARAD radar and
    // terraced craters: Bramson et al. (2015), GRL 42, 6566-6574. The site
    // lies inside the area they mapped. The zones show faintly through the fog.
    buriedIce: [{ count: 3, radius: [5, 9] }],
    orbitalIce: true,
    background: "assets/sites/arcadia.webp",
    backgroundTiles: { dir: "assets/sites/arcadia", width: 6800, height: 4478, tile: 1024, bleed: 2, rows: 5, cols: 7 },   // Acidalia's for now
    start: [30, 20],
    landingZone: [34, 18],
    outcrops: 3,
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
// ridge walks on in one direction instead, with a little wander unless its
// direction is fixed.
function layFeature(site, rng, kind, centre, radius, fixedDir) {
  const terrain = SITE_FEATURE_TERRAIN[kind];
  let t = tileAt(site, centre[0], centre[1]);
  if (!t) return;
  if (kind === "ridge") {
    let dir = Math.floor(rngNext(rng) * 6);
    if (fixedDir !== undefined) dir = fixedDir;
    for (let i = 0; i <= radius * 2 && t; i++) {
      t.terrain = terrain;
      if (rngNext(rng) < 0.3 && fixedDir === undefined) dir = (dir + (rngNext(rng) < 0.5 ? 5 : 1)) % 6;   // a slight bend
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
// collects each feature's { kind, centre, radius }. A mission can shape its
// home site (`shape`): `terrain` weights merged over the site's, and
// `features` laid after the site's own.
function generateSite(key, missionSeed, layers = "all", placed = null, shape = null) {
  const own = SITES[key];
  const def = shape
    ? { ...own, terrain: { ...own.terrain, ...shape.terrain }, features: [...own.features, ...(shape.features || [])] }
    : own;
  const [cols, rows] = def.size;
  const rng = createRng(siteSeed(missionSeed, key));
  const weights = Object.entries(def.terrain).filter(([, w]) => w > 0);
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
      layFeature(site, rng, f.kind, centre, radius, f.dir);
    }
  }
  if (layers === "features") return site;
  clearArea(site, def.start);
  clearArea(site, def.landingZone);
  for (const poi of def.pois || []) clearArea(site, poi.at);
  buryIce(site, def, missionSeed, placed);
  layOutcrops(site, def, missionSeed);
  return site;
}

// Outcrops (step 23): site.outcrops, 1 on a tile with exposed rock layers worth
// sampling, 2 once sampled. Laid by their own generator in clusters of 2 to 4,
// so they never change terrain or anything else the seed decides.
function layOutcrops(site, def, missionSeed) {
  const rng = createRng(siteSeed(missionSeed, `${site.id}:outcrops`));
  site.outcrops = new Array(site.tiles.length).fill(0);
  let left = def.outcrops || 0, guard = 0;
  while (left > 0 && guard++ < 1000) {
    const centre = tileAt(site, Math.floor(rngNext(rng) * site.cols), Math.floor(rngNext(rng) * site.rows));
    const size = Math.min(left, 2 + Math.floor(rngNext(rng) * 3));
    const spots = [centre, ...neighbors(site, centre)].filter((t) => t.terrain !== "impassable" && !site.outcrops[tileIndex(site, t)]);
    for (const t of spots.slice(0, size)) { site.outcrops[tileIndex(site, t)] = 1; left--; }
  }
}

// The hidden layer (step 18): site.buried, 1 where ice lies under regolith.
// Some regolith round each ice field, and much of each of the site's buried
// ice zones (site.iceZones). It has a generator of its own, so it never moves
// the terrain's draws, and like the terrain it's fixed when the mission starts.
const BURIED_NEAR_FIELD = 0.35;   // share of the regolith in the ring round an ice field
const BURIED_IN_ZONE = 0.6;       // share of the regolith in a buried ice zone
function buryIce(site, def, missionSeed, placed) {
  const rng = createRng(siteSeed(missionSeed, `${site.id}:buried`));
  site.buried = new Array(site.tiles.length).fill(0);
  site.iceZones = [];
  for (const z of def.buriedIce || []) {
    const radii = Array.isArray(z.radius) ? z.radius : [z.radius, z.radius];
    for (let k = 0; k < z.count; k++) {
      const centre = [Math.floor(rngNext(rng) * site.cols), Math.floor(rngNext(rng) * site.rows)];
      site.iceZones.push({ centre, radius: radii[0] + Math.floor(rngNext(rng) * (radii[1] - radii[0] + 1)) });
    }
  }
  const fields = (placed || []).filter((f) => f.kind === "ice-field");
  site.tiles.forEach((t, i) => {
    if (t.terrain !== "regolith") return;
    const draw = rngNext(rng);   // one draw a regolith tile, whether or not it's near anything
    const inZone = site.iceZones.some((z) => hexDistance(t, tileAt(site, z.centre[0], z.centre[1])) <= z.radius);
    const nearField = fields.some((f) => {
      const d = hexDistance(t, tileAt(site, f.centre[0], f.centre[1]));
      return d > f.radius && d <= f.radius + 3;
    });
    if ((inZone && draw < BURIED_IN_ZONE) || (nearField && draw < BURIED_NEAR_FIELD)) site.buried[i] = 1;
  });
}

// A site's daily temperature curve: its own, or a mission's home map's
// (state.climate, which the mission may override). A mission's `climate`
// also overrides its home site's, for a season other than the sites' own
// (northern spring): Long Night's is Utopia in late winter.
function climateOf(site) {
  if (!Object.hasOwn(SITES, site.id)) return state.climate;
  const own = { ...OUTSIDE_K, ...SITES[site.id].climate };
  return state.mission.climate && site === homeSite() ? { ...own, ...state.mission.climate } : own;
}

// A site's baseline radiation exposure, before flares and shielding. Thinner
// air above a site lets more through: the dose scales with Guo et al.'s
// (2017) fit of surface dose against pressure, relative to Gale Crater, where
// the 35% baseline (Curiosity's measured dose) comes from. A mission's home
// map has no pressure, and keeps the baseline.
function siteRadiation(site) {
  if (!Object.hasOwn(SITES, site.id)) return BASE_RADIATION;
  const dose = (p) => DOSE_FIT.c0 + DOSE_FIT.c1 * p;
  return BASE_RADIATION * dose(SITES[site.id].pressure_pa) / dose(GALE_PRESSURE_PA);
}
