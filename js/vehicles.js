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
//   }
//
// Vehicles are never removed, so a vehicle's id is its index. A driving rover
// occupies its tile and, once it has started into it, the next one: nothing
// can be built there, and other rovers path around it. Crew and cargo come
// in steps 15 and 16.

// The rover on a tile of a site, parked there or driving into it, or null.
function vehicleOn(site, t) {
  const s = state.sites.indexOf(site), i = tileIndex(site, t);
  return state.vehicles.find((v) => v.site === s &&
    (v.tile === i || (v.route && v.route.progress > 0 && v.route.path[0] === i))) || null;
}

const vehicleSite = (v) => state.sites[v.site];
const vehicleTile = (v) => vehicleSite(v).tiles[v.tile];

// The outpost a parked rover is docked at: the first, by index, with a
// building on a tile next to it. A driving rover isn't docked anywhere.
function dockOf(v) {
  if (v.route) return null;
  const site = vehicleSite(v);
  let dock = null;
  for (const n of neighbors(site, vehicleTile(v))) {
    const o = n.building && outpostOf(site, n);
    if (o && (!dock || o.id < dock.id)) dock = o;
  }
  return dock;
}

// A finished Rover leaves its outpost's buildings and becomes a vehicle on
// its tile, fully charged.
function spawnVehicle(site, t) {
  const outpost = outpostOf(site, t);
  removeOutpostTile(outpost, tileIndex(site, t));
  t.building = null;
  const v = {
    id: state.vehicles.length, type: "rover",
    site: state.sites.indexOf(site), tile: tileIndex(site, t),
    charge: ROVER.battery, priority: "normal", level: 0, route: null,
  };
  state.vehicles.push(v);
  return v;
}

// ---------- Routes ----------

// A drive from where a rover stands to a tile: its path (tile indices), the
// charge it would use and the game seconds it would take, and the reason it
// can't go, or null. The UI previews it; routeBlocker() and drive() use it.
function planRoute(v, site, t) {
  const plan = { path: null, energy: 0, seconds: 0, blocker: null };
  const fail = (reason) => ({ ...plan, blocker: reason });
  if (!v || !site || !t) return fail("No such rover");
  if (state.sites.indexOf(site) !== v.site) return fail("The rover is at another site");
  if (v.route) return fail("On the move: stop it first");
  if (tileIndex(site, t) === v.tile) return fail("Already there");
  if (!isDiscovered(site, t)) return fail("That's unexplored ground");
  if (!passable(site, t, { self: v })) {
    return fail(vehicleOn(site, t) ? "Another rover is parked there"
      : t.building ? "A rover can't drive into a building"
      : t.terrain === "rocky" ? "Boulders: a rover can't cross rocky ground"
      : "Impassable ground");
  }
  const path = findPath(site, vehicleTile(v), t, { fog: "block", self: v });
  if (!path) return fail("No known path: rocky ground and buildings block every way there");
  plan.path = path;
  plan.energy = path.length * ROVER.energyPerTile;
  plan.seconds = path.length / ROVER.speed;
  if (plan.energy > v.charge + 1e-9) {
    const pct = (x) => Math.ceil((100 * x) / ROVER.battery);
    return fail(`Not enough charge for the trip: ${pct(plan.energy)}% needed, ${Math.floor((100 * v.charge) / ROVER.battery)}% stored`);
  }
  return plan;
}

function routeBlocker(v, site, t) {
  return planRoute(v, site, t).blocker;
}

function drive(v, site, t) {
  const plan = planRoute(v, site, t);
  if (plan.blocker) return false;
  v.route = { target: tileIndex(site, t), path: plan.path, progress: 0 };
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

// ---------- Each step ----------

// The rovers charging from an outpost's power: parked there, switched on,
// and not yet full. computeFlows() counts them as consumers.
function chargingAt(outpost) {
  return state.vehicles.filter((v) => v.priority !== "off" && v.charge < ROVER.battery - 1e-9 && dockOf(v) === outpost);
}

// Rovers drive along their routes, and parked ones charge: docked, from the
// outpost's power, at the share computeFlows() gave them; anywhere else, from
// their own panels in daylight. In vehicle order.
function updateVehicles(dt) {
  for (const v of state.vehicles) {
    const site = vehicleSite(v);
    if (v.route) {
      driveStep(v, site, dt);
      continue;
    }
    const gain = dockOf(v)
      ? ROVER.chargeRate * v.level
      : ROVER.solarCharge * daylight(localSolTime(site)) * (hasEffect(site, "dust") ? 0.3 : 1);
    v.charge = Math.min(ROVER.battery, v.charge + gain * dt);
  }
}

// One step along a route. A rover checks each tile before it starts into it:
// if a building or another rover is in the way, it stops where it is. Once
// it has started into a tile, that tile is taken (vehicleOn()), so nothing
// can be built there under it. Progress past a tile carries on into the next.
function driveStep(v, site, dt) {
  const r = v.route;
  const blocked = () => {
    if (passable(site, site.tiles[r.path[0]], { self: v })) return false;
    v.route = null;
    emit("Something's in the rover's way. It's stopped where it is.", "bad");
    return true;
  };
  if (r.progress === 0 && blocked()) return;
  r.progress += ROVER.speed * dt;
  while (r.progress >= 1 - 1e-9) {
    v.tile = r.path.shift();
    v.charge = Math.max(0, v.charge - ROVER.energyPerTile);
    r.progress = Math.max(0, r.progress - 1);
    if (!r.path.length) { v.route = null; return; }
    if (blocked()) return;
  }
}
