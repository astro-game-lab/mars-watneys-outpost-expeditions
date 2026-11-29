// Resource simulation: production, consumption, power/water shortages,
// day/night, radiation, crew health, objectives, win/lose.
// updateGame() advances exactly one fixed SIM_STEP. Nothing here touches the
// DOM or calls the UI: messages go to state.outbox, and the end of a mission
// is recorded in state.over and state.endCause for the UI to pick up.

// The time of day, 0..1 of a sol, and the sol: from the step count on the
// clock, so both are exact. Tests may set state.time directly; it is snapped to
// the nearest step.
//
// The clock (state.time) is Mars Coordinated Time: the time of day at the
// prime meridian. Each site's local time runs ahead of it by its longitude,
// east positive, rounded to a whole step so it stays exact (D9). The maps of
// missions without sites have no longitude, and keep the clock as it is.
const modSteps = (n) => ((n % STEPS_PER_SOL) + STEPS_PER_SOL) % STEPS_PER_SOL;   // never negative
function clockSteps() {
  return Math.round(state.time / SIM_STEP);
}
function solTime() {
  return modSteps(clockSteps()) / STEPS_PER_SOL;
}
// How many steps a site's local time runs ahead of the clock.
function siteOffsetSteps(site) {
  return Object.hasOwn(SITES, site.id) ? Math.round((SITES[site.id].lon_deg / 360) * STEPS_PER_SOL) : 0;
}
const localSteps = (site) => clockSteps() + siteOffsetSteps(site);
// The local time of day at a site, 0..1 of a sol.
function localSolTime(site) {
  return modSteps(localSteps(site)) / STEPS_PER_SOL;
}
// The site the mission's sol counts at: the home outpost's.
const homeSite = () => siteOf(homeOutpost());
// The sol it is at a site, counted from its own local midnight: a site west of
// home can still be on the sol before. The mission's sols (state.sol, its
// deadlines and arrivals) count at home.
const localSol = (site) => Math.floor(localSteps(site) / STEPS_PER_SOL) + 1;

// What the crew at an outpost consume of a need per second, at this difficulty.
function crewNeed(outpost, k) {
  return CREW_NEEDS[k] * crewAt(outpost).length * difficulty().needs;
}

// Production multiplier for a building, before input shortages.
function outputMultiplier(outpost, t) {
  const b = spec(t.building.type);
  let m = (b.bonus && b.bonus[t.terrain]) || 1;
  if (b.solar) {
    m *= daylight(localSolTime(siteOf(outpost))) * (hasEffect(siteOf(outpost), "dust") ? 0.3 : 1) * (1 - t.building.dust) * (state.mission.sunlight ?? 1);
    if (beingWorked(t.building, "clean")) m = 0;   // offline while someone cleans it
  }
  if (b.key === "water" && hasEffect(siteOf(outpost), "failure")) m *= 0.5;
  if (b.key === "lab") m *= 1 + CREW_SCIENCE_BONUS * (crewAt(outpost).length - 1);
  if (b.key === "lab" && t.building.tempK < COLD_K) m = 0;    // too cold to work
  if (t.building.crop !== undefined) m *= t.building.crop;    // frost-damaged crop
  return m;
}

// ---------- Temperature ----------

// The outside temperature at a time of day (0..1 of a sol): a smooth curve,
// lowest just before dawn and highest in the early afternoon.
function outsideTempK(t, climate = state ? climateOf(homeSite()) : OUTSIDE_K) {
  const { min, max, minAt, maxAt } = climate;
  const warming = maxAt - minAt;                       // fraction of the sol spent warming
  const since = (t - minAt + 1) % 1;                   // time since the low
  const rise = since < warming ? since / warming : 1 - (since - warming) / (1 - warming);
  return min + (max - min) * (1 - detCos(Math.PI * rise)) / 2;
}

// A heated building's heat loss per kelvin of difference from outside.
function heatLoss(b) {
  return b.heat / (HEATER_HEADROOM * (SETPOINT_K - OUTSIDE_K.min));
}

// What a building's thermostat asks its heater for this step: whatever holds
// the setpoint against the current loss, plus enough to climb back to it if
// the building has cooled, up to the heater's maximum.
function heatingDemand(t, outside = outsideTempK(localSolTime(homeSite()), climateOf(homeSite()))) {
  const b = spec(t.building.type);
  if (!b.heat) return 0;
  const loss = heatLoss(b);
  const T = t.building.tempK;
  const lost = loss * (T - outside);
  const catchUp = loss * THERMAL_TAU * (SETPOINT_K - T) / SIM_STEP;
  return Math.max(0, Math.min(b.heat, lost + catchUp));
}

// Power a building draws at full operation right now: its base load plus heating.
function powerDemand(t, outside) {
  return (spec(t.building.type).consumes.power || 0) + heatingDemand(t, outside);
}

