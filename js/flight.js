// Ships and deliveries (plan.md § Ships, § Deliveries; step 20). A ship is an
// entity, not a building: it comes down on a Landing Pad and stays there until
// it flies (steps 22-23).
//
//   state.ships[id] = {
//     id, kind,              // SHIPS[kind] in js/data.js
//     site, pad,             // a site index and its pad's tile index: the pad it's
//                            // bound for (inbound), or on (landed); pad null in orbit
//     cargo,                 // resource → units aboard (MASS weighs them)
//     crew,                  // how many crew are coming with it: they step out on landing
//     credits,               // funding it brings, paid on landing
//     tanks,                 // { methane, lox }: its propellant, filled by its pad's pump
//     fuelling,              // the pump is on (step 21)
//     pumpRate,              // { methane, lox } a second it's being filled at this step (computeFlows())
//     status,                // "inbound" | "orbit" | "landed" | "hop" | "gone"
//     eta,                   // the tick it arrives (inbound) or gives up (orbit)
//     landedAt,              // the tick it landed, for the landing animation
//     label,                 // what it is, for messages: "supply ship", "crew ship"
//     rovers,                // ids of the rovers in its hold (step 22)
//     from,                  // the site a hop left, while it flies and once it's down
//     damage,                // seconds of repair work left after a hard landing, 0 if none
//   }
//
// Crew aboard a ship (step 22) have the location { kind: "ship", ship: id }:
// they live off its cargo, as in a rover. A rover in its hold has `aboard` set
// to the ship's id, and no site or tile until it's driven off.
//
// Ships are never removed, so a ship's id is its index. A pad's state is never
// stored: shipOn() works it out (empty, a ship bound for it, a ship on it).
//
// A landed ship is docked at its pad's outpost, as a rover is (D6): its hold
// counts as the outpost's stores (holdsAt() in js/vehicles.js), and cargo
// moves in and out of it instantly, with crew at the outpost. Landings need a
// working Control Center at the pad's outpost.

// The ship on a pad, or bound for it, or null.
function shipOn(site, t) {
  const s = state.sites.indexOf(site), i = tileIndex(site, t);
  return state.ships.find((sh) => sh.site === s && sh.pad === i && ["landed", "inbound", "hop", "station"].includes(sh.status)) || null;
}

// Whether an outpost can bring ships down: a finished Control Center there,
// with power to run it.
function landingControl(outpost) {
  if (!outpost) return false;   // a pioneer ship, landed beside no outpost yet
  return buildings(outpost).some((t) => t.building.type === "control" && !(t.building.construct > 0) &&
    !(t.building.disabled > 0) && (t.building.level || 0) > 0);
}

// An outpost's finished pads with nothing on them or bound for them, in tile
// order. A rover parked on a pad keeps it from being chosen.
function freePads(outpost) {
  const site = siteOf(outpost);
  return buildings(outpost).filter((t) => BUILDINGS[t.building.type].pad && !(t.building.construct > 0) && !shipOn(site, t) &&
    !vehicleOn(site, t));
}

// The outposts a ship could land at now: a free pad and a working Control
// Center. Home first, then the rest by index.
function landingOutposts() {
  const home = homeOutpost();
  const list = liveOutposts().filter((o) => freePads(o).length && landingControl(o));
  return list.sort((a, b) => (a === home ? -1 : b === home ? 1 : a.id - b.id));
}

// The pad a ship would come down on: for crew, at an outpost they can live
// at (outpostArrivalBlocker() in js/simulation.js); for cargo, anywhere.
function landingPad(crew) {
  const outpost = landingOutposts().find((o) => !crew || !outpostArrivalBlocker(o));
  return outpost ? { outpost, tile: freePads(outpost)[0] } : null;
}

// A ship on its way: it reserves a free pad if there is one, and lands in
// `transit` game seconds. With none free it comes anyway, and looks again
// when it arrives.
function scheduleDelivery({ cargo = {}, crew = 0, credits = 0, kits = {}, label = "supply ship" }, transit) {
  const pad = landingPad(crew > 0);
  const home = homeOutpost();
  const ship = {
    id: state.ships.length, kind: "cargo",
    site: pad ? pad.outpost.site : home.site,
    pad: pad ? tileIndex(siteOf(pad.outpost), pad.tile) : null,
    cargo: { ...cargo }, crew, credits, kits: { ...kits }, samples: {},
    tanks: { methane: 0, lox: 0 },
    fuelling: false,
    pumpRate: { methane: 0, lox: 0 },
    status: "inbound",
    eta: state.tick + Math.round(transit / SIM_STEP),
    landedAt: null,
    label,
    rovers: [],
    from: null,
    pioneer: false,        // on bare ground after a pioneer landing, until it flies
    damage: 0,
  };
  state.ships.push(ship);
  const where = pad ? ` It's bound for a pad at ${pad.outpost.name}.` : " There's no free Landing Pad for it yet.";
  emit(`A ${label} is on its way: it lands in ${Math.round(transit)} s.${where}`, pad ? "good" : "bad",
    pad ? { site: ship.site, tile: ship.pad } : null);
  return ship;
}

