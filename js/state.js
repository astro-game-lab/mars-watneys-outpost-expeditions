// Game state: one object holds everything.

let state = null;

// A fresh mission. The seed and the player's inputs fully determine what
// happens next: all randomness comes from state.rng.
function createState(mission, seed, difficulty = "normal") {
  const diff = DIFFICULTIES[difficulty];
  const start = { ...DEFAULT_START, ...mission.start };
  const resources = { ...DEFAULT_START.resources, ...(mission.start && mission.start.resources) };
  for (const k of ["water", "food", "oxygen"]) resources[k] = Math.round(resources[k] * diff.start);
  const { credits, ...stores } = resources;   // credits are global; the rest are the outpost's
  const { events, specs, climate } = missionConfig(mission);
  const rng = createRng(seed);
  // start.time is the home site's local time on its sol 1: the clock starts
  // that far into the day, less the home site's longitude.
  const homeKey = mission.sites && mission.sites[mission.sites && start.site ? mission.sites.indexOf(start.site) : 0];
  const homeOffset = homeKey ? Math.round((SITES[homeKey].lon_deg / 360) * STEPS_PER_SOL) : 0;
  const startTick = Math.round(start.time * STEPS_PER_SOL) - homeOffset;
  const startTime = startTick * SIM_STEP;
  const startSite = mission.sites && start.site ? mission.sites.indexOf(start.site) : 0;

  state = {
    mission,
    seed,
    difficulty,
    rng,
    events,                    // this mission's event settings
    specs,                     // this mission's buildings: read them through spec()
    climate,                   // the outside temperature curve
    tick: 0,                   // simulation steps since the mission started
    startTick,                 // steps from the start of Sol 1 to the mission's start
    startTime,
    time: startTime,           // game seconds since the start of Sol 1
    sol: 1,
    over: null,                // null | "win" | "lose" | "evacuated" (a sandbox's crew off Mars, step 23)
    endCause: null,            // why it ended: "objectives" | "health" | "blackout" | "deadline"
    credits,                   // funding from Earth: one purse, whichever outpost spends it
    creditsEarned: 0,
    crew: 0,                   // the count; always crewMembers.length
    crewMembers: [],           // { name, arrival, health, dose, landedAt, location }; member 0 is Watney
    arrivals: 0,               // crew landed so far, which names the next one
    nextArrivalSol: 1 + (mission.crewArrivalSols || CREW_ARRIVAL_SOLS),
    effects: [],               // active events: { kind, label, remaining, site }, site null for planet-wide
    spreading: [],             // dust storms on their way to other sites: { site, in, duration }
    nextScripted: 0,           // index into events.scripted
    // For the debrief: health lost to each cause, and when each need first ran out.
    jobSeq: 0,                 // order jobs were queued in, for who does what first
    stats: { damage: { water: 0, food: 0, oxygen: 0, radiation: 0, cold: 0, outside: 0 }, firstEmpty: {}, lost: null, left: [], delivered: 0,
      unloaded: 0, flownHome: 0, samplesSold: 0, sampleSites: [] },   // chapter 3: ships unloaded, crew sent home, samples sold and their sites
    outbox: [],                // messages for the UI: { kind: "say", text, tone } | { kind: "line", key }
    lastSaid: {},              // game time each keyed line was last queued, for its cooldown
    log: [],                   // every accepted player command, in order: see js/commands.js
    vehicles: [],              // rovers, by id = index: see js/vehicles.js
    ships: [],                 // landers, by id = index: see js/flight.js
    relayAt: null,             // the tick a relay satellite is in orbit from (step 24), or null
    checkpoints: [],           // { tick, hash } at the start, each sol and the end, for replays
    sites: mission.sites                     // the maps: see js/hexmap.js and js/sites.js
      ? [...mission.sites, ...moreSitesFor(mission, seed)].map((key, i) => {
          const features = [];   // where each feature was laid, for outposts' names and discoveries
          return { ...generateSite(key, seed, "all", features, i === startSite ? mission : null), features };
        })
      : [createSite(rng, mission.map)],
    outposts: [createOutpost(0, startSite, stores, "Home")],
  };
  const at = mission.sites ? start.at || SITES[mission.sites[startSite]].start : undefined;   // undefined: the map's centre
  placeStartingOutpost(state.sites[startSite], state.outposts[0], start.outpost, at);
  // Fog (js/fog.js): a site starts fogged, but for the home site's starting
  // area; a mission's own map, from before sites, starts fully discovered.
  // Outcrops matter only where samples can be analysed: in missions with
  // Rovers (analyseBlocker()). Elsewhere a site has none, so nothing shows
  // them, keeps buildings off them or samples them.
  if (!missionAllows(mission, "rover")) for (const site of state.sites) site.outcrops.fill(0);
  state.sites.forEach((site, i) => {
    createFog(site, Object.hasOwn(SITES, site.id) ? 0 : 1);
    if (i === startSite && Object.hasOwn(SITES, site.id)) revealStartArea(site, at, seed, { ...START_AREA, ...mission.startArea });
    site.found = [];     // what exploring has reported here (js/fog.js)
    site.visited = [];   // the points of interest a crewed rover has reached
    markStartFound(site);
  });
  // Each site with an outpost has its own event timer, and knows its next
  // event's kind (js/events.js).
  state.sites.forEach((site) => { site.nextEventIn = null; site.nextEvent = null; });
  scheduleEvent(startSite, events.first * diff.eventGap);
  addCrewMember(state.outposts[0], "Watney");
  for (let i = 1; i < start.crew; i++) addCrewMember(state.outposts[0]);
  if (mission.camp) placeCamp(mission.camp, startSite, seed);
  // Chapter 3 starts: a pad (and a ship on it), a rover beside it, crew
  // already at the dose limit.
  if (mission.startPad) {
    const pad = placeStartPad(state.outposts[0]);
    if (mission.startShip) startShip(state.outposts[0], pad, mission.startShip);
    if (mission.startRover) startRover(state.sites[startSite], pad, mission.startRover);
  }
  for (let i = 0; i < (start.retired || 0); i++) {
    const m = state.crewMembers[state.crewMembers.length - 1 - i];
    m.dose = DOSE_LIMIT;
    m.retired = true;
  }
  // The starting flows and exposure, for the HUD before the first step.
  for (const o of state.outposts) o.radiation = exposure(o, refreshFlows(o).shielding);
  state.checkpoints.push({ tick: 0, hash: stateHash() });
}

