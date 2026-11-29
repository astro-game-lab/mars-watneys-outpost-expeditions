// Vehicles: rovers (plan.md § Rovers). A Rover is built like any building;
// when its construction is finished it leaves the outpost's buildings and
// becomes a vehicle on the same tile. It isn't a building, because buildings
// never move: connectivity, demolition and the job queue all assume that.
//
//   state.vehicles[id] = {
//     id, type: "rover",
//     site, tile,              // where it is: a site index and a tile index
//     charge,                  // stored energy, up to ROVER.battery
//     priority,                // its shortage priority while charging at an outpost
//     level,                   // the share of its charging power it got this step
//     route,                   // null, or { target, path: [tile indices to enter], progress }
//     cargo,                   // resource → units aboard (MASS weighs them)
//     tempK,                   // the cabin's temperature
//     radiation,               // exposure aboard, % (js/simulation.js)
//     survey,                  // null, or { work, total }: a radar survey under way
//   }
//
// Vehicles are never removed, so a vehicle's id is its index. A driving rover
// occupies its tile and, once it has started into it, the next one: nothing
// can be built there, and other rovers path around it.
//
// Crew aboard (D6) have the location { kind: "vehicle", vehicle: id }. They
// live off the cargo, sleep in the cabin, and, while it's crewed, the rover
// reveals the ground around it as it drives (D12) and may plan its routes
// through fog, re-planning when the ground turns out blocked (D13).

// The rover on a tile of a site, parked there or driving into it, or null;
// `except` leaves one rover out, so a rover asking about a tile it's driving
// into still sees another rover parked there.
function vehicleOn(site, t, except = null) {
  const s = state.sites.indexOf(site), i = tileIndex(site, t);
  return state.vehicles.find((v) => v !== except && v.site === s &&
    (v.tile === i || (v.route && v.route.progress > 0 && v.route.path[0] === i))) || null;
}

const vehicleSite = (v) => state.sites[v.site];
const vehicleTile = (v) => vehicleSite(v).tiles[v.tile];

// The crew aboard a rover, in roster order.
const crewIn = (v) => state.crewMembers.filter((m) => m.location.kind === "vehicle" && m.location.vehicle === v.id);

// A crew member by arrival number, which never changes: commands name crew by it.
const memberByArrival = (n) => (Number.isInteger(n) ? state.crewMembers.find((m) => m.arrival === n) || null : null);

// The outpost a parked rover is docked at: the first, by index, with a
// building on a tile next to it. A driving rover isn't docked anywhere.
function dockOf(v) {
  if (v.route || !onMap(v)) return null;
  const site = vehicleSite(v);
  let dock = null;
  for (const n of neighbors(site, vehicleTile(v))) {
    const o = n.building && outpostOf(site, n);
    if (o && (!dock || o.id < dock.id)) dock = o;
  }
  return dock;
}

// A finished Rover leaves its outpost's buildings and becomes a vehicle on
// its tile, fully charged and warm.
function spawnVehicle(site, t) {
  const outpost = outpostOf(site, t);
  removeOutpostTile(outpost, tileIndex(site, t));
  t.building = null;
  return makeVehicle(state.sites.indexOf(site), tileIndex(site, t));
}

// A new rover on a tile: fully charged, warm, empty and crew-operated.
function makeVehicle(siteIndex, tileIdx) {
  const v = {
    id: state.vehicles.length, type: "rover",
    site: siteIndex, tile: tileIdx,
    charge: ROVER.battery, priority: "normal", level: 0, route: null,
    cargo: {}, autonomous: false, tempK: SETPOINT_K, radiation: 0, survey: null,
    aboard: null,            // the ship whose hold it's in (js/flight.js), with no site or tile
    samples: {},             // site index → samples aboard (step 23)
    sampling: null,          // null, or { tile, work, total }: taking samples from an outcrop beside it
    loadedHere: null,        // null, or { outpost, cargo, uncounted }: what it loaded at that dock, which isn't a delivery there, and how much of it had counted as one
  };
  state.vehicles.push(v);
  return v;
}

// The rover that could found an outpost on tile t: parked on a neighbouring
// tile with crew aboard, the lowest id if there are several, or null.
function foundingRover(site, t) {
  if (!state.vehicles.length) return null;
  const s = state.sites.indexOf(site);
  let found = null;
  for (const n of neighbors(site, t)) {
    const i = tileIndex(site, n);
    const v = state.vehicles.find((x) => x.site === s && x.tile === i && !x.route && crewIn(x).length);
    if (v && (!found || v.id < found.id)) found = v;
  }
  return found;
}

// What could found an outpost on tile t: a crewed rover beside it, or else a
// ship with crew aboard standing beside it on bare ground, after a pioneer
// landing (js/flight.js). Either pays from its cargo.
function foundingHold(site, t) {
  return foundingRover(site, t) || foundingShip(site, t);
}