// Whether a ship may still land on the pad it reserved: still a finished pad,
// with nothing else on it, at an outpost with a working Control Center.
function reservedPadReady(ship) {
  if (ship.pad === null) return null;
  const site = state.sites[ship.site], t = site.tiles[ship.pad];
  if (!t.building || !BUILDINGS[t.building.type].pad || t.building.construct > 0) return null;
  const outpost = outpostOf(site, t);
  if (!outpost || !landingControl(outpost)) return null;
  if (state.ships.some((sh) => sh !== ship && sh.status === "landed" && sh.site === ship.site && sh.pad === ship.pad)) return null;
  if (vehicleOn(site, t)) return null;   // a rover in the way: it holds in orbit until the pad is clear
  return { outpost, tile: t };
}

// Each step: inbound ships arrive, and ships holding in orbit try again until
// they give up.
function updateShips() {
  updateRelay();
  for (const ship of state.ships) {
    if (ship.status === "hop") {
      if (state.tick >= ship.eta) arriveFromHop(ship);
      continue;
    }
    if (ship.status === "station") {
      if (state.tick >= ship.eta) backFromStation(ship);
      continue;
    }
    if (ship.status !== "inbound" && ship.status !== "orbit") continue;
    if (state.tick < ship.eta && ship.status === "inbound") continue;
    // Its own pad first, then any free one (for crew, where they can live).
    if (ship.status === "inbound") ship.pad = reservedPadReady(ship) ? ship.pad : null;
    const pad = reservedPadReady(ship) || landingPad(ship.crew > 0) || (ship.crew > 0 ? landingPad(false) : null);
    if (pad) land(ship, pad);
    else if (ship.status === "inbound") {
      ship.status = "orbit";
      ship.pad = null;
      ship.eta = state.tick + HOLD_SOLS * STEPS_PER_SOL;
      emit(`The ${ship.label} can't land: there's no free Landing Pad with a working Control Center. It'll hold in orbit for ${HOLD_SOLS === 1 ? "a sol" : `${HOLD_SOLS} sols`}.`, "bad");
    } else if (state.tick >= ship.eta) {
      ship.status = "gone";
      const lost = ship.crew ? `, and its crew with it` : "";
      emit(`The ${ship.label} gave up waiting for a free pad and went home with its cargo${lost}.`, "bad");
    }
  }
}

function land(ship, { outpost, tile }) {
  const site = siteOf(outpost);
  ship.status = "landed";
  ship.site = outpost.site;
  ship.pad = tileIndex(site, tile);
  ship.landedAt = state.tick;
  const cap = SHIPS[ship.kind].tankCap;
  ship.tanks = { methane: cap.methane * ARRIVAL_PROPELLANT, lox: cap.lox * ARRIVAL_PROPELLANT };
  state.credits += ship.credits;   // funding from Earth, not science: creditsEarned doesn't count it
  const names = [];
  for (let i = 0; i < ship.crew; i++) names.push(addCrewMember(outpost).name);
  // Kits go into the outpost at once: they're parts to build with, not stores.
  for (const [k, n] of Object.entries(ship.kits || {})) outpost.kits[k] = (outpost.kits[k] || 0) + n;
  const kitText = Object.entries(ship.kits || {}).map(([k, n]) => `${n} ${BUILDINGS[k].name} kit${n > 1 ? "s" : ""}`);
  ship.kits = {};
  const aboard = Object.entries(ship.cargo).filter(([, n]) => n > 0).map(([k, n]) => `${Math.round(n)} ${k}`);
  const parts = [...aboard, ...kitText, ...(ship.credits ? [`+${ship.credits} credits`] : [])];
  const crewText = names.length ? ` ${names.join(" and ")} stepped out. Crew is now ${state.crew}.` : "";
  emit(`The ${ship.label} touched down at ${outpost.name}.${parts.length ? ` Aboard: ${parts.join(", ")}.` : ""}${crewText}`,
    "good", { site: ship.site, tile: ship.pad, pulse: true });
}

// The outpost a landed ship is docked at: its pad's. A ship on bare ground,
// after a pioneer landing, docks as a rover does: at the outpost of a
// building beside it, the lowest id if there are several.
function shipDock(ship) {
  if (!ship || ship.status !== "landed") return null;
  const site = state.sites[ship.site], t = site.tiles[ship.pad];
  if (t.building) return outpostOf(site, t);
  let dock = null;
  for (const n of neighbors(site, t)) {
    const o = n.building && outpostOf(site, n);
    if (o && (!dock || o.id < dock.id)) dock = o;
  }
  return dock;
}

// The ships landed at an outpost, by id.
function shipsAt(outpost) {
  return state.ships.filter((sh) => sh.status === "landed" && shipDock(sh) === outpost);
}

const shipCargoMass = (ship) => Object.entries(ship.cargo).reduce((s, [k, n]) => s + n * MASS[k], 0) + samplesCount(ship.samples) * SAMPLE.mass;
// The hold carries cargo and rovers, each rover at its own mass plus its cargo.
const roversMass = (ship) => (ship.rovers || []).reduce((n, id) => n + ROVER.mass + cargoMass(state.vehicles[id]), 0);
const shipHoldFree = (ship) => SHIPS[ship.kind].hold - shipCargoMass(ship) - roversMass(ship);
const shipName = (ship) => `${SHIPS[ship.kind].name} ${ship.id + 1}`;