// Each heated building warms with the heat it got this step and cools toward
// the outside temperature:  dT/dt = (heat delivered ÷ loss − (T − T_outside)) ÷ THERMAL_TAU.
// Greenhouse crops take frost damage below FROST_K, and regrow while warm.
function updateTemperatures(outpost, dt) {
  const outside = outsideTempK(localSolTime(siteOf(outpost)), climateOf(siteOf(outpost)));
  for (const t of buildings(outpost)) {
    const bld = t.building, b = spec(bld.type);
    if (!b.heat || bld.construct > 0) continue;   // a site isn't sealed or heated yet
    const delivered = bld.heatDelivered || 0;
    bld.tempK += (dt * (delivered / heatLoss(b) - (bld.tempK - outside))) / THERMAL_TAU;
    bld.tempK = Math.min(SETPOINT_K, bld.tempK);
    if (bld.crop !== undefined) {
      if (bld.tempK < FROST_K) bld.crop = Math.max(0, bld.crop - CROP_FROST_RATE * dt);
      else bld.crop = Math.min(1, bld.crop + dt / (CROP_REGROW_SOLS * SOL_SECONDS));
    }
  }
}

// Where each of an outpost's crew sleeps: the warmest working Habitats fill
// first, two to a Habitat (ties go to tile order); then the free seats of the
// ships landed at the outpost, and of the rovers docked there, each in id
// order. Anyone left over has no bed, and spends the night outside. Returns a
// Map from member to { tile } (a Habitat), { ship } or { vehicle }, by id. It
// reads the state and changes nothing, so the UI can ask too.
function assignBeds(outpost) {
  const habitats = buildings(outpost).filter((t) => t.building.type === "habitat" && !offline(t.building))
    .sort((a, b) => b.building.tempK - a.building.tempK);   // stable: ties keep tile order
  const beds = [];
  for (const t of habitats) for (let i = 0; i < BUILDINGS.habitat.crew; i++) beds.push({ tile: t });
  for (const ship of shipsAt(outpost)) {
    for (let i = crewAboardShip(ship).length; i < SHIPS[ship.kind].seats; i++) beds.push({ ship: ship.id });
  }
  for (const v of state.vehicles) {
    if (!onMap(v) || dockOf(v) !== outpost) continue;
    for (let i = crewIn(v).length; i < ROVER.seats; i++) beds.push({ vehicle: v.id });
  }
  const assigned = new Map();
  crewAt(outpost).forEach((m, i) => { if (beds[i]) assigned.set(m, beds[i]); });
  return assigned;
}

// ---------- Crew work ----------

// Every job waiting at an outpost, in the order the crew take them: by kind
// (JOB_ORDER), then oldest first, then tile order.
function pendingJobs(outpost) {
  const jobs = [];
  const { tiles } = siteOf(outpost);
  for (const tile of outpost.tiles) {
    const t = tiles[tile];
    JOB_ORDER.forEach((kind, rank) => {
      if (JOB_FIELD[kind] && t.building[JOB_FIELD[kind]] > 0) jobs.push({ t, site: outpost.site, tile, kind, rank, seq: t.building.queued[kind] ?? -1 });
    });
  }
  // A ship damaged in a hard landing is repaired like a building, at its pad:
  // after the buildings' repairs, which keep the outpost alive, and before
  // construction.
  for (const ship of shipsAt(outpost)) {
    if (ship.damage > 0) jobs.push({ ship, t: tiles[ship.pad], site: outpost.site, tile: ship.pad, kind: "repair", rank: 0.5, seq: ship.id });
  }
  return jobs.sort((a, b) => a.rank - b.rank || a.seq - b.seq || a.tile - b.tile);
}

function beingWorked(b, kind) {
  return !!(b.working && b.working[kind]);
}

// Crew member i at the outpost takes its job i, one worker to a job, at 1 unit of work a
// second. Each job's progress lives on its building, so who does it can
// change from step to step without losing anything.
function updateWork(outpost, dt) {
  for (const t of buildings(outpost)) t.building.working = null;
  const jobs = pendingJobs(outpost);
  const crew = crewAt(outpost).filter((m) => !m.retired);   // retired crew wait for a flight home
  for (const m of crewAt(outpost)) if (m.retired) m.job = null;
  // A free crew member, after every building's jobs, samples an outcrop
  // beside the outpost (step 23, js/vehicles.js).
  const sampler = outpost.sampling && crew.length > jobs.length ? crew[jobs.length] : null;
  crew.forEach((m, i) => {
    if (m === sampler) return outpostSamplingStep(outpost, m, dt);
    const job = jobs[i];
    m.job = job ? { tile: { site: job.site, index: job.tile }, kind: job.kind, ...(job.ship && { ship: job.ship.id }) } : null;
    if (!job) return;
    if (job.ship) return repairShip(job.ship, m, dt);
    const b = job.t.building, field = JOB_FIELD[job.kind];
    (b.working ??= {})[job.kind] = m.name;
    b[field] = Math.max(0, b[field] - dt);
    if (b[field] < TIME_EPS) finishJob(job.t, job.kind, m, siteOf(outpost));
  });
  outpost.jobsWaiting = Math.max(0, jobs.length - crew.length);
}