// The crew aboard a rover or a ship.
const crewAboard = (h) => (h.type === "rover" ? crewIn(h) : crewAboardShip(h));
const holdName = (h) => (h.type === "rover" ? "rover" : "ship");

// ---------- The hold ----------

const cargoMass = (v) => Object.entries(v.cargo).reduce((s, [k, n]) => s + n * MASS[k], 0) + samplesCount(v.samples) * SAMPLE.mass;

// Game mass free in the hold: less the cargo, a seat for each crew member
// aboard, and whatever is waiting to be loaded.
function holdFree(v) {
  return ROVER.hold - cargoMass(v) - crewIn(v).length * ROVER.seatHold;
}

// ---------- Crew aboard ----------

function boardBlocker(v, m) {
  if (!v) return "No such rover";
  if (!m) return "No such crew member";
  if (m.location.kind === "vehicle" && m.location.vehicle === v.id) return "Already aboard";
  const dock = dockOf(v);
  if (!dock) return v.route ? "On the move: stop it first" : "Not docked at an outpost";
  if (m.location.kind !== "outpost" || m.location.outpost !== dock.id) return "They're not at this outpost";
  if (crewIn(v).length >= ROVER.seats) return "Seats full";
  if (m.health < ROVER.minHealth) return "Their health is too low to go out";
  if (holdFree(v) < ROVER.seatHold - 1e-9) return "Hold too full for another seat";
  const short = suppliesShort(v, crewIn(v).length + 1);
  if (short.length) return `Load supplies first: at least ${shortText(short)} more`;
  return null;
}

const shortText = (short) => short.map(([k, n]) => `${Math.ceil(n)} ${k}`).join(", ");

// A rover's name in the panel: "Rover 2". Ids never change, so neither do names.
const roverName = (v) => `Rover ${v.id + 1}`;

// The parked rovers on the tiles next to a parked rover, in id order.
function roversBeside(v) {
  if (v.route) return [];
  const here = vehicleTile(v);
  return state.vehicles.filter((o) => o !== v && o.site === v.site && !o.route && hexDistance(vehicleTile(o), here) === 1);
}

// Crew move between two rovers parked side by side, anywhere: suit to
// suitport, as they'd step out at a dock. The rover they move to needs a
// seat, room for it in the hold, and supplies for everyone then aboard.
function transferBlocker(from, to, m) {
  if (!from || !to) return "No such rover";
  if (!m) return "No such crew member";
  if (m.location.kind !== "vehicle" || m.location.vehicle !== from.id) return "They're not aboard";
  if (from === to) return "Already aboard";
  if (from.route || to.route) return "On the move: stop it first";
  if (!roversBeside(from).includes(to)) return "The rovers have to be parked side by side";
  if (crewIn(to).length >= ROVER.seats) return `${roverName(to)}'s seats are full`;
  if (holdFree(to) < ROVER.seatHold - 1e-9) return `${roverName(to)}'s hold is too full for another seat`;
  const short = suppliesShort(to, crewIn(to).length + 1);
  if (short.length) return `${roverName(to)} is short of supplies: it needs at least ${shortText(short)} more`;
  return null;
}

function transfer(from, to, m) {
  if (transferBlocker(from, to, m)) return false;
  m.location = { kind: "vehicle", vehicle: to.id };
  m.job = null;
  m.bed = null;
  return true;
}

// How long one of water, food or oxygen aboard lasts `crew` crew members,
// in game seconds, and the store that runs out first of the three.
function supplyLasts(v, k, crew = 1) {
  return (v.cargo[k] || 0) / (CREW_NEEDS[k] * crew * difficulty().needs);
}
function suppliesLast(v, crew = 1) {
  let first = null, lasts = Infinity;
  for (const k of ["water", "food", "oxygen"]) {
    const s = supplyLasts(v, k, crew);
    if (s < lasts) { lasts = s; first = k; }
  }
  return { lasts, first };
}

// ---------- Sharing through the dock ----------
// A docked rover is coupled to its outpost: whatever it carries (water, food,
// oxygen, materials) counts as the outpost's too, and so does a landed ship's
// hold (step 20). Once the outpost's own runs out, its crew, buildings and
// construction draw on the rovers docked at it, lowest id first, then its
// ships. So a crew member who steps out beside a rover to found an outpost
// breathes its oxygen, and builds on from the materials in its hold.

function dockedAt(outpost) {
  return state.vehicles.filter((v) => dockOf(v) === outpost);
}

// The holds docked at an outpost: its docked rovers by id, then the ships
// landed on its pads by id (js/flight.js). Each has a `cargo`.
function holdsAt(outpost) {
  return [...dockedAt(outpost), ...shipsAt(outpost)];
}

// What the holds docked at an outpost carry of a resource.
function holdStock(outpost, k) {
  if (!Object.hasOwn(MASS, k)) return 0;
  return holdsAt(outpost).reduce((n, h) => n + (h.cargo[k] || 0), 0);
}