// Moving cargo between a landed ship and its pad's outpost: instant, like a
// rover's (D6). Ships have no Robotic upgrade: crew at the outpost do it
// (presenceBlocker() in js/commands.js).
function shipCargoBlocker(ship, kind, resource, amount) {
  if (!ship) return "No such ship";
  if (ship.status !== "landed") return "It hasn't landed";
  if (resource === "samples") return samplesMoveBlocker(ship, kind, shipDock(ship), shipHoldFree(ship), false);
  if (!Object.hasOwn(MASS, resource)) return "A ship can't carry that";
  if (!(typeof amount === "number" && Number.isFinite(amount) && amount > 0)) return "Nothing to move";
  const dock = shipDock(ship);
  if (!dock) return ship.pioneer && !state.sites[ship.site].tiles[ship.pad].building
    ? "There's no outpost here yet: build a Control Center beside the ship" : "Its pad isn't part of an outpost";
  if (kind === "load") {
    const free = shipHoldFree(ship);
    if (amount * MASS[resource] > free + 1e-9) return `Hold full: there's room for ${Math.max(0, Math.floor(free / MASS[resource] + 1e-9))} more`;
    if (dock.resources[resource] < amount - 1e-9) return "The outpost hasn't got that much";
  } else if ((ship.cargo[resource] || 0) < amount - 1e-9) {
    return "There isn't that much aboard";
  } else {
    const room = propellantRoomBlocker(dock, resource, amount);
    if (room) return room;
  }
  return null;
}

function moveShipCargo(ship, kind, resource, amount) {
  if (shipCargoBlocker(ship, kind, resource, amount)) return false;
  const dock = shipDock(ship);
  if (resource === "samples") {
    if (kind === "load") moveAllSamples(dock, ship);
    else moveAllSamples(ship, dock);
    return true;
  }
  if (kind === "load") {
    dock.resources[resource] -= amount;
    ship.cargo[resource] = (ship.cargo[resource] || 0) + amount;
    state.stats.unloaded -= amount;   // net: loading it back and unloading it again lands nothing new
  } else {
    ship.cargo[resource] -= amount;
    dock.resources[resource] += amount;
    state.stats.unloaded += amount;
  }
  return true;
}

// Why a pad can't be demolished or cancelled because of a ship, or null.
function padShipBlocker(site, t) {
  const ship = t && t.building && BUILDINGS[t.building.type].pad ? shipOn(site, t) : null;
  if (!ship) return null;
  return ship.status === "landed" ? "A ship is standing on this pad"
    : ship.status === "station" ? "It's kept for a ship at the station, which lands back here"
    : "A ship is coming down on this pad";
}

// Why a Control Center can't be switched off or taken down: a ship is on its
// way to one of its outpost's pads, and it's the outpost's only working one,
// so the ship couldn't land. A power cut can still stop it; this keeps the
// player from doing it by hand.
function controlNeededBlocker(site, t) {
  if (!t || !t.building || t.building.type !== "control") return null;
  const outpost = outpostOf(site, t);
  if (!outpost) return null;
  const others = buildings(outpost).some((x) => x !== t && x.building.type === "control" && !(x.building.construct > 0) &&
    !(x.building.disabled > 0) && (x.building.level || 0) > 0 && x.building.priority !== "off");
  if (others) return null;
  const s = state.sites.indexOf(site);
  const bound = state.ships.some((sh) => ["inbound", "hop"].includes(sh.status) && sh.site === s && sh.pad !== null &&
    outpostOf(site, site.tiles[sh.pad]) === outpost);
  return bound ? "A ship is on its way to this outpost's pad: keep its Control Center working" : null;
}

// ---------- Propellant (step 21) ----------

// Why propellant can't go into an outpost's stores: its tanks would overflow.
function propellantRoomBlocker(outpost, resource, amount) {
  if (!PROPELLANT.includes(resource)) return null;
  const cap = outpost.tankCapacity[resource];
  if (cap <= 0) return "No Propellant Tank here to keep it in";
  if (outpost.resources[resource] + amount > cap + 1e-9) return `The Propellant Tanks are full: room for ${Math.max(0, Math.floor(cap - outpost.resources[resource]))} more`;
  return null;
}

// The ships whose pumps are on at an outpost, by id. A pump needs a working
// Control Center, and stops once the ship's tanks are full.
function pumpingAt(outpost) {
  if (!landingControl(outpost)) return [];
  return shipsAt(outpost).filter((ship) => ship.fuelling &&
    PROPELLANT.some((k) => ship.tanks[k] < SHIPS[ship.kind].tankCap[k] - 1e-9));
}

// The share of power the pumps get: a normal consumer's, in a shortage.
const pumpLevelOf = (pumping, powerShare) => (pumping.length ? powerShare.normal : 0);

// After the outpost's stores have moved on, the pumps move what they drew
// into the ships' tanks: the same amount, so propellant is conserved.
function pumpShips(outpost, dt) {
  for (const ship of shipsAt(outpost)) {
    if (!ship.pumpRate) continue;
    const cap = SHIPS[ship.kind].tankCap;
    for (const k of PROPELLANT) ship.tanks[k] = Math.min(cap[k], ship.tanks[k] + ship.pumpRate[k] * dt);
  }
}

function fuelBlocker(ship, on) {
  if (!ship) return "No such ship";
  if (typeof on !== "boolean") return "On or off?";
  if (ship.status !== "landed") return "It hasn't landed";
  if (on && !landingControl(shipDock(ship))) return "The pumps need a working Control Center";
  return null;
}

function setFuelling(ship, on) {
  if (fuelBlocker(ship, on)) return false;
  ship.fuelling = on;
  return true;
}

