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
