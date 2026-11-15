// Shared test helpers.

// The home site and outpost: the only ones, until missions have more.
export function home(sim) {
  const { state } = sim;
  return { site: state.sites[0], outpost: state.outposts && state.outposts[0] };
}

// Build and finish at once, skipping the crew's construction work: for tests
// about what a working building does, not about how it gets built.
export function buildNow(sim, type, t) {
  if (!sim.build(home(sim).site, type, t)) return false;
  t.building.construct = 0;
  delete t.building.queued.construct;
  return true;
}