// An Oxygen Plant's output: breathing oxygen, or LOX for propellant (D8).
function outputBlocker(site, t, to) {
  if (!t || !t.building) return "No building";
  const outputs = BUILDINGS[t.building.type].outputs;
  if (!outputs) return "It has only one output";
  if (!outputs.includes(to)) return "It can't make that";
  if (to === "lox" && !buildingUnlocked("tank")) return "Not available in this mission";
  if ((t.building.output || outputs[0]) === to) return "Already set";
  return null;
}

function setOutput(site, t, to) {
  if (outputBlocker(site, t, to)) return false;
  if (to === BUILDINGS[t.building.type].outputs[0]) delete t.building.output;
  else t.building.output = to;
  return true;
}

// ---------- Flight maths (step 22) ----------
// Kilometres and seconds throughout; deterministic (js/detmath.js).

// The angle between two points on Mars, at its centre, from the distance
// along the surface between them.
const hopAngle = (distKm) => distKm / MARS_RADIUS_KM;

// The minimum-energy ballistic launch speed for a hop of `distKm`, in km/s:
// v² = (μ/R) · 2 sin(ψ/2) / (1 + sin(ψ/2)), with ψ the angle at the centre.
// At ψ = π (halfway round) it's the circular speed at the surface, √(μ/R).
function hopLaunchSpeed(distKm) {
  const s = detSin(hopAngle(distKm) / 2);
  return Math.sqrt((MARS_MU / MARS_RADIUS_KM) * ((2 * s) / (1 + s)));
}

// A hop's Δv: the launch speed, the ascent's gravity and drag losses, and the
// engines' share of the landing (the air slows the ship to LANDING_DV first).
function hopDeltaV(distKm) {
  const v = hopLaunchSpeed(distKm);
  return v + ASCENT_LOSSES + Math.min(v, LANDING_DV);
}

// A hop's real flight time, in seconds, along its minimum-energy ellipse:
// launched at the angle (π − ψ)/4 above the horizontal, it climbs to apoapsis
// and falls back symmetrically. With Q = v²R/μ, the ellipse has semi-major
// axis a = R/(2 − Q) and eccentricity e = √(1 − Q(2 − Q)cos²γ), and the launch
// point's eccentric anomaly E has cos E = (Q − 1)/e, so the time is
// 2 √(a³/μ) · (π − (E − e sin E)).
function hopFlightSeconds(distKm) {
  const psi = hopAngle(distKm), R = MARS_RADIUS_KM;
  const v = hopLaunchSpeed(distKm);
  const Q = (v * v * R) / MARS_MU;
  const a = R / (2 - Q);
  const cosGamma = detCos((Math.PI - psi) / 4);
  const e = Math.sqrt(Math.max(0, 1 - Q * (2 - Q) * cosGamma * cosGamma));
  const n = Math.sqrt((a * a * a) / MARS_MU);
  if (e < 1e-9) return Math.PI * n;   // halfway round: half a circular orbit
  const cosE = Math.max(-1, Math.min(1, (Q - 1) / e));
  const E = Math.PI / 2 - detAsin(cosE);   // E in [0, π]: acos without Math.acos
  const sinE = Math.sqrt(1 - cosE * cosE);
  return 2 * n * (Math.PI - (E - e * sinE));
}

// The same, in game seconds: compressed as the sol is.
const hopFlightTime = (distKm) => (hopFlightSeconds(distKm) * SOL_SECONDS) / SOL_REAL_SECONDS;

// What a ship carries, in game mass: its cargo, each rover aboard with its own
// cargo, and its crew.
function payloadMass(ship) {
  return shipCargoMass(ship) + roversMass(ship) + crewAboardShip(ship).length * CREW_MASS;
}

// The rocket equation: the propellant to give `mass` (dry and payload, game
// mass) a Δv of `dv` km/s, m_p = m (exp(Δv / (Isp g0)) − 1), split methane and
// LOX by the engines' oxidiser-to-fuel ratio.
function propellantFor(mass, dv) {
  const total = mass * (detExp(dv / (ENGINE.isp * G0_KM)) - 1);
  const methane = total / (1 + ENGINE.of);
  return { methane, lox: total - methane, total };
}

// The crew aboard a ship, in roster order.
const crewAboardShip = (ship) => state.crewMembers.filter((m) => m.location.kind === "ship" && m.location.ship === ship.id);

// ---------- Crew aboard (step 22) ----------
// Crew board a landed ship from its pad's outpost, under the rover's rules:
// a seat each, and supplies aboard for everyone for ROVER.minSupply seconds.
// They leave only into the outpost it's docked at.

function shipSuppliesShort(ship, crew) {
  const short = [];
  for (const k of ["water", "food", "oxygen"]) {
    const need = CREW_NEEDS[k] * crew * difficulty().needs * ROVER.minSupply;
    if ((ship.cargo[k] || 0) < need - 1e-9) short.push([k, need - (ship.cargo[k] || 0)]);
  }
  return short;
}

function boardShipBlocker(ship, m) {
  if (!ship) return "No such ship";
  if (!m) return "No such crew member";
  if (ship.status !== "landed") return "It hasn't landed";
  if (m.location.kind === "ship" && m.location.ship === ship.id) return "Already aboard";
  const dock = shipDock(ship);
  if (!dock) return state.sites[ship.site].tiles[ship.pad].building ? "Nobody can reach it: there's no outpost at its pad" : "Nobody can reach it: there's no outpost here yet";
  if (m.location.kind !== "outpost" || m.location.outpost !== dock.id) return "They're not at this outpost";
  const aboard = crewAboardShip(ship).length;
  if (aboard >= SHIPS[ship.kind].seats) return "Every seat is taken";
  const short = shipSuppliesShort(ship, aboard + 1);
  if (short.length) return `Load supplies first: ${shortText(short)} more`;
  return null;
}