// An outpost's own stock plus its docked holds'.
const sharedStock = (outpost, k) => stock(outpost, k) + holdStock(outpost, k);

// Take up to `amount` of a resource from the holds docked at an outpost,
// rovers first; returns what was taken.
function drawFromHolds(outpost, k, amount) {
  let taken = 0;
  for (const h of holdsAt(outpost)) {
    if (taken >= amount) break;
    const n = Math.min(h.cargo[k] || 0, amount - taken);
    h.cargo[k] = (h.cargo[k] || 0) - n;
    taken += n;
  }
  return taken;
}

// Propellant an outpost makes beyond its tanks goes into the free hold of
// the rovers docked at it, lowest id first (step 21); returns what went aboard.
function overflowToRovers(outpost, k, amount) {
  let stowed = 0;
  for (const v of dockedAt(outpost)) {
    if (stowed >= amount) break;
    const n = Math.max(0, Math.min(amount - stowed, holdFree(v) / MASS[k]));
    v.cargo[k] = (v.cargo[k] || 0) + n;
    stowed += n;
  }
  return stowed;
}

// What the cargo lacks of ROVER.minSupply seconds of water, food and oxygen
// for `crew` aboard, as [resource, amount short] pairs; empty when it's enough.
function suppliesShort(v, crew) {
  const short = [];
  for (const k of ["water", "food", "oxygen"]) {
    const need = CREW_NEEDS[k] * crew * difficulty().needs * ROVER.minSupply;
    const have = v.cargo[k] || 0;
    if (have < need - 1e-9) short.push([k, need - have]);
  }
  return short;
}

// Crew aboard a parked rover whose water, food or oxygen has run out step out
// at its dock, onto the outpost's stores. Away from every outpost they can't:
// the rover is their shelter, and an empty store harms them.
function disembarkIfOut(v) {
  const crew = crewIn(v);
  if (!crew.length) return;
  const out = ["water", "food", "oxygen"].filter((k) => (v.cargo[k] || 0) <= 0);
  if (!out.length) return;
  const dock = dockOf(v);
  if (!dock) return;
  for (const m of crew) m.location = { kind: "outpost", outpost: dock.id };
  const names = crew.map((m) => m.name).join(" and ");
  emit(`The rover ran out of ${out.join(" and ")}, so ${names} stepped out at ${dock.name}.`, "bad", { site: v.site, tile: v.tile });
}

function board(v, m) {
  if (boardBlocker(v, m)) return false;
  m.location = { kind: "vehicle", vehicle: v.id };
  m.job = null;
  m.bed = null;
  return true;
}

// Crew can step out only at a dock: away from every outpost, they stay with
// the rover, which is their shelter.
function leaveBlocker(v, m) {
  if (!v) return "No such rover";
  if (!m) return "No such crew member";
  if (m.location.kind !== "vehicle" || m.location.vehicle !== v.id) return "They're not aboard";
  if (v.route) return "On the move: stop it first";
  if (!dockOf(v)) return "Not docked at an outpost: out here, the crew stay with the rover";
  return null;
}

function leave(v, m) {
  if (leaveBlocker(v, m)) return false;
  m.location = { kind: "outpost", outpost: dockOf(v).id };
  return true;
}

// ---------- Cargo ----------
// Loading and unloading are instant, between a rover and the outpost it's
// docked at. A crew-operated rover needs someone aboard or at the outpost to
// do it; one with the Robotic upgrade loads and unloads itself. A load takes
// from the outpost's own stores, an unload puts into them.

function cargoBlocker(v, kind, resource, amount) {
  if (!v) return "No such rover";
  if (resource === "samples") return samplesMoveBlocker(v, kind, dockOf(v), holdFree(v), v.route);
  if (!Object.hasOwn(MASS, resource)) return "A rover can't carry that";
  if (!(typeof amount === "number" && Number.isFinite(amount) && amount > 0)) return "Nothing to move";
  const dock = dockOf(v);
  if (!dock) return v.route ? "On the move: stop it first" : "Not docked at an outpost: park next to one of its buildings";
  if (!v.autonomous && !crewIn(v).length && !crewPresent(dock)) return `Nobody's here to ${kind} it: without the Robotic upgrade, someone has to be aboard or at the outpost`;
  if (kind === "load") {
    const free = holdFree(v);
    if (amount * MASS[resource] > free + 1e-9) {
      const n = crewIn(v).length;
      return `Hold full: ${n ? `with ${n} crew aboard ` : ""}there's room for ${Math.max(0, Math.floor(free / MASS[resource] + 1e-9))} more`;
    }
    if (dock.resources[resource] < amount - 1e-9) return "The outpost hasn't got that much";
  } else if ((v.cargo[resource] || 0) < amount - 1e-9) {
    return "There isn't that much aboard";
  } else {
    const room = propellantRoomBlocker(dock, resource, amount);
    if (room) return room;
  }
  return null;
}