function finishJob(t, kind, member, site) {
  const here = { site: state.sites.indexOf(site), tile: tileIndex(site, t) };
  const b = t.building, name = spec(b.type).name;
  b[JOB_FIELD[kind]] = 0;
  delete b.queued[kind];
  delete b.jobTotal[kind];
  if (b.working) delete b.working[kind];
  if (kind === "construct" && BUILDINGS[b.type].vehicle) {
    spawnVehicle(site, t);
    emit(`The ${name} is ready${member.arrival ? `, thanks to ${member.name}` : ""}. Click it to take it for a drive.`, "good", here);
  } else if (kind === "construct") emit(`The ${name} is finished${member.arrival ? `, thanks to ${member.name}` : ""}. Up and running.`, "good", here);
  else if (kind === "repair") emit(`${member.name} has the ${name} working again.`, "good", here);
  else if (kind === "clean") { b.dust = 0; emit("Solar Array's clean and back online. Shiny.", "good", here); }
  else if (kind === "reinforce") { b.reinforced = true; emit(`Regolith's piled over the ${name}. Mars dirt: now with radiation protection.`, "good", here); }
}

// Dust settles on Solar Arrays, faster in a storm. An array being cleaned
// collects none, and comes back with none.
function updateDust(outpost, dt) {
  const settle = (DUST_PER_SOL / SOL_SECONDS) * (hasEffect(siteOf(outpost), "dust") ? DUST_STORM_FACTOR : 1) * dt;
  for (const t of buildings(outpost)) {
    const b = t.building;
    if (!spec(b.type).solar || b.construct > 0 || beingWorked(b, "clean")) continue;
    b.dust = Math.min(DUST_MAX, b.dust + settle);
  }
}

// Share `supply` out tier by tier (SUPPLY_TIERS: critical, normal, low).
// Each tier gets as much of its demand as is left after the tiers before it,
// as a fraction from 0 to 1; buildings in the same tier share alike.
function allocate(supply, demand) {
  const share = {};
  let left = supply;
  for (const tier of SUPPLY_TIERS) {
    const d = demand[tier] || 0;
    share[tier] = d > 0 ? Math.min(1, left / d) : 1;
    left = Math.max(0, left - d);
  }
  return share;
}

const sumValues = (obj) => Object.values(obj).reduce((s, v) => s + v, 0);
const fullShare = () => Object.fromEntries(SUPPLY_TIERS.map((tier) => [tier, 1]));