function boardShip(ship, m) {
  if (boardShipBlocker(ship, m)) return false;
  m.location = { kind: "ship", ship: ship.id };
  m.job = null;
  m.bed = null;
  return true;
}

function leaveShipBlocker(ship, m) {
  if (!ship) return "No such ship";
  if (!m) return "No such crew member";
  if (m.location.kind !== "ship" || m.location.ship !== ship.id) return "They're not aboard";
  if (ship.status !== "landed") return "Not while it's flying";
  if (!shipDock(ship)) return "There's no outpost here yet: the crew stay with the ship";
  return null;
}

function leaveShip(ship, m) {
  if (leaveShipBlocker(ship, m)) return false;
  m.location = { kind: "outpost", outpost: shipDock(ship).id };
  return true;
}

// Each step: crew aboard live off the ship's cargo. At a pad's outpost, crew
// whose supplies run out step out into it; anywhere else, they're harmed
// (js/simulation.js). Radiation aboard is the site's, less the hull's.
function updateShipCrew(dt) {
  for (const ship of state.ships) {
    if (ship.status !== "landed" && ship.status !== "hop") continue;
    const site = state.sites[ship.site];
    ship.radiation = Math.max(0, Math.min(100, siteRadiation(site) + (hasEffect(site, "flare") ? FLARE_RADIATION : 0) - SHIP_SHIELDING));
    const crew = crewAboardShip(ship);
    if (!crew.length) continue;
    for (const k of ["water", "food", "oxygen"]) {
      ship.cargo[k] = Math.max(0, (ship.cargo[k] || 0) - CREW_NEEDS[k] * crew.length * difficulty().needs * dt);
    }
    const out = ["water", "food", "oxygen"].filter((k) => (ship.cargo[k] || 0) <= 0);
    const dock = shipDock(ship);
    if (out.length && dock) {
      for (const m of crew) m.location = { kind: "outpost", outpost: dock.id };
      emit(`The ship ran out of ${out.join(" and ")}, so ${crew.map((m) => m.name).join(" and ")} stepped out at ${dock.name}.`, "bad",
        { site: ship.site, tile: ship.pad });
    }
  }
}

// ---------- Rovers aboard (step 22) ----------
// A rover parked next to a landed ship's pad drives into its hold, with its
// cargo, but no crew: they ride in the ship's seats. It comes out onto a free
// tile next to the pad.

const onMap = (v) => v.aboard === null || v.aboard === undefined;

function loadRoverBlocker(ship, v) {
  if (!ship) return "No such ship";
  if (!v || !onMap(v)) return "No such rover here";
  if (ship.status !== "landed") return "It hasn't landed";
  if (v.route) return "On the move: stop it first";
  const site = state.sites[ship.site];
  if (v.site !== ship.site || hexDistance(vehicleTile(v), site.tiles[ship.pad]) !== 1) return `Park the rover next to the ${site.tiles[ship.pad].building ? "pad" : "ship"} to load it`;
  if (crewIn(v).length) return "The crew have to leave the rover first: they fly in the ship's seats";
  const mass = ROVER.mass + cargoMass(v), free = shipHoldFree(ship);
  if (mass > free + 1e-9) return `Hold full: ${Math.max(0, Math.floor(free))} left, the rover weighs ${Math.ceil(mass)}`;
  return null;
}

function loadRover(ship, v) {
  if (loadRoverBlocker(ship, v)) return false;
  ship.rovers.push(v.id);
  v.aboard = ship.id;
  v.site = null;
  v.tile = null;
  v.survey = null;
  return true;
}

// The free tile next to a ship's pad a rover would come out onto, or null.
function roverExit(ship) {
  const site = state.sites[ship.site];
  return neighbors(site, site.tiles[ship.pad]).find((n) => !n.building && !vehicleOn(site, n) && passable(site, n, { fog: "block" })) || null;
}

function unloadRoverBlocker(ship, v) {
  if (!ship) return "No such ship";
  if (!v || v.aboard !== ship.id) return "That rover isn't aboard";
  if (ship.status !== "landed") return "Not while it's flying";
  if (!roverExit(ship)) return `No free ground next to the ${state.sites[ship.site].tiles[ship.pad].building ? "pad" : "ship"} to drive it out onto`;
  return null;
}

function unloadRover(ship, v) {
  if (unloadRoverBlocker(ship, v)) return false;
  const site = state.sites[ship.site], t = roverExit(ship);
  ship.rovers = ship.rovers.filter((id) => id !== v.id);
  v.aboard = null;
  v.site = ship.site;
  v.tile = tileIndex(site, t);
  return true;
}

// ---------- Hops (step 22) ----------

const siteLabel = (i) => (Object.hasOwn(SITES, state.sites[i].id) ? SITES[state.sites[i].id].name : state.sites[i].id);

// A free pad to land on at a site, at an outpost with a working Control
// Center: home first, then by index.
function padAtSite(siteIndex) {
  const o = landingOutposts().find((x) => x.site === siteIndex);
  return o ? { outpost: o, tile: freePads(o)[0] } : null;
}