// The sites a sandbox adds to its own, chosen by the seed (`moreSites`):
// `count` of `from`, one of them always from `far`. Its own generator, so the
// choice never touches anything else the seed decides.
function moreSitesFor(mission, seed) {
  const more = mission.moreSites;
  if (!more) return [];
  const rng = createRng(siteSeed(seed, "more-sites"));
  const pick = (list) => list.splice(Math.floor(rngNext(rng) * list.length), 1)[0];
  const far = [...more.far], near = more.from.filter((k) => !mission.sites.includes(k) && !more.far.includes(k));
  const chosen = [pick(far)];
  const count = more.count[0] + Math.floor(rngNext(rng) * (more.count[1] - more.count[0] + 1));
  while (chosen.length < count && near.length) chosen.push(pick(near));
  return chosen;
}

// A second outpost a mission starts with (`camp`): its buildings round a
// tile on the home site, its own stores and crew, and its own starting area
// revealed. The ground between the two stays fogged.
function placeCamp(camp, homeIndex, seed) {
  // At another of the mission's sites, if it says which (step 25).
  const siteIndex = camp.site ? state.mission.sites.indexOf(camp.site) : homeIndex;
  const site = state.sites[siteIndex];
  const outpost = createOutpost(state.outposts.length, siteIndex,
    { water: 0, food: 0, oxygen: 0, power: 0, materials: 0, ...camp.resources }, camp.name);
  state.outposts.push(outpost);
  const at = camp.at || (Object.hasOwn(SITES, site.id) ? SITES[site.id].start : undefined);   // another site's own start, by default
  placeStartingOutpost(site, outpost, camp.outpost, at);
  revealStartArea(site, at, seed, { ...START_AREA, ...camp.startArea });
  for (let i = 0; i < (camp.crew || 0); i++) addCrewMember(outpost);
  if (siteIndex !== homeIndex && site.nextEventIn === null) scheduleEvent(siteIndex, state.events.first * difficulty().eventGap);
  if (camp.pad) placeStartPad(outpost);
}

// A Control Center and a Landing Pad on an outpost's edge (step 25): the
// first free tile beside the outpost, nearest its first building, with a
// free tile beside it that touches nothing else for the pad. Both are
// cleared to regolith. Returns the pad's tile.
function placeStartPad(outpost) {
  const site = siteOf(outpost), centre = buildings(outpost)[0];
  const free = (t) => t && !t.building && t.terrain !== "impassable" && isDiscovered(site, t);
  const candidates = site.tiles.filter((t) => free(t) && neighbors(site, t).some((n) => n.building && outpostOf(site, n) === outpost))
    .sort((a, b) => hexDistance(a, centre) - hexDistance(b, centre) || tileIndex(site, a) - tileIndex(site, b));
  for (const c of candidates) {
    const p = neighbors(site, c).find((n) => free(n) && neighbors(site, n).every((m) => m === c || !m.building));
    if (!p) continue;
    for (const [t, type] of [[c, "control"], [p, "pad"]]) {
      t.terrain = "regolith";
      t.building = makeBuilding(type);
      addOutpostTile(outpost, tileIndex(site, t));
    }
    return p;
  }
  throw new Error(`No room for a starting pad at ${outpost.name}`);
}