// Compute every building's actual operating level and the net rates, for one outpost.
//
// Shortages are resolved in order: power, then water. Power is short when
// stored power is empty and consumers want more than is generated; water is
// short when stored water is empty and the crew and buildings want more than
// is produced. The crew drinks first and is never throttled. Each shortage is
// shared out by priority tier (allocate()), so a building's level is
//   (its tier's share of power) × (its tier's share of water)
// for whichever of the two it consumes. Water shares are fractions of the
// buildings' power-limited demand, so the product never draws more than there is.
function computeFlows(outpost) {
  const list = buildings(outpost);
  const prod = {}, cons = {};
  const add = (obj, k, v) => { obj[k] = (obj[k] || 0) + v; };
  const running = (t) => !offline(t.building) && t.building.priority !== "off";

  // Each building's heating and power demand, worked out once for this step.
  const outside = outsideTempK(localSolTime(siteOf(outpost)), climateOf(siteOf(outpost)));
  const heatingOf = new Map(list.map((t) => [t, heatingDemand(t, outside)]));
  const demandOf = (t) => (spec(t.building.type).consumes.power || 0) + heatingOf.get(t);

  // Power: producers have no inputs, and nothing throttles them.
  let pProd = 0;
  const pDemand = {};
  for (const t of list) {
    const b = spec(t.building.type);
    if (offline(t.building)) continue;
    pProd += (b.produces.power || 0) * outputMultiplier(outpost, t);
    const demand = demandOf(t);
    if (running(t) && demand > 0) add(pDemand, t.building.priority, demand);
  }
  // Rovers docked here and charging draw power by their own priority.
  const rovers = chargingAt(outpost);
  for (const v of rovers) add(pDemand, v.priority, ROVER.chargeRate);
  // A pad's pump, for each ship fuelling here, draws power as a normal consumer.
  const pumping = pumpingAt(outpost);
  for (const ship of pumping) add(pDemand, "normal", PUMP_POWER);
  const pTotal = sumValues(pDemand);
  const powerShare = outpost.resources.power <= 0.01 && pTotal > pProd ? allocate(pProd, pDemand) : fullShare();
  const powerLevelOf = new Map(list.map((t) => [t,
    !running(t) ? 0 : demandOf(t) > 0 ? powerShare[t.building.priority] : 1]));
  const powerLevel = (t) => powerLevelOf.get(t);

  // Water: extractors depend on power, and buildings want water only as fast
  // as their power lets them run. The crew drinks first.
  const crewWater = crewNeed(outpost, "water");
  let wProd = 0;
  const wDemand = {};
  for (const t of list) {
    const b = spec(t.building.type);
    const lv = powerLevel(t);
    wProd += (b.produces.water || 0) * outputMultiplier(outpost, t) * lv;
    if (b.consumes.water && lv > 0) add(wDemand, t.building.priority, b.consumes.water * lv);
  }
  const wTotal = sumValues(wDemand);
  const waterShare = sharedStock(outpost, "water") <= 0.01 && crewWater + wTotal > wProd
    ? allocate(Math.max(0, wProd - crewWater), wDemand) : fullShare();
  const level = (t) => {
    const lv = powerLevel(t);
    return spec(t.building.type).consumes.water && lv > 0 ? lv * waterShare[t.building.priority] : lv;
  };

  // Final flows.
  let crewCapacity = 0, shielding = 0, powerCapacity = outpost.baseCapacity;
  const tankCapacity = { methane: 0, lox: 0 };
  let tankCap = 0, tankCold = 0;   // tank capacity, and the share of it kept cold, for boil-off
  for (const t of list) {
    const b = spec(t.building.type);
    const lv = level(t);
    t.building.level = lv;
    for (const [k, v] of Object.entries(b.produces)) {
      // An Oxygen Plant switched to propellant sends its oxygen to the LOX store.
      const to = k === "oxygen" && t.building.output === "lox" ? "lox" : k;
      add(prod, to, v * (to === "lox" && k === "oxygen" ? MOXIE_LOX : 1) * outputMultiplier(outpost, t) * (k === "power" ? (offline(t.building) ? 0 : 1) : lv));
    }
    if (b.propellant && !(t.building.construct > 0)) {
      for (const k of PROPELLANT) tankCapacity[k] += b.propellant[k];
      tankCap += b.propellant.methane + b.propellant.lox;
      tankCold += (b.propellant.methane + b.propellant.lox) * lv;
    }
    for (const [k, v] of Object.entries(b.consumes)) if (k !== "power") add(cons, k, v * lv);
    if (lv > 0) add(cons, "power", (b.consumes.power || 0) * lv);
    // The heater runs on power alone, so it gets the building's power share
    // even if a water shortage has slowed the rest of the building.
    const heat = heatingOf.get(t) * powerLevel(t);
    t.building.heatDelivered = heat;
    if (heat > 0) add(cons, "power", heat);
    if (t.building.reinforced) shielding += REINFORCE.radiation; // passive, works even when damaged or off
    if (offline(t.building)) continue;
    crewCapacity += b.crew || 0;
    powerCapacity += b.storage || 0;
    shielding += (b.radiation || 0) * lv;
  }
  for (const v of state.vehicles) if (dockOf(v) === outpost) v.level = 0;
  for (const v of rovers) {
    v.level = powerShare[v.priority];
    add(cons, "power", ROVER.chargeRate * v.level);
  }
  for (const k of Object.keys(CREW_NEEDS)) add(cons, k, crewNeed(outpost, k));

  // Boil-off: propellant warms and boils away in proportion to the share of
  // the tanks that's lost its cooling.
  const warm = tankCap > 0 ? 1 - tankCold / tankCap : 1;
  for (const k of PROPELLANT) add(cons, k, BOILOFF_RATE * warm * (outpost.resources[k] || 0));
  // Pumping into ships: at the pump's power share, no faster than there's room
  // in the ship's tanks or propellant left after this step's other flows, in
  // the outpost's tanks and then aboard its docked rovers and ships, which
  // integrateStores() draws on once the tanks run dry (as for any store).
  const pumpLevel = pumpLevelOf(pumping, powerShare);
  for (const ship of state.ships) if (shipDock(ship) === outpost) ship.pumpRate = { methane: 0, lox: 0 };
  for (const ship of pumping) {
    const cap = SHIPS[ship.kind].tankCap;
    for (const k of PROPELLANT) {
      const left = sharedStock(outpost, k) / SIM_STEP + (prod[k] || 0) - (cons[k] || 0);
      const rate = Math.max(0, Math.min(PUMP[k] * pumpLevel, (cap[k] - ship.tanks[k]) / SIM_STEP, left));
      ship.pumpRate[k] = rate;
      add(cons, k, rate);
    }
    add(cons, "power", PUMP_POWER * pumpLevel);
  }

  // Overall fraction of demand met, for the HUD.
  const delivered = (share, demand, total) =>
    total > 0 ? SUPPLY_TIERS.reduce((s, tier) => s + share[tier] * (demand[tier] || 0), 0) / total : 1;
  const factor = { power: delivered(powerShare, pDemand, pTotal), water: delivered(waterShare, wDemand, wTotal) };

  const rates = {};
  for (const r of RESOURCES) rates[r.key] = (prod[r.key] || 0) - (cons[r.key] || 0);
  return {
    rates, prod, factor, crewCapacity, shielding, powerCapacity, tankCapacity,
    shares: { power: powerShare, water: waterShare },
    demand: { power: pDemand, water: wDemand },
  };
}

// Recompute an outpost's flows and keep what the HUD and the rest of the step read.
// An outpost's exposure, %: its site's baseline (thinner air lets more
// through), plus a flare, less its own shielding (computeFlows()).
function exposure(o, shielding) {
  const site = siteOf(o);
  return Math.max(0, Math.min(100, siteRadiation(site) + (hasEffect(site, "flare") ? FLARE_RADIATION : 0) - shielding));
}

function refreshFlows(outpost) {
  const flows = computeFlows(outpost);
  outpost.rates = flows.rates;
  outpost.efficiency = flows.factor.power;
  outpost.waterFactor = flows.factor.water;
  outpost.crewCapacity = flows.crewCapacity;
  outpost.powerCapacity = flows.powerCapacity;
  outpost.tankCapacity = flows.tankCapacity;
  outpost.supply = { shares: flows.shares, demand: flows.demand };
  return flows;
}