function moveCargo(v, kind, resource, amount) {
  if (cargoBlocker(v, kind, resource, amount)) return false;
  const dock = dockOf(v);
  if (resource === "samples") {
    if (kind === "load") moveAllSamples(dock, v);
    else moveAllSamples(v, dock);
    return true;
  }
  // What it loads at a dock, unloaded there again, was never delivered.
  if (!v.loadedHere || v.loadedHere.outpost !== dock.id) v.loadedHere = { outpost: dock.id, cargo: {}, uncounted: {} };
  const here = v.loadedHere.cargo, uncounted = (v.loadedHere.uncounted ??= {});
  const counted = dock.delivered;
  if (kind === "load") {
    dock.resources[resource] -= amount;
    v.cargo[resource] = (v.cargo[resource] || 0) + amount;
    here[resource] = (here[resource] || 0) + amount;
    // Taking away what was delivered here un-delivers it, so the same cargo
    // carried back and forth counts once, not on every trip.
    const take = Math.min(amount, counted[resource] || 0);
    if (take > 0) {
      counted[resource] -= take;
      uncounted[resource] = (uncounted[resource] || 0) + take;
      state.stats.delivered -= take;
    }
  } else {
    v.cargo[resource] -= amount;
    dock.resources[resource] += amount;
    const back = Math.min(amount, here[resource] || 0);
    if (back > 0) here[resource] -= back;
    // Put back where it was taken from: it counts again, as before.
    const again = Math.min(back, uncounted[resource] || 0);
    if (again > 0) uncounted[resource] -= again;
    const added = again + (v.robotic ? amount - back : 0);   // a robotic rover's delivery
    if (added > 0) {
      counted[resource] = (counted[resource] || 0) + added;
      state.stats.delivered += added;
    }
  }
  return true;
}

// ---------- The Robotic upgrade ----------
// A rover starts crew-operated: it drives only with crew aboard, and loads and
// unloads only with someone aboard or at its dock. The upgrade, bought at a
// dock from the outpost's stores (and its docked rovers'), lets it do all
// three with nobody there.

function automateBlocker(v) {
  if (!v) return "No such rover";
  if (v.autonomous) return "Already robotic";
  if (v.route) return "On the move: stop it first";
  const dock = dockOf(v);
  if (!dock) return "Upgrade it docked at an outpost";
  if (!canAffordCost(dock, ROVER.robotic)) return "Not enough resources";
  return null;
}

function automate(v) {
  if (automateBlocker(v)) return false;
  spend(dockOf(v), ROVER.robotic);
  v.autonomous = true;
  emit(`${roverName(v)} is robotic now: it can drive, load and unload with nobody aboard.`, "good", { site: v.site, tile: v.tile });
  return true;
}

// ---------- Routes ----------

// How a rover plans: a crewed rover through fog as if it were passable (D13),
// a robotic one over discovered ground only (D6). Exploring is work, so a
// rover with only retired crew aboard keeps to discovered ground too: it can
// bring them home, not look for anything.
const exploring = (v) => crewIn(v).some((m) => !m.retired);
const routeOpts = (v) => ({ fog: exploring(v) ? "assume" : "block", self: v });

// A drive from where a rover stands to a tile: its path (tile indices), the
// charge it would use (driving, and the cabin heater at most), the game
// seconds it would take, whether it crosses fog (then it's an estimate), the
// supplies its crew would use with a 25% margin and which of them are short,
// and the reason it can't go, or null. The UI previews it; routeBlocker() and
// drive() use it.
function planRoute(v, site, t) {
  const plan = { path: null, energy: 0, seconds: 0, estimate: false, supplies: {}, short: [], blocker: null };
  const fail = (reason) => ({ ...plan, blocker: reason });
  if (!v || !site || !t) return fail("No such rover");
  if (state.sites.indexOf(site) !== v.site) return fail("The rover is at another site");
  if (v.route) return fail("On the move: stop it first");
  if (v.survey) return fail("Surveying: wait until it's done");
  if (tileIndex(site, t) === v.tile) return fail("Already there");
  if (!crewIn(v).length && !v.autonomous) return fail("Nobody aboard to drive: board a crew member, or give it the Robotic upgrade");
  const opts = routeOpts(v);
  if (!isDiscovered(site, t) && opts.fog === "block") {
    return fail(crewIn(v).length ? "Retired crew drive only over explored ground" : "A robotic rover can't drive into unexplored ground");
  }
  const ship = shipOn(site, t);
  if (ship) return fail(ship.status === "landed" ? "A ship is standing there"
    : ship.status === "station" ? "The pad is kept for a ship at the station: park beside it"
    : "A ship is coming down there: park beside the pad");
  if (!passable(site, t, opts)) {
    return fail(vehicleOn(site, t, v) ? "Another rover is parked there"
      : t.building ? "A rover can't drive into a building"
      : t.terrain === "rocky" ? "Boulders: a rover can't cross rocky ground"
      : "Impassable ground");
  }
  const path = findPath(site, vehicleTile(v), t, opts);
  if (!path) return fail("No known path: rocky ground and buildings block every way there");
  plan.path = path;
  plan.seconds = path.length / ROVER.speed;
  plan.energy = path.length * ROVER.energyPerTile + ROVER.heat * plan.seconds;
  plan.estimate = path.some((i) => !isDiscovered(site, site.tiles[i]));
  const crew = crewIn(v).length;
  if (crew) {
    for (const k of ["water", "food", "oxygen"]) {
      plan.supplies[k] = CREW_NEEDS[k] * crew * difficulty().needs * plan.seconds * 1.25;
      if ((v.cargo[k] || 0) < plan.supplies[k]) plan.short.push(k);
    }
  }
  if (plan.energy > v.charge + 1e-9) {
    const pct = (x) => Math.ceil((100 * x) / ROVER.battery);
    return fail(`Not enough charge for the trip: ${pct(plan.energy)}% needed, ${Math.floor((100 * v.charge) / ROVER.battery)}% stored`);
  }
  return plan;
}

