// Plausible random commands, as a careless or curious player might issue them:
// shared by tests/fuzz.test.mjs (in Node) and tests/browser/run.mjs (in the
// page). `sim` is anything that reads the game's globals: loadSim()'s proxy in
// Node, or a proxy over the page's in a browser.

// A small generator of its own (LCG), so random play never touches the game's.
export function generator(seed) {
  let r = seed >>> 0 || 1;
  const next = () => { r = (Math.imul(r, 1103515245) + 12345) >>> 0; return r / 4294967296; };
  return { next, pick: (a) => a[Math.floor(next() * a.length)] };
}

// Tiles worth trying: around every outpost's buildings and every rover, and a
// few anywhere. [site index, tile index] pairs.
export function candidateTiles(sim, g) {
  const { state } = sim;
  const out = [];
  state.sites.forEach((site, si) => {
    const near = (i) => { out.push([si, i]); for (const n of sim.neighbors(site, site.tiles[i])) out.push([si, n.row * site.cols + n.col]); };
    for (const o of sim.liveOutposts()) if (o.site === si) o.tiles.forEach(near);
    for (const v of state.vehicles) if (v.site === si && v.tile !== null) near(v.tile);
    for (let k = 0; k < 3; k++) out.push([si, Math.floor(g.next() * site.tiles.length)]);
  });
  return out;
}

const RESOURCES = ["water", "food", "oxygen", "materials", "methane", "lox", "samples", "power", "bogus"];
const ORDERS = [{ crate: 1 }, { crew: 1 }, { food: 2, water: 1 }, { rover: 1 }, { nuclear: 1 }, { relay: 1 }, { oxygen: -1 }, {}, { bogus: 1 }];

// One command of a random kind, with random (sometimes nonsense) arguments.
export function randomCommand(sim, g, tiles) {
  const { state } = sim;
  const kind = g.pick(Object.keys(sim.COMMANDS));
  const [site, tile] = g.pick(tiles);
  const c = {
    kind, site, tile,
    vehicle: Math.floor(g.next() * (state.vehicles.length + 1)),
    ship: Math.floor(g.next() * (state.ships.length + 1)),
    member: Math.floor(g.next() * (state.crewMembers.length + 2)),
  };
  if (kind === "build") c.type = g.pick(Object.keys(sim.BUILDINGS));
  if (kind === "priority" || kind === "vehicle-priority") c.to = g.pick(["critical", "normal", "low", "off", "nonsense"]);
  if (kind === "transfer") c.to = Math.floor(g.next() * (state.vehicles.length + 1));
  if (["load", "unload", "ship-load", "ship-unload"].includes(kind)) {
    c.resource = g.pick(RESOURCES);
    c.amount = g.pick([1, 50, 50, 50, 500, 100000, 0, -50, 0.5]);
  }
  if (kind === "rename") { c.outpost = Math.floor(g.next() * state.outposts.length); c.name = g.pick(["X", "", "  ", "A name far too long for any outpost", "<b>hi</b>", "Camp"]); }
  if (kind === "analyse" || kind === "fuel") c.on = g.next() < 0.6;
  if (kind === "output") c.to = g.pick(["air", "lox", "nope"]);
  if (kind === "order") c.items = g.pick(ORDERS);
  if (kind === "fly") c.to = g.next() < 0.3 ? "orbit" : Math.floor(g.next() * state.sites.length);
  return c;
}

// Play `steps` steps, trying `tries` random commands before each. Returns the
// first problem (a throw, or a rule refusing what its blocker allowed), or null.
export function randomPlay(sim, seed, steps, tries = 8, eachStep) {
  const g = generator(seed);
  for (let n = 0; n < steps && !sim.state.over; n++) {
    const tiles = candidateTiles(sim, g);
    for (let k = 0; k < tries; k++) {
      const c = randomCommand(sim, g, tiles);
      let refused;
      try { refused = sim.act(c); } catch (e) { return `tick ${sim.state.tick}: act(${JSON.stringify(c)}) threw: ${e.stack}`; }
      if (refused === "Refused") return `tick ${sim.state.tick}: ${JSON.stringify(c)} passed its blocker, then its rule refused it`;
      if (refused !== null && typeof refused !== "string") return `tick ${sim.state.tick}: act() returned ${refused}`;
    }
    try { sim.updateGame(); } catch (e) { return `tick ${sim.state.tick}: updateGame() threw: ${e.stack}`; }
    sim.state.outbox.length = 0;
    const problem = eachStep && eachStep(n);
    if (problem) return problem;
  }
  return null;
}