// An outpost's stores move on by their rates over one step, clamped at zero,
// and power at the battery capacity. Credits are global: see updateGame().
function integrateStores(outpost, dt) {
  const res = outpost.resources;
  for (const r of RESOURCES) {
    if (r.key === "credits") continue;
    let next = res[r.key] + outpost.rates[r.key] * dt;
    // Short of something: the rovers and ships docked here make it up.
    if (next < 0 && Object.hasOwn(MASS, r.key)) next += drawFromHolds(outpost, r.key, -next);
    res[r.key] = Math.max(0, next);
  }
  res.power = Math.min(outpost.powerCapacity, res.power);
  // Propellant beyond what the tanks hold fills the docked rovers' free hold,
  // lowest id first; what's left over is lost, vented, never stored.
  for (const k of PROPELLANT) {
    const over = res[k] - outpost.tankCapacity[k];
    if (over > 0) {
      res[k] = outpost.tankCapacity[k];
      overflowToRovers(outpost, k, over);
    }
  }
  pumpShips(outpost, dt);
}

// One fixed simulation step. The clock moves on by one whole step rather than
// summing a float, so sol boundaries land on the same step every run.
function updateGame() {
  if (state.over) return;
  const dt = SIM_STEP;

  const home = homeSite();
  const prevPhase = dayPhase(localSolTime(home));
  state.tick++;
  state.time = (clockSteps() + 1) * SIM_STEP;   // one step on from the clock, so a time a test sets holds
  const newSol = Math.floor(localSteps(home) / STEPS_PER_SOL) + 1;   // the mission's sol, at home
  const solStarted = newSol !== state.sol;
  if (solStarted) {
    state.sol = newSol;
    // Not on a deadline's sol: the mission ends this step, and not well.
    if (!(state.mission.failures || []).some((f) => f.type === "deadline" && newSol >= f.sol)) emit(`Sol ${newSol}. Still alive. Log entry complete.`, "good");
    if (state.mission.crewArrivals !== false && newSol >= state.nextArrivalSol) tryCrewArrival();
  }
  if (prevPhase !== dayPhase(localSolTime(home)) && dayPhase(localSolTime(home)) === "🌑 Night") emitLine("night");

  updateEvents(dt);
  updateShips();   // ships arrive and land (js/flight.js)

  // Each outpost, phase by phase, in index order.
  const outposts = liveOutposts();   // a merged outpost never acts again
  for (const o of outposts) updateDust(o, dt);   // before work, so an array cleaned this step ends it clean
  for (const o of outposts) updateWork(o, dt);
  const flowsOf = outposts.map((o) => refreshFlows(o));
  for (const o of outposts) updateTemperatures(o, dt);
  for (const o of outposts) integrateStores(o, dt);
  for (const o of outposts) analyseSamples(o, dt);   // Labs turn samples into credits (js/vehicles.js)
  updateVehicles(dt);   // after the flows, which set each docked rover's share of power
  updateShipCrew(dt);   // crew aboard ships live off their cargo (js/flight.js)

  // Credits: one purse, fed by every outpost's Labs.
  let creditRate = 0, creditsMade = 0;
  outposts.forEach((o, i) => {
    creditRate += o.rates.credits;
    creditsMade += flowsOf[i].prod.credits || 0;
  });
  state.credits = Math.max(0, state.credits + creditRate * dt);
  state.creditsEarned += creditsMade * dt;

  // Radiation, per outpost: its site's baseline (thinner air lets more
  // through), plus a flare, which reaches every site day or night, less the
  // outpost's own shielding.
  outposts.forEach((o, i) => { o.radiation = exposure(o, flowsOf[i].shielding); });
  // And in each rover, behind its cabin's walls.
  for (const v of state.vehicles) {
    if (!onMap(v)) continue;
    const site = vehicleSite(v);
    v.radiation = Math.max(0, Math.min(100,
      siteRadiation(site) + (hasEffect(site, "flare") ? FLARE_RADIATION : 0) - ROVER.shielding));
  }

  // Crew health, per outpost. A need hurts only when the outpost's stock is
  // empty and its production can't cover the crew there. Each cause is
  // tallied for the debrief. An outpost with no crew harms nobody.
  const stats = state.stats;
  const dmgAt = new Map(), bedsAt = new Map();   // by outpost id
  outposts.forEach((o, i) => {
    if (!crewAt(o).length) return;
    const flows = flowsOf[i], res = o.resources;
    const harm = {};
    for (const k of ["water", "food", "oxygen"]) {
      if (sharedStock(o, k) <= 0 && (flows.prod[k] || 0) < crewNeed(o, k)) {
        harm[k] = k === "oxygen" ? 4 : 2;
        if (stats.firstEmpty[k] === undefined) stats.firstEmpty[k] = state.time;
      }
    }
    if (o.radiation > 50) harm.radiation = (o.radiation - 50) * 0.08;
    dmgAt.set(o.id, Object.values(harm).reduce((s, v) => s + v, 0));
    for (const [k, v] of Object.entries(harm)) stats.damage[k] += v * dt;
    bedsAt.set(o.id, assignBeds(o));
  });
  // Crew aboard a rover live off its cargo: an empty store hurts them at once.
  const dmgIn = new Map();   // by vehicle id
  for (const v of state.vehicles) {
    if (!crewIn(v).length) continue;
    const harm = {};
    for (const k of ["water", "food", "oxygen"]) {
      if ((v.cargo[k] || 0) <= 0) {
        harm[k] = k === "oxygen" ? 4 : 2;
        if (stats.firstEmpty[k] === undefined) stats.firstEmpty[k] = state.time;
      }
    }
    if (v.radiation > 50) harm.radiation = (v.radiation - 50) * 0.08;
    dmgIn.set(v.id, Object.values(harm).reduce((s, v2) => s + v2, 0));
    for (const [k, x] of Object.entries(harm)) stats.damage[k] += x * dt;
  }
  // And aboard a ship, the same way (js/flight.js).
  const dmgShip = new Map();   // by ship id
  for (const ship of state.ships) {
    if (!crewAboardShip(ship).length) continue;
    const harm = {};
    for (const k of ["water", "food", "oxygen"]) {
      if ((ship.cargo[k] || 0) <= 0) {
        harm[k] = k === "oxygen" ? 4 : 2;
        if (stats.firstEmpty[k] === undefined) stats.firstEmpty[k] = state.time;
      }
    }
    if (ship.radiation > 50) harm.radiation = (ship.radiation - 50) * 0.08;
    dmgShip.set(ship.id, Object.values(harm).reduce((s, x) => s + x, 0));
    for (const [k, x] of Object.entries(harm)) stats.damage[k] += x * dt;
  }

  // The crew at an outpost share its air and stores, so its harm hits each of
  // them alike. Dose builds up for everyone and never heals; it lowers each
  // member's maximum health, and recovery stops there.
  // A cold Habitat hurts only the crew sleeping in it.
  let worstCold = 0, worstOutside = 0;
  for (const m of state.crewMembers) {
    if (m.location.kind === "ship") {   // aboard a ship: heated, with a bunk each
      const ship = state.ships[m.location.ship];
      m.dose += ((ship.radiation || 0) / 100) * dt;
      m.bed = null;
      const harmed = dmgShip.get(ship.id) || 0;
      if (harmed > 0) m.health -= harmed * dt;
      else m.health += 0.5 * dt;
      m.health = Math.min(m.health, maxHealth(m));
      continue;
    }
    if (m.location.kind === "vehicle") {   // aboard a rover: its cabin is their bed
      const v = state.vehicles[m.location.vehicle];
      m.dose += (v.radiation / 100) * dt;
      m.bed = null;
      const cold = v.tempK < COLD_K ? COLD_HARM * (COLD_K - v.tempK) : 0;
      worstCold = Math.max(worstCold, cold);
      const harmed = dmgIn.get(v.id) + cold;
      if (harmed > 0) m.health -= harmed * dt;
      else m.health += 0.5 * dt;
      m.health = Math.min(m.health, maxHealth(m));
      continue;
    }
    const o = outpostById(m.location.outpost);
    m.dose += (o.radiation / 100) * dt;
    const place = bedsAt.get(o.id).get(m);
    const bed = place && place.tile;   // a Habitat; a ship or a docked rover is heated
    const dmg = dmgAt.get(o.id);
    m.bed = bed ? tileId(siteOf(o), bed) : null;
    const cold = bed && bed.building.tempK < COLD_K ? COLD_HARM * (COLD_K - bed.building.tempK) : 0;
    worstCold = Math.max(worstCold, cold);
    // No bed at all: a night outside in a suit.
    const outside = !place && daylight(localSolTime(siteOf(o))) === 0 ? SLEEP_OUT_HARM : 0;
    if (outside) {
      worstOutside = Math.max(worstOutside, outside);
      emitLine("sleepOut", 60, o.tiles.length ? { site: o.site, tile: o.tiles[0] } : null);
    }
    const harmed = dmg + cold + outside;
    if (harmed > 0) m.health -= harmed * dt;
    else m.health += 0.5 * dt;
    m.health = Math.min(m.health, maxHealth(m));
  }
  if (worstCold > 0) {
    stats.damage.cold += worstCold * dt;
    if (stats.firstEmpty.cold === undefined) stats.firstEmpty.cold = state.time;
  }
  if (worstOutside > 0) {
    stats.damage.outside += worstOutside * dt;
    if (stats.firstEmpty.outside === undefined) stats.firstEmpty.outside = state.time;
  }
  updateCareerLimits();

  checkWarnings();
  checkEnd();

  // A replay checkpoint as each sol starts, and when the mission ends: a hash
  // of the state, which playback compares (js/commands.js).
  if (solStarted || state.over) state.checkpoints.push({ tick: state.tick, hash: stateHash() });
}

