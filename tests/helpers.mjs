// Shared test helpers.

// The home site and outpost: the only ones, until missions have more.
export function home(sim) {
  const { state } = sim;
  return { site: state.sites[0], outpost: state.outposts[0] };
}

// Every store the home outpost can spend from, as a plain object: its own
// resources, and the global credits.
export function stores(sim) {
  return { ...home(sim).outpost.resources, credits: sim.state.credits };
}

// Build and finish at once, skipping the crew's construction work: for tests
// about what a working building does, not about how it gets built.
export function buildNow(sim, type, t) {
  if (!sim.build(home(sim).site, type, t)) return false;
  t.building.construct = 0;
  delete t.building.queued.construct;
  return true;
}

// A second outpost, built by hand, on the home site or on `siteIndex`:
// `cells` are [col, row, type] for finished buildings, cleared to regolith,
// and `resources` its stores (anything left out starts at zero). Nothing in
// the game founds an outpost yet, so tests about several outposts make their own.
export function addOutpost(sim, cells, resources = {}, siteIndex = sim.state.outposts[0].site) {
  const { state } = sim;
  const site = state.sites[siteIndex];
  const stores = { water: 0, food: 0, oxygen: 0, power: 0, materials: 0, ...resources };
  const outpost = sim.createOutpost(state.outposts.length, siteIndex, stores);
  state.outposts.push(outpost);
  for (const [col, row, type] of cells) {
    const t = sim.tileAt(site, col, row);
    t.terrain = "regolith";
    t.building = sim.makeBuilding(type);
    sim.addOutpostTile(outpost, sim.tileIndex(site, t));
  }
  return outpost;
}

// Move a crew member to an outpost. Nothing in the game moves crew yet.
export function moveTo(member, outpost) {
  member.location.outpost = outpost.id;
}

// Set the clock so it's this time of day at home (0..1 of a sol), on Sol 1:
// a mission on a site keeps local time, ahead of the clock by its longitude.
export function setLocalTime(sim, fraction) {
  sim.state.time = (Math.round(fraction * sim.STEPS_PER_SOL) - sim.siteOffsetSteps(sim.homeSite())) * sim.SIM_STEP;
}

// The Outpost at Acidalia with rovers allowed, no events, plenty in the
// stores, at midday, its starting area cleared to regolith (every tile, with
// `open`, fogged or not). For tests about rovers.
export function roverWorld(loadSim, { open = false, mission = {} } = {}) {
  const sim = loadSim();
  sim.createState({ ...sim.missionById("the-outpost"), events: null, rovers: true, ...mission }, 1, "normal");
  const { site, outpost } = home(sim);
  for (const t of site.tiles) if ((open || sim.isDiscovered(site, t)) && !t.building) t.terrain = "regolith";
  for (const k of ["materials", "water", "food", "oxygen"]) outpost.resources[k] = 1e4;
  sim.state.credits = 1e4;
  setLocalTime(sim, 0.5);
  sim.refreshFlows(outpost);
  return sim;
}

// A finished Rover at the edge of the outpost, skipping construction.
// A finished Rover at home. Robotic by default (the upgrade bought), so tests
// can drive it with nobody aboard; `{ robotic: false }` for a crew-operated one.
export function addRover(sim, { robotic = true } = {}) {
  const { site } = home(sim);
  const t = site.tiles.find((x) => !sim.buildBlocker(site, "rover", x));
  if (!sim.build(site, "rover", t)) throw new Error("no room for a Rover");
  const v = sim.spawnVehicle(site, t);
  v.autonomous = robotic;
  return v;
}

const freeTile = (sim, site, t) => t && !t.building && !sim.vehicleOn(site, t) && t.terrain !== "impassable";

// The Outpost with pads allowed and plenty in the stores, and a Control
// Center built and finished on the outpost's edge, with a free tile beside it
// that touches no other building: where the first pad goes.
export function padWorld(loadSim) {
  const sim = roverWorld(loadSim, { open: true, mission: { pads: true } });
  const { site, outpost } = home(sim);
  for (const c of site.tiles) {
    if (!freeTile(sim, site, c) || sim.buildBlocker(site, "control", c)) continue;
    const p = sim.neighbors(site, c).find((n) => freeTile(sim, site, n) &&
      sim.neighbors(site, n).every((m) => m === c || !m.building));
    if (!p) continue;
    if (!sim.build(site, "control", c)) throw new Error("couldn't build a Control Center");
    c.building.construct = 0;
    delete c.building.queued.construct;
    sim.refreshFlows(outpost);
    return { sim, site, outpost, control: c, spot: p };
  }
  throw new Error("no room for a Control Center");
}

export const finish = (t) => { t.building.construct = 0; delete t.building.queued.construct; };