// What a hop from where the ship is to another site would take, and whether
// it can go: { distKm, dv, need: { methane, lox }, time, blocker }.
function flightPlan(ship, to) {
  if (!ship) return { blocker: "No such ship" };
  if (to === "orbit") return orbitPlan(ship);
  if (!Number.isInteger(to) || !state.sites[to]) return { blocker: "No such site" };
  if (ship.status !== "landed") return { blocker: "It hasn't landed" };
  if (to === ship.site) return { blocker: "It's already here" };
  const a = state.sites[ship.site], b = state.sites[to];
  if (!Object.hasOwn(SITES, a.id) || !Object.hasOwn(SITES, b.id)) return { blocker: "No route to there" };
  const distKm = siteDistanceKm(SITES[a.id], SITES[b.id]);
  const dv = hopDeltaV(distKm);
  const need = propellantFor(SHIPS[ship.kind].dry + payloadMass(ship), dv);
  const plan = { distKm, dv, need, time: hopFlightTime(distKm), blocker: null };
  plan.blocker = flyBlocker(ship, to, plan);
  return plan;
}

function flyBlocker(ship, to, plan) {
  const common = liftOffBlocker(ship, plan);
  if (common) return common;
  if (padAtSite(to)) return null;
  if (!pioneerAllowed(to)) return `Nowhere to land at ${siteLabel(to)}: no free Landing Pad with a working Control Center`;
  // On bare ground, only crew aboard can build the Control Center and pad it
  // needs to take off again: an empty ship would be stranded, and would keep
  // every later pioneer landing off the site.
  if (!crewAboardShip(ship).some((m) => !m.retired)) return `A first landing at ${siteLabel(to)} needs working crew aboard to build a pad, or the ship is stranded there`;
  return null;
}

// What stops any lift-off: no finished pad under the ship, not enough
// propellant for the plan, or the pump still on. The shortfall comes before the
// pump, so a ship still filling isn't told to stop before it has enough.
function liftOffBlocker(ship, plan) {
  if (ship.damage > 0) return `Damaged in a hard landing: it needs ${Math.ceil(ship.damage)} s of repairs first`;
  const under = state.sites[ship.site].tiles[ship.pad];
  if (!under.building || !BUILDINGS[under.building.type].pad || under.building.construct > 0) return "Needs a Landing Pad under it before it can take off";
  const { methane, lox } = plan.need;
  if (ship.tanks.methane < methane - 1e-9 || ship.tanks.lox < lox - 1e-9) {
    return `Needs ${Math.ceil(methane)} methane and ${Math.ceil(lox)} LOX, has ${Math.floor(ship.tanks.methane)} and ${Math.floor(ship.tanks.lox)}`;
  }
  if (ship.fuelling) return "Stop fuelling first";
  return null;
}

// ---------- Pioneer landings (D7) ----------
// The first ship to a site with no outpost may land on bare ground: on its
// landing zone, chosen from orbit, with nothing standing within
// PIONEER_CLEAR tiles of it. Landing reveals the ground round it. The ship
// can't take off again until a pad is built under it, which takes a Control
// Center beside it first: the crew found the outpost with it, from the ship's
// cargo, as a rover's crew would (foundingShip(), js/vehicles.js).
const PIONEER_CLEAR = 2;

const landingZoneTile = (site) => tileAt(site, ...SITES[site.id].landingZone);

function pioneerAllowed(to) {
  const site = state.sites[to];
  if (!site || !Object.hasOwn(SITES, site.id)) return false;
  if (liveOutposts().some((o) => o.site === to)) return false;
  if (state.ships.some((sh) => sh.site === to && ["landed", "hop"].includes(sh.status))) return false;
  const zone = landingZoneTile(site);
  return tilesWithin(site, zone, PIONEER_CLEAR).every((t) => !t.building && !vehicleOn(site, t));
}

// A pioneer ship with crew aboard, on bare ground beside tile t: it can found
// an outpost there.
function foundingShip(site, t) {
  const s = state.sites.indexOf(site);
  for (const n of neighbors(site, t)) {
    const ship = shipOn(site, n);
    if (ship && ship.status === "landed" && ship.site === s && ship.pioneer && !n.building && crewAboardShip(ship).length) return ship;
  }
  return null;
}

function fly(ship, to) {
  const plan = flightPlan(ship, to);
  if (plan.blocker) return false;
  if (to === "orbit") return flyToStation(ship, plan);
  ship.tanks.methane -= plan.need.methane;
  ship.tanks.lox -= plan.need.lox;
  const pad = padAtSite(to);
  ship.from = ship.site;
  ship.site = to;
  ship.pioneer = !pad;   // no pad there: a pioneer landing (flightPlan() checked it's allowed)
  ship.pad = pad ? tileIndex(siteOf(pad.outpost), pad.tile) : tileIndex(state.sites[to], landingZoneTile(state.sites[to]));
  ship.status = "hop";
  ship.eta = state.tick + Math.max(1, Math.round(plan.time / SIM_STEP));
  ship.pumpRate = { methane: 0, lox: 0 };
  emit(`${shipName(ship)} lifted off for ${siteLabel(to)}: ${Math.round(plan.distKm)} km, ${plan.dv.toFixed(2)} km/s.`, "good");
  return true;
}