// Crew who reach the career dose limit go home. If it's Watney, the mission
// is over.
// With deliveries by pad (step 23), they retire instead: they stop working,
// and go home only when a ship flies them up to the station (js/flight.js).
function updateCareerLimits() {
  for (const m of [...state.crewMembers]) {
    if (m.dose < DOSE_LIMIT || m.retired) continue;
    if (m === state.crewMembers[0]) {
      state.stats.left.push({ name: m.name, time: state.time });
      return finish("lose", "dose");
    }
    if (state.mission.deliveries === "pad") {
      m.retired = true;
      emit(`${m.name} has reached the career radiation dose limit and stops work. Fly them up to the station to send them home.`, "bad");
      continue;
    }
    state.stats.left.push({ name: m.name, time: state.time });
    removeCrewMember(m);
    emit(`${m.name} has reached the career radiation dose limit and is heading home. Crew is now ${state.crew}.`, "bad");
  }
}

// ---------- Objectives and failures ----------

// Current value of an objective, and whether it holds.
const OBJECTIVE_TYPES = {
  sol:       { value: () => state.sol,                         met: (o, v) => v >= o.value },
  credits:   { value: () => state.creditsEarned,               met: (o, v) => v >= o.value },
  crew:      { value: () => state.crew,                        met: (o, v) => v >= o.value },
  stock:     { value: (o) => stock(homeOutpost(), o.resource), met: (o, v) => v >= o.value },
  radiation: { value: () => homeOutpost().radiation,           met: (o, v) => v <= o.value },
  // Chapter 2. `discover`: a feature found ({ at: its centre }) or a point of
  // interest reached ({ poi: id }), on the home site or `site`.
  discover:  { value: (o) => (discovered(o) ? 1 : 0),          met: (o, v) => v >= 1 },
  // Every crew member back at the home outpost.
  crewHome:  { value: () => crewAt(homeOutpost()).length,       met: (o, v) => state.crew > 0 && v >= state.crew },
  // Outposts standing, with crew in them if `crewed`.
  outposts:  { value: (o) => liveOutposts().filter((x) => !o.crewed || crewAt(x).length).length, met: (o, v) => v >= o.value },
  // Units unloaded from rovers that drove there with nobody aboard.
  delivered: { value: () => state.stats.delivered,             met: (o, v) => v >= o.value },
  // Chapter 3 (step 25). Units unloaded from ships into outposts.
  unloaded:  { value: () => state.stats.unloaded,              met: (o, v) => v >= o.value },
  // A landed ship at home with the propellant for the climb to the station.
  fuelled:   { value: () => (state.ships.some((sh) => sh.status === "landed" && sh.site === state.sites.indexOf(homeSite()) && hasClimbPropellant(sh)) ? 1 : 0),
               met: (o, v) => v >= 1 },
  // A finished Landing Pad at a site.
  padAt:     { value: (o) => padsAt(o.site),                   met: (o, v) => v >= 1 },
  // Retired crew flown up to the station, and home.
  flownHome: { value: () => state.stats.flownHome,             met: (o, v) => v >= o.value },
  // Samples sold at the station, and from how many sites.
  samples:   { value: () => state.stats.samplesSold,           met: (o, v) => v >= o.value && state.stats.sampleSites.length >= (o.sites || 1) },
};