function routeBlocker(v, site, t) {
  return planRoute(v, site, t).blocker;
}

// Set off. A crewed rover looks around where it starts, too.
function drive(v, site, t) {
  const plan = planRoute(v, site, t);
  if (plan.blocker) return false;
  v.route = { target: tileIndex(site, t), path: plan.path, progress: 0 };
  v.robotic = !crewIn(v).length;   // whether this drive had nobody aboard, for `delivered`
  if (exploring(v)) {
    // Setting off lifts the fog round the rover. If that shows its way is
    // blocked, even the first step, it plans again before moving, as it does
    // after every reveal on the way.
    const seen = reveal(site, vehicleTile(v), ROVER.reveal);
    checkDiscoveries(site, seen, vehicleTile(v));
    if (seen.length) replan(v, site);
  }
  return true;
}

function stopBlocker(v) {
  if (!v) return "No such rover";
  if (!v.route) return "Not driving";
  return null;
}

// Stop at the next tile: at once if it hasn't started into it yet.
function stop(v) {
  if (stopBlocker(v)) return false;
  if (v.route.progress > 0) v.route.path = v.route.path.slice(0, 1);
  else v.route = null;
  return true;
}

function vehiclePriorityBlocker(v, priority) {
  if (!v) return "No such rover";
  if (state.mission.priorities === false) return "Shortage priorities aren't available in this mission";
  if (!Object.hasOwn(PRIORITIES, priority)) return "Unknown priority";
  return null;
}

function setVehiclePriority(v, priority) {
  if (vehiclePriorityBlocker(v, priority)) return false;
  v.priority = priority;
  return true;
}

// ---------- Surveying (step 18) ----------
// A parked rover's crew run its ground-penetrating radar: SURVEY.work seconds
// of one crew member's time, and SURVEY.energy charge up front. It maps every
// discovered tile within SURVEY.radius (site.fog 2), and ice buried under
// regolith there shows as ice from then on, so an extractor there gets the
// ice bonus. It never lifts fog. The work waits while nobody's aboard.

function surveyBlocker(v) {
  if (!v) return "No such rover";
  if (!crewIn(v).length) return "Needs crew aboard to run the radar";
  if (!crewIn(v).some((m) => !m.retired)) return "Retired crew don't work: it needs working crew aboard";
  if (v.route) return "The rover has to be parked";
  if (v.survey) return "Already surveying";
  if (v.sampling) return "The crew are busy taking samples";
  if (v.charge < SURVEY.energy - 1e-9) return "Not enough charge";
  const site = vehicleSite(v);
  if (!tilesWithin(site, vehicleTile(v), SURVEY.radius).some((t) => site.fog[tileIndex(site, t)] === 1)) return "Everything in range is already surveyed";
  return null;
}

function survey(v) {
  if (surveyBlocker(v)) return false;
  if (v.sampling) return false;
  v.charge -= SURVEY.energy;
  v.survey = { work: SURVEY.work, total: SURVEY.work };
  return true;
}

function surveyStep(v, site, dt) {
  const crew = crewIn(v);
  for (const m of crew) m.job = null;
  // Retired crew do no work: with only them aboard, the survey waits.
  const worker = crew.find((m) => !m.retired);
  if (!v.survey || !worker) return;
  worker.job = { vehicle: v.id, kind: "survey" };
  v.survey.work = Math.max(0, v.survey.work - dt);
  if (v.survey.work < TIME_EPS) finishSurvey(v, site);
}

function finishSurvey(v, site) {
  v.survey = null;
  let found = 0, first = null;
  for (const t of tilesWithin(site, vehicleTile(v), SURVEY.radius)) {
    const i = tileIndex(site, t);
    if (site.fog[i] === 0) continue;   // radar doesn't lift fog
    site.fog[i] = 2;
    if (site.buried[i] && t.terrain === "regolith") {
      t.terrain = "ice";
      found++;
      first ??= t;
    }
  }
  const where = { site: v.site, tile: first ? tileIndex(site, first) : v.tile, pulse: !!first };
  if (found) emit(`The radar shows ice under ${found} tile${found > 1 ? "s" : ""} here. A Water Extractor on it would pull out ${iceFactorText()}.`, "good", where);
  else emit("The radar shows nothing but rock and dust down there.", "", where);
}