// A hop comes down on the pad it reserved, which nothing can take or knock
// down while it's on its way. With no working Control Center there to guide
// it in, it lands hard (hardLanding()).
function arriveFromHop(ship) {
  const site = state.sites[ship.site];
  ship.status = "landed";
  ship.landedAt = state.tick;
  if (ship.pioneer) {
    revealLanding(site);
    emit(`${shipName(ship)} made the first landing at ${siteLabel(ship.site)}, on bare ground. To fly again it needs a Landing Pad under it: build a Control Center beside the ship first.`,
      "good", { site: ship.site, tile: ship.pad, pulse: true });
    return;
  }
  const outpost = ship.pad === null ? null : outpostOf(site, site.tiles[ship.pad]);
  if (!landingControl(outpost)) return hardLanding(ship, outpost);
  const crew = crewAboardShip(ship).length;
  emit(`${shipName(ship)} touched down at ${siteLabel(ship.site)}${outpost ? `, ${outpost.name}` : ""}` +
    `${crew ? `, with ${crew === 1 ? "one crew member" : `${crew} crew`} aboard` : ""}.`, "good", { site: ship.site, tile: ship.pad, pulse: true });
}

// Down with nobody guiding it in: the ship needs repairs before it can fly
// again, and part of each store in its hold is lost.
function hardLanding(ship, outpost) {
  ship.damage = HARD_LANDING.repair;
  const lost = [];
  for (const k of Object.keys(ship.cargo)) {
    const n = (ship.cargo[k] || 0) * HARD_LANDING.cargoLoss;
    if (n <= 0) continue;
    ship.cargo[k] -= n;
    lost.push(`${Math.round(n)} ${k}`);
  }
  emit(`${shipName(ship)} came down hard at ${siteLabel(ship.site)}${outpost ? `, ${outpost.name}` : ""}: no working Control Center to guide it in. ` +
    `${lost.length ? `Lost ${lost.join(", ")}. ` : ""}It needs repairs before it can fly again.`, "bad", { site: ship.site, tile: ship.pad, pulse: true });
}

// A damaged ship is repaired by crew at its outpost, as a building is
// (updateWork() in js/simulation.js).
function repairShip(ship, member, dt) {
  ship.damage = Math.max(0, ship.damage - dt);
  if (ship.damage >= TIME_EPS) return;
  ship.damage = 0;
  emit(`${member.name} has ${shipName(ship)} repaired. It's fit to fly again.`, "good", { site: ship.site, tile: ship.pad });
}

// ---------- The station in orbit (step 23) ----------
// Every off-planet flight goes to a station in low Mars orbit, which has
// plentiful propellant and makes the Earth legs itself. A lander pays only
// for the climb, 3.9 km/s, from propellant made on Mars; the station fills
// its tanks for the descent. Retired crew aboard go home from there, and
// samples are sold to Earth's labs. Everything else comes back down with it.

const orbitDeltaV = () => Math.sqrt(MARS_MU / MARS_RADIUS_KM) + ASCENT_LOSSES;

function orbitPlan(ship) {
  if (ship.status !== "landed") return { blocker: "It hasn't landed" };
  const dv = orbitDeltaV();
  const need = propellantFor(SHIPS[ship.kind].dry + payloadMass(ship), dv);
  const plan = { orbit: true, dv, need, time: STATION_TRIP, blocker: null };
  plan.blocker = liftOffBlocker(ship, plan);
  return plan;
}

function flyToStation(ship, plan) {
  ship.tanks.methane -= plan.need.methane;
  ship.tanks.lox -= plan.need.lox;
  ship.status = "station";   // its pad stays reserved for its return (shipOn())
  ship.from = null;
  ship.eta = state.tick + Math.max(1, Math.round(STATION_TRIP / SIM_STEP));
  ship.pumpRate = { methane: 0, lox: 0 };
  const crew = crewAboardShip(ship);
  emit(`${shipName(ship)} lifted off for the station in orbit${crew.length ? `, with ${crew.map((m) => m.name).join(" and ")} aboard` : ""}.`, "good");
  // Evacuation (a sandbox rule): every crew member aboard, off Mars.
  if (state.mission.evacuation && crew.length && crew.length === state.crew) finish("evacuated", "evacuated");
  return true;
}

// At the station, and back: retired crew go home, samples are sold, the
// tanks are filled for the descent, and the ship lands on its own pad.
function backFromStation(ship) {
  const home = crewAboardShip(ship).filter((m) => m.retired);
  for (const m of home) {
    state.stats.left.push({ name: m.name, time: state.time });
    state.stats.flownHome++;
    removeCrewMember(m);
  }
  if (home.length) emit(`${home.map((m) => m.name).join(" and ")} ${home.length === 1 ? "is" : "are"} on the way home from the station. Crew is now ${state.crew}.`, "good");
  sellSamples(ship);
  const cap = SHIPS[ship.kind].tankCap;
  const descent = propellantFor(SHIPS[ship.kind].dry + payloadMass(ship), LANDING_DV);
  ship.tanks.methane = Math.min(cap.methane, Math.max(ship.tanks.methane, descent.methane));
  ship.tanks.lox = Math.min(cap.lox, Math.max(ship.tanks.lox, descent.lox));
  ship.status = "landed";
  ship.landedAt = state.tick;
  emit(`${shipName(ship)} is back from the station.`, "good", { site: ship.site, tile: ship.pad, pulse: true });
}