// What a mission sets and nothing changes during play: its event settings,
// its buildings (the defaults with its overrides merged in), and its climate.
// A save doesn't store these; restore() rebuilds them from the mission.
function missionConfig(mission) {
  const events = mission.events === null
    ? { ...EVENT_DEFAULTS, weights: {}, scripted: [] }
    : {
        ...EVENT_DEFAULTS, ...mission.events,
        durations: { ...EVENT_DEFAULTS.durations, ...(mission.events && mission.events.durations) },
      };
  const specs = Object.fromEntries(BUILD_ORDER.map((k) => [k, { ...BUILDINGS[k], ...(mission.overrides && mission.overrides[k]) }]));
  const climate = { ...OUTSIDE_K, ...mission.climate };
  return { events, specs, climate };
}

// The one site of a mission without `sites`: its handmade map, or one drawn
// from the mission's own generator, COLS × ROWS.
function createSite(rng, map) {
  const tiles = createTiles(rng, map, COLS, ROWS);
  return { id: "home", cols: COLS, rows: ROWS, tiles, features: [], buried: new Array(tiles.length).fill(0), iceZones: [], outcrops: new Array(tiles.length).fill(0) };
}

// An outpost: a connected group of buildings on one site, with its own stores
// and flows. `tiles` lists its buildings' tile indices, sorted, so every loop
// over its buildings runs in tile order, as a scan of the site would.
function createOutpost(id, site, resources, name = `Outpost ${id + 1}`) {
  return {
    id,
    name,                      // the player can rename it
    site,                      // index into state.sites
    mergedInto: null,          // the outpost it became part of: see mergeOutposts()
    baseCapacity: POWER_CAPACITY,   // its built-in battery: merged outposts' add up
    tiles: [],                 // its buildings' tile indices, kept sorted
    resources: { ...Object.fromEntries(RESOURCES.filter((r) => r.key !== "credits").map((r) => [r.key, 0])), ...resources },   // its stores; credits are global (state.credits)
    rates: {},                 // net rate of each resource, per second
    crewCapacity: 0,           // beds in its working Habitats
    powerCapacity: POWER_CAPACITY,
    tankCapacity: { methane: 0, lox: 0 },   // what its Propellant Tanks hold (step 21)
    kits: {},                  // building type → kits from Earth waiting to be built (step 23)
    samples: {},               // site index → samples kept here (step 23)
    sampling: null,            // null, or { tile, work, total }: crew sampling an outcrop beside it
    delivered: {},             // resource → what robotic rovers have delivered here and is still counted (moveCargo())
    efficiency: 1,             // power-limited operating fraction
    waterFactor: 1,            // water-limited operating fraction
    supply: null,              // shortage shares and demand by priority tier, for the HUD
    jobsWaiting: 0,            // jobs with nobody free to do them
    radiation: BASE_RADIATION, // exposure there, % (js/simulation.js)
  };
}

// The outpost supply drops, crew landings and the mission's stores are about.
// There's one outpost for now; later steps decide per location.
function homeOutpost() {
  return state.outposts[0];
}

const siteOf = (outpost) => state.sites[outpost.site];
const outpostById = (id) => state.outposts.find((o) => o.id === id);

// The outposts still standing on their own: a merged outpost is kept, so
// indices stay stable for saves, logs and replays, but never acts again.
const liveOutposts = () => state.outposts.filter((o) => o.mergedInto === null);

// The outpost a building's tile belongs to, or null.
function outpostOf(site, t) {
  const s = state.sites.indexOf(site), i = tileIndex(site, t);
  return state.outposts.find((o) => o.site === s && o.tiles.includes(i)) || null;
}

// The outposts a building on an empty tile would touch, lowest index first.
// A Rover under construction doesn't count: it drives off when it's done.
function outpostsNear(site, t) {
  const near = [];
  for (const n of neighbors(site, t)) {
    const o = n.building && !BUILDINGS[n.building.type].vehicle && outpostOf(site, n);
    if (o && !near.includes(o)) near.push(o);
  }
  return near.sort((a, b) => a.id - b.id);
}