// ---------- Each step ----------

// The rovers charging from an outpost's power: parked there, switched on,
// and not yet full. computeFlows() counts them as consumers.
function chargingAt(outpost) {
  return state.vehicles.filter((v) => v.priority !== "off" && v.charge < ROVER.battery - 1e-9 && dockOf(v) === outpost);
}

// In vehicle order: rovers drive along their routes, and parked ones charge
// (docked, from the outpost's power at the share computeFlows() gave them;
// anywhere else, from their own panels in daylight). Crew aboard eat, drink
// and breathe from the cargo, and the cabin heater runs on the battery.
function updateVehicles(dt) {
  for (const v of state.vehicles) {
    if (!onMap(v)) continue;   // in a ship's hold: nothing moves, charges or cools
    const site = vehicleSite(v);
    if (v.route) driveStep(v, site, dt);
    else {
      const gain = dockOf(v)
        ? ROVER.chargeRate * v.level
        : ROVER.solarCharge * daylight(localSolTime(site)) * (hasEffect(site, "dust") ? 0.3 : 1);
      v.charge = Math.min(ROVER.battery, v.charge + gain * dt);
    }
    const crew = crewIn(v).length;
    surveyStep(v, site, dt);
    samplingStep(v, site, dt);
    if (crew) {
      for (const k of ["water", "food", "oxygen"]) {
        v.cargo[k] = Math.max(0, (v.cargo[k] || 0) - CREW_NEEDS[k] * crew * difficulty().needs * dt);
      }
      disembarkIfOut(v);
    }
    updateCabin(v, site, dt);
  }
}

// The cabin's heat loss per kelvin: its heater can deliver HEATER_HEADROOM
// times the loss on the coldest default night, as a building's can.
const cabinLoss = () => ROVER.heat / (HEATER_HEADROOM * (SETPOINT_K - OUTSIDE_K.min));

// The heater holds the cabin at SETPOINT_K while there's charge, crew aboard
// or not, and the cabin cools toward the outside air when there isn't:
//   dT/dt = (heat delivered ÷ loss − (T − T_outside)) ÷ ROVER.tau
function updateCabin(v, site, dt) {
  const outside = outsideTempK(localSolTime(site), climateOf(site));
  const loss = cabinLoss();
  const want = Math.max(0, Math.min(ROVER.heat, loss * (v.tempK - outside) + loss * ROVER.tau * (SETPOINT_K - v.tempK) / dt));
  const delivered = Math.min(want, v.charge / dt);
  v.charge = Math.max(0, v.charge - delivered * dt);
  v.tempK = Math.min(SETPOINT_K, v.tempK + (dt * (delivered / loss - (v.tempK - outside))) / ROVER.tau);
}

// One step along a route. A rover checks each tile before it starts into it:
// if a building or another rover is in the way, or the battery is flat, it
// stops where it is. Once it has started into a tile, that tile is taken
// (vehicleOn()), so nothing can be built there under it. Progress past a
// tile carries on into the next. A crewed rover reveals the ground around
// each tile it enters, and re-plans if that shows its way is blocked.
function driveStep(v, site, dt) {
  const r = v.route;
  const halted = () => {
    if (v.charge < ROVER.energyPerTile - 1e-9) {
      v.route = null;
      emit("The rover's battery is flat. It'll have to charge in the sun before it can go on.", "bad", { site: v.site, tile: v.tile });
      return true;
    }
    const next = site.tiles[r.path[0]];
    if (passable(site, next, routeOpts(v))) return false;
    v.route = null;
    // Crew who retire on the way don't explore: it stops at the edge of what's been seen.
    emit(crewIn(v).length && !exploring(v) && !isDiscovered(site, next)
      ? "With only retired crew aboard, the rover keeps to explored ground. It's stopped at the edge of it."
      : "Something's in the rover's way. It's stopped where it is.", "bad", { site: v.site, tile: v.tile });
    return true;
  };
  if (r.progress === 0 && halted()) return;
  r.progress += ROVER.speed * dt;
  while (r.progress >= 1 - 1e-9) {
    v.tile = r.path.shift();
    v.charge = Math.max(0, v.charge - ROVER.energyPerTile);
    r.progress = Math.max(0, r.progress - 1);
    if (exploring(v)) {
      const seen = reveal(site, vehicleTile(v), ROVER.reveal);
      checkDiscoveries(site, seen, vehicleTile(v));
      visitPois(site, vehicleTile(v));
      if (seen.length) replan(v, site);
    }
    if (!v.route || !r.path.length) { v.route = null; return; }
    if (halted()) return;
  }
}

