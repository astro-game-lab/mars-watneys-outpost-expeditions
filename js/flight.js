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
//     status,                // "inbound" | "orbit" | "landed" | "gone"
//     eta,                   // the tick it arrives (inbound) or gives up (orbit)
//     landedAt,              // the tick it landed, for the landing animation
//     label,                 // what it is, for messages: "supply ship", "crew ship"
//   }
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
  return state.ships.find((sh) => sh.site === s && sh.pad === i && (sh.status === "landed" || sh.status === "inbound")) || null;
}

// Whether an outpost can bring ships down: a finished Control Center there,
// with power to run it.
function landingControl(outpost) {
  return buildings(outpost).some((t) => t.building.type === "control" && !(t.building.construct > 0) &&
    !(t.building.disabled > 0) && (t.building.level || 0) > 0);
}

// An outpost's finished pads with nothing on them or bound for them, in tile order.
function freePads(outpost) {
  const site = siteOf(outpost);
  return buildings(outpost).filter((t) => BUILDINGS[t.building.type].pad && !(t.building.construct > 0) && !shipOn(site, t));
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
function scheduleDelivery({ cargo = {}, crew = 0, credits = 0, label = "supply ship" }, transit) {
  const pad = landingPad(crew > 0);
  const home = homeOutpost();
  const ship = {
    id: state.ships.length, kind: "cargo",
    site: pad ? pad.outpost.site : home.site,
    pad: pad ? tileIndex(siteOf(pad.outpost), pad.tile) : null,
    cargo: { ...cargo }, crew, credits,
    tanks: { methane: 0, lox: 0 },
    fuelling: false,
    pumpRate: { methane: 0, lox: 0 },
    status: "inbound",
    eta: state.tick + Math.round(transit / SIM_STEP),
    landedAt: null,
    label,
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
  return { outpost, tile: t };
}

// Each step: inbound ships arrive, and ships holding in orbit try again until
// they give up.
function updateShips() {
  for (const ship of state.ships) {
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
  const aboard = Object.entries(ship.cargo).filter(([, n]) => n > 0).map(([k, n]) => `${Math.round(n)} ${k}`);
  const parts = [...aboard, ...(ship.credits ? [`+${ship.credits} credits`] : [])];
  const crewText = names.length ? ` ${names.join(" and ")} stepped out. Crew is now ${state.crew}.` : "";
  emit(`The ${ship.label} touched down at ${outpost.name}.${parts.length ? ` Aboard: ${parts.join(", ")}.` : ""}${crewText}`,
    "good", { site: ship.site, tile: ship.pad, pulse: true });
}

// The outpost a landed ship is docked at: its pad's.
function shipDock(ship) {
  if (!ship || ship.status !== "landed") return null;
  const site = state.sites[ship.site];
  return outpostOf(site, site.tiles[ship.pad]);
}

// The ships landed at an outpost, by id.
function shipsAt(outpost) {
  return state.ships.filter((sh) => sh.status === "landed" && shipDock(sh) === outpost);
}

const shipCargoMass = (ship) => Object.entries(ship.cargo).reduce((s, [k, n]) => s + n * MASS[k], 0);
const shipHoldFree = (ship) => SHIPS[ship.kind].hold - shipCargoMass(ship);
const shipName = (ship) => `${SHIPS[ship.kind].name} ${ship.id + 1}`;

// Moving cargo between a landed ship and its pad's outpost: instant, like a
// rover's (D6). Ships have no Robotic upgrade: crew at the outpost do it
// (presenceBlocker() in js/commands.js).
function shipCargoBlocker(ship, kind, resource, amount) {
  if (!ship) return "No such ship";
  if (ship.status !== "landed") return "It hasn't landed";
  if (!Object.hasOwn(MASS, resource)) return "A ship can't carry that";
  if (!(typeof amount === "number" && Number.isFinite(amount) && amount > 0)) return "Nothing to move";
  const dock = shipDock(ship);
  if (!dock) return "Its pad isn't part of an outpost";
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
  if (kind === "load") {
    dock.resources[resource] -= amount;
    ship.cargo[resource] = (ship.cargo[resource] || 0) + amount;
  } else {
    ship.cargo[resource] -= amount;
    dock.resources[resource] += amount;
  }
  return true;
}

// Why a pad can't be demolished or cancelled because of a ship, or null.
function padShipBlocker(site, t) {
  const ship = t && t.building && BUILDINGS[t.building.type].pad ? shipOn(site, t) : null;
  if (!ship) return null;
  return ship.status === "landed" ? "A ship is standing on this pad" : "A ship is coming down on this pad";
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
  const rovers = (ship.rovers || []).reduce((n, id) => n + ROVER.mass + cargoMass(state.vehicles[id]), 0);
  return shipCargoMass(ship) + rovers + crewAboardShip(ship).length * CREW_MASS;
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