// The outpost a building on an empty tile would join: the lowest-indexed it touches.
function outpostNear(site, t) {
  return outpostsNear(site, t)[0] || null;
}

// ---------- Founding, merging, naming (D11) ----------

// Names for an outpost by the feature nearest its first building.
const FEATURE_NAMES = { "ice-field": "Ice Field", boulders: "Boulder Field", deposit: "Mineral Deposit", ridge: "Ridge" };

// A new outpost's name: after a feature within a few tiles of its first
// building, or else numbered. Never one that's taken.
function outpostName(site, t, id) {
  let best = null;
  for (const f of site.features || []) {
    const c = tileAt(site, f.centre[0], f.centre[1]);
    if (!c || !Object.hasOwn(FEATURE_NAMES, f.kind)) continue;
    const d = hexDistance(c, t);
    if (d <= f.radius + 4 && (!best || d < best.d)) best = { d, f };
  }
  const taken = (n) => state.outposts.some((o) => o.name === n);
  if (best) {
    const base = `${FEATURE_NAMES[best.f.kind]} Outpost`;
    for (let k = 1; ; k++) if (!taken(k === 1 ? base : `${base} ${k}`)) return k === 1 ? base : `${base} ${k}`;
  }
  for (let k = id + 1; ; k++) if (!taken(`Outpost ${k}`)) return `Outpost ${k}`;
}

// Found an outpost with its first building on tile t, paid for from the
// founding rover's cargo (credits come from Earth, as ever). It starts with
// empty stores and its own built-in battery.
function foundOutpost(site, t, type, hold) {
  const cost = BUILDINGS[type].cost;
  for (const [k, v] of Object.entries(cost)) {
    if (k === "credits") state.credits = Math.max(0, state.credits - v);
    else hold.cargo[k] = Math.max(0, (hold.cargo[k] || 0) - v);
  }
  const s = state.sites.indexOf(site), id = state.outposts.length;
  const outpost = createOutpost(id, s, { water: 0, food: 0, oxygen: 0, power: 0, materials: 0 }, outpostName(site, t, id));
  state.outposts.push(outpost);
  if (site.nextEventIn === null) scheduleEvent(s, state.events.first * difficulty().eventGap);   // a new site's first outpost
  emit(`${outpost.name} is founded: a new outpost, with its own stores. They're empty, so unload what it needs from the ${holdName(hold)}.`, "good",
    { site: s, tile: tileIndex(site, t) });
  return outpost;
}

// One outpost absorbs another that a new building has joined it to: stores,
// built-in batteries, buildings and crew all move over. The absorbed one is
// kept, marked, and never acts again.
function mergeOutposts(target, other) {
  for (const [k, v] of Object.entries(other.resources)) target.resources[k] = (target.resources[k] || 0) + v;
  for (const k of Object.keys(other.resources)) other.resources[k] = 0;
  for (const i of other.tiles) addOutpostTile(target, i);
  other.tiles = [];
  target.baseCapacity += other.baseCapacity;
  for (const [k, n] of Object.entries(other.kits || {})) target.kits[k] = (target.kits[k] || 0) + n;
  other.kits = {};
  for (const [k, n] of Object.entries(other.delivered || {})) target.delivered[k] = (target.delivered[k] || 0) + n;
  other.delivered = {};
  moveAllSamples(other, target);
  if (other.sampling && !target.sampling) target.sampling = other.sampling;   // its crew carry on at the outcrop
  other.sampling = null;
  for (const m of state.crewMembers) if (m.location.kind === "outpost" && m.location.outpost === other.id) m.location.outpost = target.id;
  other.mergedInto = target.id;
  other.rates = {};
  other.jobsWaiting = 0;
  emit(`${other.name} and ${target.name} are now one outpost: ${target.name}. Their stores are shared now.`, "good");
}