// Whether a ship's tanks hold the propellant for the climb to the station,
// for what's aboard now (whatever else might stop it lifting off).
function hasClimbPropellant(ship) {
  const need = orbitPlan({ ...ship, status: "landed", fuelling: false }).need;
  return !!need && ship.tanks.methane >= need.methane - 1e-9 && ship.tanks.lox >= need.lox - 1e-9;
}

// Finished Landing Pads at a site, by its key.
function padsAt(key) {
  const i = state.sites.findIndex((s) => s.id === key);
  return liveOutposts().filter((o) => o.site === i)
    .reduce((n, o) => n + buildings(o).filter((t) => t.building.type === "pad" && !(t.building.construct > 0)).length, 0);
}

// Whether a `discover` objective's feature or point of interest has been found.
function discovered(o) {
  const site = o.site ? state.sites.find((s) => s.id === o.site) : homeSite();
  if (!site) return false;
  if (o.poi) return site.visited.includes(o.poi);
  const i = site.features.findIndex((f) => f.centre[0] === o.at[0] && f.centre[1] === o.at[1]);
  return i >= 0 && site.found.includes(`feature:${i}`);
}

function objectiveValue(o) {
  return OBJECTIVE_TYPES[o.type].value(o);
}

function objectiveMet(o) {
  return OBJECTIVE_TYPES[o.type].met(o, objectiveValue(o));
}

function objectivesMet() {
  return state.mission.objectives.every(objectiveMet);
}

// Death first, then a win, then the mission's own failure conditions.
function checkEnd() {
  if (state.over) return;   // already ended this step, by a dose limit
  const dead = state.crewMembers.find((m) => m.health <= 0);
  if (dead) {
    dead.health = 0;
    state.stats.lost = { name: dead.name, time: state.time };
    return finish("lose", "health");
  }
  if (objectivesMet()) return finish("win", "objectives");
  for (const f of state.mission.failures) {
    if (f.type === "blackout" && homeOutpost().resources.power <= 0.01) return finish("lose", "blackout");
    if (f.type === "deadline" && state.sol >= f.sol) return finish("lose", "deadline");
    if (f.type === "stockBelow" && stock(homeOutpost(), f.resource) < f.value) return finish("lose", "stockBelow");
    if (f.type === "dose") {
      const over = state.crewMembers.find((m) => m.dose > f.value * DOSE_LIMIT);
      if (over) {
        state.stats.overdosed = { name: over.name, time: state.time, share: f.value };
        return finish("lose", "dosecap");
      }
    }
  }
}