// After a reveal: if the ground just seen blocks the rest of the way, plan
// again from here. If the target can't be reached at all, head for the
// discovered tile nearest it that can, and say so.
function replan(v, site) {
  const r = v.route, opts = routeOpts(v);
  if (r.path.every((i) => passable(site, site.tiles[i], opts))) return;
  const here = vehicleTile(v), target = site.tiles[r.target];
  const path = passable(site, target, opts) ? findPath(site, here, target, opts) : null;
  if (path) { r.path = path; return; }
  const near = nearestReachable(site, here, target, opts);
  const other = vehicleOn(site, target, v);
  const why = target.building && !passable(site, target, opts) ? "Something's been built on that spot."
    : other ? "Another rover is parked on that spot."
    : target.terrain === "rocky" && isDiscovered(site, target) ? "Boulders cover that spot."
    : "Rocks and ridges block every way there.";
  if (near === here) {
    v.route = null;
    emit(`${why} This is as close as I can get.`, "bad", { site: v.site, tile: v.tile });
    return;
  }
  r.target = tileIndex(site, near);
  r.path = findPath(site, here, near, opts);
  emit(`${why} I'll get as close as I can.`, "bad", { site: v.site, tile: v.tile });
}

// Of the discovered tiles a rover can reach from `from`, the one nearest
// `target`: least hex distance, then fewest steps, then tile index.
function nearestReachable(site, from, target, opts) {
  const steps = new Map([[from, 0]]);
  const queue = [from];
  let best = from;
  const better = (t) => {
    const d = hexDistance(t, target) - hexDistance(best, target);
    return d < 0 || (d === 0 && (steps.get(t) < steps.get(best) ||
      (steps.get(t) === steps.get(best) && tileIndex(site, t) < tileIndex(site, best))));
  };
  for (let q = 0; q < queue.length; q++) {
    const t = queue[q];
    if (better(t)) best = t;
    for (const n of neighbors(site, t)) {
      if (steps.has(n) || !isDiscovered(site, n) || !passable(site, n, opts)) continue;
      steps.set(n, steps.get(t) + 1);
      queue.push(n);
    }
  }
  return best;
}

// Why a holder's samples can't all move between it and the outpost it's
// docked at (`kind` "load" into the holder, "unload" out of it).
function samplesMoveBlocker(h, kind, dock, free, moving) {
  if (!dock) return moving ? "On the move: stop it first" : "Not docked at an outpost";
  if (kind === "load") {
    const n = samplesCount(dock.samples);
    if (!n) return "No samples at the outpost";
    if (n * SAMPLE.mass > free + 1e-9) return "No room in the hold for them all";
  } else if (!samplesCount(h.samples)) return "No samples aboard";
  return null;
}

// ---------- Samples (step 23) ----------
// Samples are counted by the site they came from, { [site index]: n }, on
// outposts, rovers and ships (`samples`). They aren't a store: they move all
// at once, never feed anything but a Science Lab, and are sold at the station.

const samplesCount = (s) => Object.values(s || {}).reduce((n, x) => n + x, 0);
const samplesSites = (s) => Object.values(s || {}).filter((x) => x > 0).length;

// Move every sample from one holder to another, keeping their sites.
function moveAllSamples(from, to) {
  for (const [k, n] of Object.entries(from.samples)) to.samples[k] = (to.samples[k] || 0) + n;
  from.samples = {};
}

function sampleBlocker(v, site, t) {
  if (!v || !onMap(v)) return "No such rover here";
  if (!crewIn(v).length) return "Needs crew aboard to take samples";
  if (!crewIn(v).some((m) => !m.retired)) return "Retired crew don't work: it needs working crew aboard";
  if (v.route) return "The rover has to be parked";
  if (v.survey || v.sampling) return "The crew are busy";
  if (!t || state.sites.indexOf(site) !== v.site || hexDistance(vehicleTile(v), t) !== 1) return "Park next to the outcrop";
  const i = tileIndex(site, t);
  if (!isDiscovered(site, t) || site.outcrops[i] === 0) return "There's no outcrop there";
  if (site.outcrops[i] === 2) return "Already sampled";
  if (SAMPLE.yield * SAMPLE.mass > holdFree(v) + 1e-9) return "No room in the hold";
  return null;
}

function sample(v, site, t) {
  if (sampleBlocker(v, site, t)) return false;
  v.sampling = { tile: tileIndex(site, t), work: SAMPLE.work, total: SAMPLE.work };
  return true;
}

function samplingStep(v, site, dt) {
  if (!v.sampling) return;
  const worker = crewIn(v).find((m) => !m.retired);   // retired crew don't work: it waits
  if (!worker) return;
  worker.job = { vehicle: v.id, kind: "sample" };
  v.sampling.work = Math.max(0, v.sampling.work - dt);
  if (v.sampling.work >= TIME_EPS) return;
  const i = v.sampling.tile;
  v.sampling = null;
  if (site.outcrops[i] !== 1) return;   // the outpost's crew got there first
  site.outcrops[i] = 2;
  v.samples[v.site] = (v.samples[v.site] || 0) + SAMPLE.yield;
  emit(`${SAMPLE.yield} samples taken from the outcrop, sealed and stowed.`, "good", { site: v.site, tile: i });
}