function renameBlocker(outpost, name) {
  if (!outpost || outpost.mergedInto !== null) return "No such outpost";
  if (typeof name !== "string" || !name.trim()) return "A name needs at least one letter";
  if (name.trim().length > 24) return "Keep it to 24 characters";
  // The UI writes names into its HTML, and a replay file's renames come from
  // anyone: no markup characters, so a name can never become a tag.
  if (/[<>&"]/.test(name)) return "No < > & or \" in a name";
  if (liveOutposts().some((o) => o !== outpost && o.name === name.trim())) return "Another outpost has that name";   // a merged one's name is free
  return null;
}

function renameOutpost(outpost, name) {
  if (renameBlocker(outpost, name)) return false;
  outpost.name = name.trim();
  return true;
}

// Keep an outpost's tile list in step with its buildings, sorted by index.
function addOutpostTile(outpost, index) {
  let i = outpost.tiles.length;
  while (i > 0 && outpost.tiles[i - 1] > index) i--;
  outpost.tiles.splice(i, 0, index);
}
function removeOutpostTile(outpost, index) {
  outpost.tiles.splice(outpost.tiles.indexOf(index), 1);
}

// Stores. Credits are global; everything else belongs to the outpost.
function stock(outpost, k) {
  return k === "credits" ? state.credits : outpost.resources[k];
}
function setStock(outpost, k, v) {
  if (k === "credits") state.credits = v;
  else outpost.resources[k] = v;
}
// Spend from the outpost's own stores first, then from the rovers docked at
// it (js/vehicles.js): their cargo counts as the outpost's.
function spend(outpost, cost) {
  for (const [k, v] of Object.entries(cost)) {
    const own = Math.min(stock(outpost, k), v);
    setStock(outpost, k, Math.max(0, stock(outpost, k) - v));
    if (v > own) drawFromHolds(outpost, k, v - own);
  }
}
function addStock(outpost, k, v) {
  setStock(outpost, k, stock(outpost, k) + v);
}

// ---------- Crew ----------
// The crew is a list of members; state.crew is its length, kept in step here.
// Each member has a location: { kind: "outpost", outpost: id } for now, with
// vehicles, ships and off-Mars to come. They live, work, eat and sleep there.
function addCrewMember(outpost, name) {
  const member = {
    name: name || CREW_NAMES[(state.arrivals - 1) % CREW_NAMES.length],
    arrival: state.arrivals,
    health: 100,
    dose: 0,
    landedAt: state.time,
    location: { kind: "outpost", outpost: outpost.id },
  };
  state.arrivals++;
  state.crewMembers.push(member);
  state.crew = state.crewMembers.length;
  return member;
}

// The crew at an outpost, in roster order.
function crewAt(outpost) {
  return state.crewMembers.filter((m) => m.location.kind === "outpost" && m.location.outpost === outpost.id);
}

function removeCrewMember(member) {
  state.crewMembers = state.crewMembers.filter((m) => m !== member);
  state.crew = state.crewMembers.length;
}

// A member's maximum health, which falls as their dose builds up.
function maxHealth(member) {
  return 100 - (100 - MIN_MAX_HEALTH) * Math.min(1, member.dose / DOSE_LIMIT);
}

function lowestHealth() {
  return Math.min(...state.crewMembers.map((m) => m.health));
}

// ---------- Messages ----------
// The simulation never calls the UI. It queues messages here, and the UI
// drains the queue once per frame (drainOutbox() in js/ui.js).
// `where` ({ site, tile }, indices) says where it happened, so the UI can
// name the place and pan there.
function emit(text, tone = "", where = null) {
  state.outbox.push(where ? { kind: "say", text, tone, where } : { kind: "say", text, tone });
}

// A keyed line from WATNEY_LINES, queued at most once per cooldown (game seconds).
// `where`, as for emit(), names the place it's about.
function emitLine(key, cooldown = 45, where = null) {
  const last = state.lastSaid[key];
  if (last !== undefined && state.time - last < cooldown - TIME_EPS) return;
  state.lastSaid[key] = state.time;
  state.outbox.push(where ? { kind: "line", key, where } : { kind: "line", key });
}

// A building type as this mission defines it (BUILDINGS plus its overrides).
function spec(type) {
  return state.specs[type];
}

function difficulty() {
  return DIFFICULTIES[state.difficulty];
}

// A mission's buildings: the ones it lists, or every one. A Rover comes only
// with a mission that lists it or sets `rovers` (chapter 1 has none), and the
// Control Center and Landing Pad only with one that sets `pads`.
function buildingUnlocked(type) {
  return missionAllows(state.mission, type);
}

// The same rule for any mission, playing or not (the mission screen's list).
function missionAllows(mission, type) {
  if (mission.buildings) return mission.buildings.includes(type);
  if (BUILDINGS[type].vehicle) return mission.rovers === true;
  if (BUILDINGS[type].flight) return mission.pads === true;
  return true;
}

function makeBuilding(type) {
  const b = {
    type, disabled: 0, reinforced: false, priority: BUILDINGS[type].priority || null,
    construct: 0, reinforcing: 0,   // remaining work per job (JOB_FIELD)
    queued: {}, jobTotal: {},       // when each job was queued, and its total work, for progress
  };
  if (BUILDINGS[type].solar) Object.assign(b, { dust: 0, cleaning: 0 });
  if (BUILDINGS[type].heat) b.tempK = SETPOINT_K;
  if (type === "greenhouse") b.crop = 1;
  return b;
}

// ---------- Jobs ----------
// A job is remaining work in one of a building's JOB_FIELD fields. Crew pick
// jobs up in updateWork() (js/simulation.js).
function startJob(t, kind, work) {
  t.building[JOB_FIELD[kind]] = work;
  t.building.queued[kind] = state.jobSeq++;
  t.building.jobTotal[kind] = work;
}

// More work on a job already queued, such as a second micrometeorite hit.
function addWork(t, kind, work) {
  t.building[JOB_FIELD[kind]] += work;
  t.building.jobTotal[kind] = (t.building.jobTotal[kind] || 0) + work;
}

// How much of a job is done, from 0 to 1.
function jobProgress(b, kind) {
  const left = b[JOB_FIELD[kind]], total = b.jobTotal[kind] || left;
  return total > 0 ? 1 - left / total : 1;
}

// Not working: damaged or still being built. Switched off is separate.
function offline(b) {
  return b.disabled > 0 || b.construct > 0;
}

// Reason a Solar Array can't be cleaned, or null if it can.
function cleanBlocker(site, t) {
  if (!t || !t.building) return "No building";
  if (!BUILDINGS[t.building.type].solar) return "Only Solar Arrays collect dust";
  if (t.building.construct > 0) return "Still under construction";
  if (t.building.cleaning > 0) return "Already queued for cleaning";
  if (t.building.dust < 0.01) return "Nothing to clean";
  return null;
}

// Queue a cleaning job. The array goes offline while someone works on it,
// and its dust is gone when they finish.
function clean(site, t) {
  if (cleanBlocker(site, t)) return false;
  startJob(t, "clean", CLEAN_SECONDS);
  return true;
}

// Reason a building can't be given a shortage priority, or null if it can.
function priorityBlocker(site, t, priority) {
  if (!t || !t.building) return "No building";
  if (state.mission.priorities === false) return "Shortage priorities aren't available in this mission";
  if (!Object.hasOwn(PRIORITIES, priority)) return "Unknown priority";   // not toString or the like
  const b = BUILDINGS[t.building.type];
  if (!b.priority) return "Draws no power or water, so it has no priority";
  if (priority === "off" && b.alwaysOn) return `The ${b.name} is life support and can't be switched off`;
  if (priority === "off") return controlNeededBlocker(site, t);
  return null;
}

function setPriority(site, t, priority) {
  if (priorityBlocker(site, t, priority)) return false;
  t.building.priority = priority;
  return true;
}

// Whether the stores hold a cost. Stocks are sums of many small steps, so one
// that should exactly meet a cost can fall short by a rounding error: allow
// for that. Spending clamps at zero, so the sliver never shows.
const AFFORD_TOLERANCE = 1e-9;
function canAffordCost(outpost, cost) {
  return Object.entries(cost).every(([k, v]) => sharedStock(outpost, k) >= v * (1 - AFFORD_TOLERANCE));
}

// Reason a building can't be reinforced, or null if it can.
function reinforceBlocker(site, t) {
  if (!t || !t.building) return "No building";
  if (t.building.reinforced) return "Already reinforced";
  if (t.building.reinforcing > 0) return "Already being reinforced";
  if (BUILDINGS[t.building.type].pad) return "A pad has nothing inside to shield";
  if (t.building.construct > 0) return "Still under construction";
  if (!canAffordCost(outpostOf(site, t), REINFORCE.cost)) return "Not enough materials";
  return null;
}

function reinforce(site, t) {
  if (reinforceBlocker(site, t)) return false;
  spend(outpostOf(site, t), REINFORCE.cost);
  startJob(t, "reinforce", REINFORCE.work);   // takes effect when the job is done
  return true;
}

// The starting buildings on the centre tile and its neighbours, cleared to
// regolith. The centre gets the first type, so a Lab placed later touches it.
function placeStartingOutpost(site, outpost, types, at = [Math.floor(site.cols / 2) - 1, Math.floor(site.rows / 2)]) {
  const center = tileAt(site, at[0], at[1]);
  // The centre and its ring of six, then, for a longer list, the next ring
  // out, in tile order: every building listed is placed, none dropped.
  const ring1 = neighbors(site, center);
  const ring2 = types.length > 7
    ? site.tiles.filter((t) => hexDistance(t, center) === 2).sort((a, b) => tileIndex(site, a) - tileIndex(site, b)) : [];
  const cluster = [center, ...ring1, ...ring2].slice(0, types.length);
  if (cluster.length < types.length) throw new Error(`No room for ${types.length} starting buildings`);
  cluster.forEach((t, i) => {
    t.terrain = "regolith";
    t.building = makeBuilding(types[i]);
    addOutpostTile(outpost, tileIndex(site, t));
  });
}

function canAfford(outpost, type) {
  return canAffordCost(outpost, BUILDINGS[type].cost);
}

function touchesHabitat(site, t) {
  return neighbors(site, t).some((n) => n.building && n.building.type === "habitat");
}

// The plume rule: only Landing Pads and Control Centers may stand next to a
// pad. A pad goes beside a Control Center or another pad and nothing else, so
// pads chain into fields round a Control Center and never found an outpost;
// nothing else goes beside a pad. Rovers aren't buildings: they may park there.
function padNeighbourBlocker(site, type, t) {
  if (!t) return null;
  const near = neighbors(site, t).filter((n) => n.building).map((n) => BUILDINGS[n.building.type]);
  if (BUILDINGS[type].pad) {
    const other = near.find((b) => !b.pad && b.key !== "control");
    if (other) return `Rocket plumes would sandblast the ${other.name}: only pads and Control Centers can stand next to a Landing Pad`;
    if (!near.length) return "A Landing Pad goes next to a Control Center or another pad";
    return null;
  }
  if (type !== "control" && near.some((b) => b.pad)) return "Too close to the Landing Pad: rocket plumes would sandblast it";
  return null;
}

// A pad needs flat ground: regolith or a resource deposit. Boulders are a
// landing hazard, and a plume would blast the cover off ground ice.
function padGroundBlocker(type, t) {
  if (!t || !BUILDINGS[type].pad) return null;
  if (t.terrain === "rocky") return "Too rocky for a pad: it needs flat, level ground";
  if (t.terrain === "ice") return "Not on ice: the rocket plume would blast the ground ice bare";
  return null;
}

// Reason a building can't be placed on a tile, or null if it can.
function buildBlocker(site, type, t) {
  if (!Object.hasOwn(BUILDINGS, type)) return "Unknown building";   // a replay's commands are outside data
  if (!buildingUnlocked(type)) return "Not available in this mission";
  if (t && !isDiscovered(site, t)) return buildingUnlocked("rover") ? "Unexplored ground. Send a crewed rover to explore it." : "Unexplored ground: nobody has been out there yet.";
  if (t && vehicleOn(site, t)) return "A rover is parked there";
  if (t && t.building) return "Something's already built there";
  if (t && t.terrain === "impassable") return "Impassable terrain — nothing can be built here";
  const ship = t ? shipOn(site, t) : null;
  if (ship && !(ship.pioneer && BUILDINGS[type].pad)) return ship.pioneer ? "The ship is standing there: only its Landing Pad goes under it" : "A ship is standing there";
  if (t && type !== "control" && !BUILDINGS[type].pad && neighbors(site, t).some((n) => { const s2 = shipOn(site, n); return s2 && s2.pioneer && !n.building; })) {
    return "Keep clear of the ship: only a Control Center goes beside it, and its Landing Pad under it";
  }
  if (!canPlaceOn(site, t)) return buildingUnlocked("rover") ? "Must be next to an outpost, or next to a crewed rover" : "Must be next to an outpost";
  if (BUILDINGS[type].needsHabitat && !touchesHabitat(site, t)) return "Must touch a Habitat";
  // An outcrop is rock worth sampling: nothing but a Mine goes over it until it's sampled.
  if (t && site.outcrops && site.outcrops[tileIndex(site, t)] === 1 && type !== "mine") return "An outcrop: sample it before building over it, or put a Mine there";
  const ground = padGroundBlocker(type, t);
  if (ground) return ground;
  const plume = padNeighbourBlocker(site, type, t);
  if (plume) return plume;
  const joins = outpostNear(site, t);
  if (joins) return (joins.kits[type] || 0) > 0 || canAfford(joins, type) ? null : "Not enough resources";
  // A new outpost, founded beside a crewed rover or a pioneer ship: paid from its cargo.
  if (BUILDINGS[type].vehicle) return "A Rover has to be built at an outpost";
  const hold = foundingHold(site, t), cost = BUILDINGS[type].cost;
  if ((cost.credits || 0) > state.credits * (1 + AFFORD_TOLERANCE)) return "Not enough credits";
  const short = Object.entries(cost).filter(([k, v]) => k !== "credits" && (hold.cargo[k] || 0) < v * (1 - AFFORD_TOLERANCE));
  if (short.length) return `A new outpost is built from the ${holdName(hold)}'s cargo: it needs ${short.map(([k, v]) => `${v} ${k}`).join(" and ")} aboard`;
  return null;
}

function build(site, type, t) {
  if (buildBlocker(site, type, t)) return false;
  const near = outpostsNear(site, t);
  let outpost = near[0];
  const founder = outpost ? null : foundingHold(site, t);
  const kit = !!outpost && (outpost.kits[type] || 0) > 0;
  if (kit) outpost.kits[type]--;   // a kit from Earth instead of the cost
  else if (outpost) spend(outpost, BUILDINGS[type].cost);
  else outpost = foundOutpost(site, t, type, founder);
  t.building = makeBuilding(type);
  if (kit) t.building.kit = true;   // cancelled, it gives the kit back, not a cost it never paid
  addOutpostTile(outpost, tileIndex(site, t));
  for (const other of near.slice(1)) mergeOutposts(outpost, other);   // it joins them into one
  startJob(t, "construct", BUILDINGS[type].work);   // a construction site until the crew finish it
  stepOutToBuild(site, t, outpost, founder);
  return true;
}

// Nobody at the outpost to do the work, but crew in a rover or ship beside it
// (the one that founded it, or one docked there): the first of them steps out
// to build it, and stays, living off the outpost and the holds docked at it.
function stepOutToBuild(site, t, outpost, founder) {
  // Retired crew do no work, so they neither count as someone there to build
  // nor step out to do it.
  const works = (m) => !m.retired;
  if (crewAt(outpost).some(works)) return;
  const h = founder || holdsAt(outpost).find((x) => crewAboard(x).some(works));
  if (!h) return;
  const m = crewAboard(h).find(works);
  if (!m) return;
  m.location = { kind: "outpost", outpost: outpost.id };
  emit(`${m.name} stepped out of the ${holdName(h)} to build the ${BUILDINGS[t.building.type].name}.`, "", { site: state.sites.indexOf(site), tile: tileIndex(site, t) });
}

// Reason a construction site can't be cancelled, or null if it can.
function cancelBlocker(site, t) {
  if (!t || !t.building || !(t.building.construct > 0)) return "Not under construction";
  if (!canDemolish(site, t)) return disconnectReason(site, t);
  return null;
}

// Why a building can't go without splitting its outpost: the last one can
// never go, since an outpost is its buildings.
function disconnectReason(site, t) {
  if (!t || !t.building) return "Nothing here to remove";
  return buildings(outpostOf(site, t)).length === 1 ? "It's the outpost's last building" : "Would disconnect the outpost";
}

// Cancel construction: the site goes, and the cost comes back in full.
function cancel(site, t) {
  if (cancelBlocker(site, t)) return false;
  const outpost = outpostOf(site, t);
  if (t.building.kit) outpost.kits[t.building.type] = (outpost.kits[t.building.type] || 0) + 1;
  else for (const [k, v] of Object.entries(BUILDINGS[t.building.type].cost)) addStock(outpost, k, v);
  removeOutpostTile(outpost, tileIndex(site, t));
  t.building = null;
  return true;
}

// Reason a building can't be demolished, or null if it can.
function demolishBlocker(site, t) {
  if (t && t.building && t.building.construct > 0) return "Still under construction: cancel it for a full refund";
  if (!canDemolish(site, t)) return disconnectReason(site, t);
  const ship = padShipBlocker(site, t) || controlNeededBlocker(site, t);
  if (ship) return ship;
  const b = BUILDINGS[t.building.type];
  const outpost = outpostOf(site, t);
  if (b.crew && totalBeds(outpost) - b.crew < crewAt(outpost).length) return "The crew needs these beds";
  return null;
}

// Beds in every finished Habitat. A damaged one still has its beds: they're
// back once it's repaired, so it can't be demolished out from under the crew.
function totalBeds(outpost) {
  return buildings(outpost).filter((t) => !(t.building.construct > 0))
    .reduce((n, t) => n + (BUILDINGS[t.building.type].crew || 0), 0);
}

function demolish(site, t) {
  if (demolishBlocker(site, t)) return false;
  const cost = { ...BUILDINGS[t.building.type].cost };
  // Regolith paid for counts, whether it's piled on yet or still being piled.
  if (t.building.reinforced || t.building.reinforcing > 0) cost.materials = (cost.materials || 0) + REINFORCE.cost.materials;
  const outpost = outpostOf(site, t);
  for (const [k, v] of Object.entries(cost)) addStock(outpost, k, Math.floor(v / 2));
  removeOutpostTile(outpost, tileIndex(site, t));
  t.building = null;
  return true;
}

// An outpost's buildings' tiles, in tile order.
function buildings(outpost) {
  const { tiles } = siteOf(outpost);
  return outpost.tiles.map((i) => tiles[i]);
}