// Samples aboard go to Earth's labs: SAMPLE_VALUE each, with a bonus for
// every site beyond the first among them. It's science: it counts towards
// creditsEarned.
function sellSamples(ship) {
  // The rovers in its hold bring theirs too.
  for (const id of ship.rovers || []) moveAllSamples(state.vehicles[id], ship);
  const n = samplesCount(ship.samples), sites = samplesSites(ship.samples);
  if (!n) return;
  const value = Math.round(n * SAMPLE_VALUE * (1 + VARIETY_BONUS * (sites - 1)));
  state.stats.samplesSold += n;
  for (const k of Object.keys(ship.samples)) if (ship.samples[k] > 0 && !state.stats.sampleSites.includes(Number(k))) state.stats.sampleSites.push(Number(k));
  state.credits += value;
  state.creditsEarned += value;
  ship.samples = {};
  const shown = Math.max(1, Math.round(n));   // a Lab may have left a fraction of one
  emit(`${shown} sample${shown === 1 ? "" : "s"} from ${sites === 1 ? "one site" : `${sites} sites`} ${shown === 1 ? "is on its way" : "are on their way"} to Earth's labs: ${value} credits.`, "good");
}

// ---------- Orders from Earth (step 23) ----------
// `items` is { [ORDERS key]: how many }. The whole order goes in one ship: it
// has to fit its hold and seats, and the credits are paid at once.

function orderTotals(items) {
  let credits = 0, mass = 0, crew = 0, relay = false;
  const cargo = {}, kits = {};
  for (const [k, n] of Object.entries(items)) {
    const o = ORDERS[k];
    credits += o.credits * n;
    crew += (o.crew || 0) * n;
    if (o.kit) { kits[o.kit] = (kits[o.kit] || 0) + n; mass += o.mass * n; }
    if (o.relay) relay = true;
    for (const [r, q] of Object.entries(o.cargo || {})) { cargo[r] = (cargo[r] || 0) + q * n; mass += q * n * MASS[r]; }
  }
  return { credits, mass, crew, cargo, kits, relay };
}

function orderBlocker(items) {
  if (state.mission.deliveries !== "pad") return "Orders from Earth come by ship: not in this mission";
  if (!items || typeof items !== "object") return "Nothing ordered";
  const keys = Object.keys(items);
  if (!keys.length) return "Nothing ordered";
  for (const k of keys) {
    if (!Object.hasOwn(ORDERS, k)) return "Not in the catalogue";
    if (ORDERS[k].kit && !buildingUnlocked(ORDERS[k].kit)) return `There's no ${BUILDINGS[ORDERS[k].kit].name} in this mission`;
    if (!Number.isInteger(items[k]) || items[k] < 1 || items[k] > 50) return "Order between 1 and 50 of each";
  }
  if (items.relay !== undefined && (items.relay !== 1 || state.relayAt !== null)) return state.relayAt !== null ? "A relay is already in orbit, or on its way" : "One relay covers every site";
  const t = orderTotals(items), ship = SHIPS.cargo;
  if (t.mass > ship.hold + 1e-9) return `Too heavy for one ship: ${Math.ceil(t.mass)} of ${ship.hold}`;
  if (t.crew > ship.seats) return `One ship seats ${ship.seats}`;
  if (t.credits > state.credits + 1e-9) return `Not enough credits: ${t.credits} needed`;
  return null;
}

function placeOrder(items) {
  if (orderBlocker(items)) return false;
  const t = orderTotals(items);
  state.credits -= t.credits;
  // A relay goes straight to orbit, set up by the station: no lander needed.
  if (t.relay) state.relayAt = state.tick + Math.round(ORDER_TRANSIT / SIM_STEP);
  if (t.crew || t.mass > 0) scheduleDelivery({ cargo: t.cargo, crew: t.crew, kits: t.kits, label: "ship from Earth" }, ORDER_TRANSIT);
  return true;
}

// ---------- The relay (step 24) ----------
// One relay satellite in orbit covers every site. Through it, the crew at one
// outpost can switch things at another with nobody there (RELAY_KINDS in
// js/commands.js), but not fix or build anything.

const relayActive = () => state.relayAt !== null && state.tick >= state.relayAt;

function updateRelay() {
  if (state.relayAt !== null && state.tick === state.relayAt) {
    emit("The relay satellite is in orbit. Outposts with nobody there can now be switched from here: priorities, outputs, the pumps and launches.", "good");
  }
}

// ---------- Mission starts (step 25) ----------

// A ship already on a mission's starting pad: tanks filled to a share of
// their capacity (`tanks`), and `cargo` aboard.
function startShip(outpost, pad, { tanks = ARRIVAL_PROPELLANT, cargo = {} } = {}) {
  const site = siteOf(outpost), cap = SHIPS.cargo.tankCap;
  state.ships.push({
    id: state.ships.length, kind: "cargo", site: outpost.site, pad: tileIndex(site, pad),
    cargo: { ...cargo }, crew: 0, credits: 0, kits: {}, samples: {},
    tanks: { methane: cap.methane * tanks, lox: cap.lox * tanks },
    fuelling: false, pumpRate: { methane: 0, lox: 0 },
    status: "landed", eta: 0, landedAt: -1000, label: "ship", rovers: [], from: null, pioneer: false, damage: 0,
  });
}

// A rover a mission starts with, parked beside its pad, with `cargo` aboard.
function startRover(site, pad, { cargo = {} } = {}) {
  const t = neighbors(site, pad).find((n) => !n.building && !vehicleOn(site, n) && passable(site, n, { fog: "block" }));
  if (!t) throw new Error("No room for the starting rover");
  const v = makeVehicle(state.sites.indexOf(site), tileIndex(site, t));
  v.cargo = { ...cargo };
  return v;
}