// The samples an outpost can analyse: its own, then its docked rovers', as
// with every other store (D6). Ships' samples are left alone: they're usually
// loaded to be sold at the station.
const sampleHolders = (outpost) => [outpost, ...dockedAt(outpost)];
const sharedSamples = (outpost) => sampleHolders(outpost).reduce((n, h) => n + samplesCount(h.samples), 0);

// Science Labs with *Analyse samples* on analyse the outpost's shared samples
// for credits: its own first, then its rovers' by id, each lowest site index
// first. Credits are science: they count towards creditsEarned.
// A Lab working through samples now: switched on, working, and with samples
// at its outpost or in its docked rovers.
const analysing = (outpost, t) => t.building.type === "lab" && !!t.building.analyse && !offline(t.building) &&
  (t.building.level || 0) > 0 && sharedSamples(outpost) > 0;
// The credits a second an outpost's Labs make from samples now, for the HUD.
const analysisRate = (outpost) => buildings(outpost).filter((t) => analysing(outpost, t)).length * LAB_SAMPLES * LAB_SAMPLE_CREDITS;

function analyseSamples(outpost, dt) {
  const labs = buildings(outpost).filter((t) => analysing(outpost, t)).length;
  let want = labs * LAB_SAMPLES * dt;
  if (!want) return;
  for (const h of sampleHolders(outpost)) {
    for (const k of Object.keys(h.samples).sort((a, b) => a - b)) {
      if (want <= 0) return;
      const n = Math.min(want, h.samples[k]);
      h.samples[k] -= n;
      if (h.samples[k] <= 1e-9) delete h.samples[k];
      want -= n;
      state.credits += n * LAB_SAMPLE_CREDITS;
      state.creditsEarned += n * LAB_SAMPLE_CREDITS;
    }
  }
}

// A Science Lab's *Analyse samples* switch: off until the player turns it on,
// so samples meant for the station aren't used up by accident.
function analyseBlocker(site, t, on) {
  if (!t || !t.building || t.building.type !== "lab") return "Only a Science Lab analyses samples";
  if (typeof on !== "boolean") return "On or off?";
  if (!buildingUnlocked("rover")) return "Not available in this mission";
  if (!!t.building.analyse === on) return on ? "Already analysing" : "Already off";
  return null;
}

function setAnalyse(site, t, on) {
  if (analyseBlocker(site, t, on)) return false;
  if (on) t.building.analyse = true;
  else delete t.building.analyse;
  return true;
}

// Sampling from an outpost (step 23): an outcrop beside one of its buildings,
// or under its Mine, with crew there. One free crew member walks out and
// takes the samples, into the outpost's store.

// The outposts an outcrop tile is part of or beside, lowest id first.
function outpostsAtOutcrop(site, t) {
  const own = outpostOf(site, t);
  return [...(own ? [own] : []), ...outpostsNear(site, t)].filter((o, i, all) => all.indexOf(o) === i).sort((a, b) => a.id - b.id);
}

function outpostSampleBlocker(site, t) {
  if (!t) return "No such tile";
  const i = tileIndex(site, t);
  if (!isDiscovered(site, t) || !site.outcrops || site.outcrops[i] === 0) return "There's no outcrop there";
  if (site.outcrops[i] === 2) return "Already sampled";
  const near = outpostsAtOutcrop(site, t);
  if (!near.length) return "It has to be next to an outpost";
  const o = near.find((x) => crewAt(x).some((m) => !m.retired));
  if (!o) return "Nobody's at the outpost to go out and sample it";
  if (o.sampling) return "The crew are already sampling an outcrop";
  return null;
}

function outpostSample(site, t) {
  if (outpostSampleBlocker(site, t)) return false;
  const o = outpostsAtOutcrop(site, t).find((x) => crewAt(x).some((m) => !m.retired));
  o.sampling = { tile: tileIndex(site, t), work: SAMPLE.work, total: SAMPLE.work };
  return true;
}

function outpostSamplingStep(outpost, m, dt) {
  const site = siteOf(outpost), s = outpost.sampling;
  m.job = { tile: { site: outpost.site, index: s.tile }, kind: "sample" };
  s.work = Math.max(0, s.work - dt);
  if (s.work >= TIME_EPS) return;
  outpost.sampling = null;
  if (site.outcrops[s.tile] !== 1) return;   // a rover got there first
  site.outcrops[s.tile] = 2;
  outpost.samples[outpost.site] = (outpost.samples[outpost.site] || 0) + SAMPLE.yield;
  emit(`${m.name} brought ${SAMPLE.yield} samples in from the outcrop.`, "good", { site: outpost.site, tile: s.tile });
}