// End the mission. The frame loop sees state.over and shows the end screen.
function finish(result, cause) {
  state.over = result;
  state.endCause = cause;
}

// Why a new crew member can't live at an outpost right now, or null if they can.
function outpostArrivalBlocker(outpost) {
  // Crew out in a rover still have a bed at home to come back to.
  const roving = outpost === homeOutpost() ? state.crewMembers.filter((m) => m.location.kind === "vehicle").length : 0;
  if (crewAt(outpost).length + roving >= outpost.crewCapacity) return "no free bed. Build another Habitat";
  const low = ["water", "food", "oxygen"].filter((k) => resourceStatus(outpost, k) !== "good");
  if (low.length) return `${low.map((k) => RESOURCES.find((r) => r.key === k).name.toLowerCase()).join(" and ")} supplies are too low`;
  return null;
}

// Why a new crew member can't land right now, or null if they can: at the
// home outpost, or with deliveries by pad, at an outpost with a free pad and
// a working Control Center (js/flight.js), home first.
function arrivalBlocker() {
  if (state.mission.deliveries !== "pad") return outpostArrivalBlocker(homeOutpost());
  const outposts = landingOutposts();
  if (!outposts.length) return "no free Landing Pad with a working Control Center";
  const reasons = outposts.map(outpostArrivalBlocker);
  return reasons.includes(null) ? null : reasons[0];
}

// Checked at the start of each sol once an arrival is due; retries next sol if blocked.
function tryCrewArrival() {
  const blocker = arrivalBlocker();
  if (blocker) {
    emit(`NASA postponed the next crew landing: ${blocker}. They'll try again next sol.`, "bad");
    state.nextArrivalSol = state.sol + 1;
    return;
  }
  state.nextArrivalSol = state.sol + (state.mission.crewArrivalSols || CREW_ARRIVAL_SOLS);
  if (state.mission.deliveries === "pad") {
    scheduleDelivery({ crew: 1, label: "crew ship" }, CREW_TRANSIT);
    return;
  }
  const { name } = addCrewMember(homeOutpost());
  emit(`${name} just landed! Crew is now ${state.crew}. More science, but more mouths to feed.`, "good");
}

// Seconds until an outpost runs out of a resource (Infinity if not falling).
function timeLeft(outpost, key) {
  const rate = outpost.rates[key] || 0;
  return rate < -0.001 ? sharedStock(outpost, key) / -rate : Infinity;
}

// "good" | "warn" | "crit"
function resourceStatus(outpost, key) {
  if (key === "materials" || key === "credits" || PROPELLANT.includes(key)) return "good";
  if (sharedStock(outpost, key) <= 0.01 && (outpost.rates[key] || 0) < 0.001) return "crit";
  const tl = timeLeft(outpost, key);
  if (tl < 20) return "crit";
  if (tl < 60) return "warn";
  return "good";
}

// Watney's warnings, for every outpost in index order. Each line has its own
// cooldown, so two outposts short of the same thing raise it once.
function checkWarnings() {
  // An outpost with nobody there, such as one just founded, raises nothing.
  const outposts = liveOutposts().filter((o) => crewAt(o).length);
  for (const o of outposts) {
    // Where it's short, so the message can name it with several outposts.
    const where = o.tiles.length ? { site: o.site, tile: o.tiles[0] } : null;
    if (resourceStatus(o, "power") !== "good") emitLine(o.resources.power <= 0.01 ? "noPower" : "lowPower", 45, where);
    if (resourceStatus(o, "water") !== "good") emitLine("lowWater", 45, where);
    if (resourceStatus(o, "food") !== "good") emitLine("lowFood", 45, where);
    if (resourceStatus(o, "oxygen") !== "good") emitLine("lowOxygen", 45, where);
  }
  if (outposts.some((o) => o.radiation > 50)) emitLine("highRadiation");
  if (lowestHealth() < 40) emitLine("lowHealth");
  for (const o of outposts) {
    const heated = buildings(o).filter((t) => t.building.tempK !== undefined);
    if (heated.some((t) => t.building.type === "greenhouse" && t.building.tempK < FROST_K + 3)) emitLine("frost", 60);
    if (heated.some((t) => t.building.type === "habitat" && t.building.tempK < COLD_K &&
        state.crewMembers.some((m) => sameTile(m.bed, tileId(siteOf(o), t))))) emitLine("cold", 60);
  }
  if (state.crewMembers.some((m) => m.dose >= DOSE_WARNING * DOSE_LIMIT)) emitLine("highDose", 120);
  // Crew out in a rover: supplies for less than 20 s, or a flat battery and a cold cabin.
  for (const v of state.vehicles) {
    const crew = crewIn(v).length;
    if (!crew) continue;
    if (["water", "food", "oxygen"].some((k) => (v.cargo[k] || 0) < CREW_NEEDS[k] * crew * difficulty().needs * 20)) emitLine("roverLow", 60);
    if (v.tempK < COLD_K) emitLine("roverCold", 60);
  }
}
