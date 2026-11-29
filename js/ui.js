// DOM UI: HUD, clock, objectives, build menu, building info, Watney messages.
// The full-screen overlays (intro, missions, end screen) are in js/screens.js.

const $ = (id) => document.getElementById(id);

// The UI's own state: what the player is looking at and how fast time runs.
// It lives outside the simulation's `state`, because none of it changes what
// the simulation does. newGame() resets it for each mission.
const ui = {
  selected: null,     // the tile the side panel shows
  vehicle: null,      // or the rover it shows, by id: one or the other
  driving: false,     // picking a destination for that rover on the map
  target: null,       // the tile picked, waiting for "Drive here"
  override: false,    // "Drive anyway": its supplies warning was seen
  follow: null,       // the rover the view keeps centred, by id
  outpost: 0,         // the outpost in focus, by id: the HUD shows its stores
  hudRover: null,     // or the selected rover's own, by id, while it's docked nowhere
  dockSeen: null,     // the selected rover's dock when last looked at, by id, or null
  site: 0,            // the site on screen, by index
  pans: {},           // site index → the map point at the centre of the view when the player left it, in hexes
  hovered: null,      // the tile under the pointer
  speed: 1,           // game seconds per real second
  paused: false,      // the frame loop doesn't step the simulation while paused
  order: {},          // the order from Earth being put together: ORDERS key → how many
};

// The site and outpost the player is looking at. Which one is in focus is the
// UI's business, never the simulation's: js/panels.js switches it.
const focusSite = () => state.sites[ui.site] || state.sites[0];
// The outpost in focus: the one whose building was last selected (or the
// dock of the rover selected), followed through any merge.
function focusOutpost() {
  let o = state.outposts[ui.outpost] || state.outposts[0];
  while (o.mergedInto !== null) o = state.outposts[o.mergedInto];
  return o;
}

// The HUD follows the selected rover from dock to dock: once it leaves one,
// the HUD shows the rover's own stores, and once it docks, that outpost's,
// its cargo with them. Only a change of dock moves it, so an outpost the
// player brings into focus by hand stays there.
function followRover() {
  const v = selectedVehicle();
  if (!v) return;
  if (!onMap(v)) {   // driven into a ship's hold: nothing left to follow
    ui.vehicle = null;
    ui.hudRover = null;
    if (ui.follow === v.id) ui.follow = null;
    return;
  }
  const dock = dockOf(v);
  const id = dock ? dock.id : null;
  if (id === ui.dockSeen) return;
  ui.dockSeen = id;
  if (dock) ui.outpost = dock.id;
  ui.hudRover = dock ? null : v.id;
}
const fmt = (n) => Math.floor(n).toLocaleString();
// Temperatures are kelvin in the simulation; shown as °C with a true minus sign.
const fmtC = (k) => { const c = Math.round(k - 273.15); return `${c < 0 ? "−" : ""}${Math.abs(c)} °C`; };
// A rate, signed by what it shows: a slow drain gets two decimals (−0.03/s)
// rather than reading "−0.0/s", and one that rounds to nothing is "+0.0/s".
const rateDigits = (r) => (Math.abs(r) >= 0.005 && Math.abs(r) < 0.05 ? 2 : 1);
const rateShown = (r) => Number(r.toFixed(rateDigits(r)));
const fmtRate = (r) => (rateShown(r) >= 0 ? "+" : "−") + Math.abs(rateShown(r)).toFixed(rateDigits(r)) + "/s";
const fmtList = (obj, perSec) => Object.entries(obj)
  .map(([k, v]) => `${ICON[k]} ${perSec ? v + "/s" : v}`).join("  ") || "—";

// Clock time for a fraction of a sol (a sol is about 24.65 hours).
function clockText(t) {
  const hours = Math.floor(t * 24.65);
  const mins = Math.floor((t * 24.65 - hours) * 60);
  return `${String(hours).padStart(2, "0")}:${String(mins).padStart(2, "0")}`;
}
// "Sol 3 at 14:20" for a game time, in home's local time, as the HUD's clock
// and the mission's sol count it (state.time is the prime meridian's).
function whenText(time) {
  const steps = Math.round(time / SIM_STEP) + siteOffsetSteps(homeSite());
  return `Sol ${Math.floor(steps / STEPS_PER_SOL) + 1} at ${clockText(modSteps(steps) / STEPS_PER_SOL)}`;
}

// ---------- Objectives ----------
const resourceName = (k) => RESOURCES.find((r) => r.key === k).name.toLowerCase();

function objectiveLabel(o) {
  switch (o.type) {
    case "sol": return `Reach Sol ${o.value}`;
    case "credits": return `Earn ${fmt(o.value)} 💰 in total`;
    case "crew": return `Grow the crew to ${o.value} 👨‍🚀`;
    case "stock": return `Store ${fmt(o.value)} ${ICON[o.resource]} ${resourceName(o.resource)}`;
    case "radiation": return `Bring exposure down to ${o.value}% ☢️`;
    case "discover": return o.label || "Find what's out there";
    case "crewHome": return "Bring everyone home 🏠";
    case "outposts": return `Run ${o.value} ${o.crewed ? "crewed " : ""}outposts 🏠`;
    case "delivered": return `Robotic rovers deliver ${fmt(o.value)} units 🚙`;
    case "unloaded": return `Unload ${fmt(o.value)} units from a ship 🛬`;
    case "fuelled": return "Fuel the ship for the climb to the station ⛽";
    case "padAt": return `Build a Landing Pad at ${SITES[o.site].name} 🛬`;
    case "flownHome": return `Fly ${o.value === 1 ? "a retired crew member" : `${o.value} retired crew`} up to the station 🛰️`;
    case "samples": return `Sell ${fmt(o.value)} samples from ${o.sites || 1} site${(o.sites || 1) > 1 ? "s" : ""} at the station 🧪`;
  }
}

function objectiveProgress(o) {
  const v = objectiveValue(o);
  if (o.type === "sol") return `now ${v}`;
  if (o.type === "radiation") return `now ${Math.round(v)}%`;
  if (o.type === "discover") return v ? "found" : "not yet";
  if (o.type === "crewHome") return `${v} of ${state.crew} home`;
  if (o.type === "fuelled" || o.type === "padAt") return v ? "done" : "not yet";
  if (o.type === "samples") return `${fmt(v)}, from ${state.stats.sampleSites.length} site${state.stats.sampleSites.length === 1 ? "" : "s"}`;
  return fmt(v);
}

const highestDose = () => Math.max(0, ...state.crewMembers.map((m) => m.dose)) / DOSE_LIMIT;

function failureLabel(f) {
  if (f.type === "dose") return `Anyone's radiation dose passes ${Math.round(f.value * 100)}% of the career limit`;
  if (f.type === "blackout") return "The batteries go flat (a blackout)";
  if (f.type === "deadline") return `Sol ${f.sol} starts before you've finished`;
  if (f.type === "stockBelow") return `${RESOURCES.find((r) => r.key === f.resource).name} at home falls below ${fmt(f.value)}`;
}

function failureHud(f) {
  if (f.type === "dose") return `Keep everyone's dose under ${Math.round(f.value * 100)}% (highest ${Math.round(highestDose() * 100)}%)`;
  if (f.type === "blackout") return "Don't let the batteries go flat";
  if (f.type === "deadline") return `Deadline: start of Sol ${f.sol}`;
  if (f.type === "stockBelow") return `Keep ${ICON[f.resource]} ${resourceName(f.resource)} at home above ${fmt(f.value)}`;
}

// "⚠ Power shortage: critical 100% · normal 60% · low 0%", listing only the
// tiers that want some, or "" when nothing is short.
function shortageNote(key) {
  const supply = focusOutpost().supply;
  if (!supply) return "";
  const share = supply.shares[key], demand = supply.demand[key];
  const tiers = SUPPLY_TIERS.filter((tier) => (demand[tier] || 0) > 0);
  if (!tiers.some((tier) => share[tier] < 0.99)) return "";
  const name = RESOURCES.find((r) => r.key === key).name;
  return `⚠ ${name} shortage: ` +
    tiers.map((tier) => `${PRIORITIES[tier].name.toLowerCase()} ${Math.round(share[tier] * 100)}%`).join(" · ");
}

// Production plus non-resource effects (crew space, shielding, storage).
// `output` is a built Oxygen Plant's: "lox" sends its oxygen to the LOX tanks.
function makesText(b, output) {
  const parts = Object.entries(b.produces).map(([k, v]) => `${ICON[k === "oxygen" && output === "lox" ? "lox" : k]} ${Number(v.toFixed(2))}/s`);
  if (b.crew) parts.push(`👨‍🚀 +${b.crew} crew`);
  if (b.radiation) parts.push(`🛡️ −${b.radiation}% rad`);
  if (b.storage) parts.push(`🔋 +${b.storage} storage`);
  if (b.propellant) parts.push(`Holds ${ICON.methane} ${b.propellant.methane} and ${ICON.lox} ${b.propellant.lox}`);
  if (b.forecast) parts.push("🌪️ storm warnings");
  if (b.key === "lab") parts.push(`(+${CREW_SCIENCE_BONUS * 100}% per extra crew)`);
  return parts.join("  ") || "—";
}

// ---------- Watney messages ----------
function say(text, kind = "", where = null) {
  const box = $("messages");
  const el = document.createElement("div");
  el.className = `msg ${kind}${where ? " where" : ""}`;
  el.innerHTML = `<b>${kind === "tip" ? "💡" : "👨‍🚀"} WATNEY:</b> ${text}`;
  if (where) {   // a message about a place: click it to go there
    el.title = "Show me";
    el.addEventListener("click", () => focusPlace(where));
  }
  box.prepend(el);
  while (box.children.length > 4) box.lastChild.remove();
}
// Show the messages the simulation has queued since the last frame.
function drainOutbox() {
  for (const m of state.outbox) {
    const place = m.where ? placeName(m.where) : "";
    if (m.kind === "line") {
      const text = WATNEY_LINES[m.key], tone = m.key === "night" ? "" : "bad";
      say(place ? `<span class="place">${place}:</span> ${text}` : text, tone, m.where);
    } else {
      say(place ? `<span class="place">${place}:</span> ${m.text}` : m.text, m.tone, m.where);
      // A discovery on the site in view pulses where it is.
      if (m.where && m.where.pulse && m.where.site === ui.site) tipPulse = { tile: state.sites[m.where.site].tiles[m.where.tile], until: performance.now() + TIP_PULSE_MS };
    }
  }
  state.outbox.length = 0;
}

// A message's place, once there's more than one to tell apart: the site, and
// the outpost if the tile is one of its buildings. "" while there's one outpost
// on one site.
function placeName(where) {
  if (state.sites.length < 2 && liveOutposts().length < 2) return "";
  const site = state.sites[where.site];
  const name = Object.hasOwn(SITES, site.id) ? SITES[site.id].name : "Mars";
  const t = where.tile !== undefined ? site.tiles[where.tile] : null;
  const o = t && t.building && outpostOf(site, t);
  return o && liveOutposts().length > 1 ? `${name}, ${o.name}` : name;
}

// ---------- Watney's tips ----------
// Hints at teachable moments (TIPS in js/data.js). They only read the state,
// so they can't change what happens. Each shows at most once a mission, at
// most one every TIP_GAP game seconds, never in the first TIP_GRACE seconds,
// and never while a screen is open.
let tipsShown = new Set();
let lastTipAt = -Infinity;
let tipPulse = null;          // { tile, until } to pulse on the map

function resetTips() {
  tipsShown = new Set();
  lastTipAt = -Infinity;
  tipPulse = null;
}

function checkTips() {
  if (!progress.tips || state.over || screenOpen()) return;
  if (state.time - state.startTime < TIP_GRACE || state.time - lastTipAt < TIP_GAP) return;
  for (const tip of TIPS) {
    if (tipsShown.has(tip.id)) continue;
    const hit = tip.when(state, focusOutpost());
    if (!hit) continue;
    tipsShown.add(tip.id);
    lastTipAt = state.time;
    const tile = hit === true ? null : hit;
    say(typeof tip.text === "function" ? tip.text(tile) : tip.text, "tip");
    if (tile) tipPulse = { tile, until: performance.now() + TIP_PULSE_MS };
    return;
  }
}

// ---------- HUD ----------
function buildHud() {
  $("resources").innerHTML = RESOURCES.map((r) => `
    <div class="res" id="res-${r.key}">
      <span class="dot"></span>
      <span class="ricon">${r.icon}</span>
      <span class="rname">${r.name}</span>
      <span class="rval"></span>
      <span class="rrate"></span>
      <span class="rleft"></span>
    </div>`).join("");
}

// Methane and LOX show in the HUD once there's any, or something to make or
// keep them: in a rover, aboard; at an outpost, in its stores, its docked holds
// or its tanks, or a Methane Plant or an Oxygen Plant on propellant.
function propellantShown(rover, o) {
  if (rover) return PROPELLANT.some((k) => (rover.cargo[k] || 0) > 0);
  return PROPELLANT.some((k) => sharedStock(o, k) > 0 || o.tankCapacity[k] > 0) ||
    buildings(o).some((t) => t.building.type === "methane" || t.building.output === "lox");
}

// A resource's net rate as the HUD shows it: the outpost's own, except credits,
// which are one purse earned by every outpost.
function hudRate(outpost, key) {
  if (key === "credits") return liveOutposts().reduce((sum, o) => sum + (o.rates.credits || 0) + analysisRate(o), 0);
  return outpost.rates[key] || 0;
}

// A rover's net charge a second, as the HUD shows it: driving, or charging
// from its panels, less what the cabin heater draws to hold the setpoint.
function roverPowerRate(v) {
  const site = vehicleSite(v);
  const t = localSolTime(site);
  const dock = dockOf(v);
  let rate = v.route ? -ROVER.energyPerTile * ROVER.speed
    : dock ? ROVER.chargeRate * v.level
    : ROVER.solarCharge * daylight(t) * (hasEffect(site, "dust") ? 0.3 : 1);
  if (v.charge > 0) rate -= Math.min(ROVER.heat, cabinLoss() * Math.max(0, SETPOINT_K - outsideTempK(t, climateOf(site))));
  return rate > 0 && v.charge >= ROVER.battery - 1e-9 ? 0 : rate;
}

// Why a ship from Earth has nowhere to land: no pad at all, every pad taken,
// or free pads whose Control Center isn't working (unpowered, damaged or unfinished).
function noLandingReason() {
  const withFree = liveOutposts().filter((o) => freePads(o).length);
  if (withFree.length) return "no working Control Center";
  // A finished pad with nothing but a rover on it: say so, it's the player's to move.
  const blocked = liveOutposts().some((o) => buildings(o).some((t) => BUILDINGS[t.building.type].pad && !(t.building.construct > 0) &&
    !shipOn(siteOf(o), t) && vehicleOn(siteOf(o), t)));
  if (blocked) return "a rover is parked on the pad";
  return liveOutposts().some((o) => buildings(o).some((t) => BUILDINGS[t.building.type].pad)) ? "no free pad" : "no Landing Pad";
}

// Ships on their way, for the HUD: "🚀 Supply ship lands in 12 s".
function shipsHudText() {
  const lines = state.ships.filter((s) => ["inbound", "orbit", "hop", "station"].includes(s.status)).map((s) => {
    const left = Math.max(0, Math.ceil((s.eta - state.tick) * SIM_STEP));
    if (s.status === "hop") return `🚀 ${shipName(s)} to ${siteLabel(s.site)}, lands in ${left} s`;
    if (s.status === "station") return `🛰️ ${shipName(s)} at the station, back in ${left} s`;
    const name = s.label[0].toUpperCase() + s.label.slice(1);
    return s.status === "inbound" ? `🚀 ${name} lands in ${left} s${s.pad === null ? ` <span class="warn-text">· ${noLandingReason()}</span>` : ""}`
      : `🛰️ <span class="warn-text">${name} holding in orbit: ${noLandingReason()}, ${left} s left</span>`;
  });
  // Ships in the same plight, like several orders sent together, share a line.
  const counts = new Map();
  for (const l of lines) counts.set(l, (counts.get(l) || 0) + 1);
  return [...counts].map(([l, n]) => (n > 1 ? `${l} <b>×${n}</b>` : l)).join("<br>");
}

// One HUD row's figures, for an outpost or a rover away from any dock:
// { value, rate, status, left }.
function hudRow(o, key) {
  const rate = hudRate(o, key);
  const status = resourceStatus(o, key);
  // In rovers and ships docked here, drawn on once the outpost's runs out.
  const inRovers = Object.hasOwn(MASS, key) ? dockedAt(o).reduce((n, v) => n + (v.cargo[key] || 0), 0) : 0;
  const inShips = holdStock(o, key) - inRovers;
  const value = fmt(stock(o, key)) + (key === "power" ? `/${o.powerCapacity}` : PROPELLANT.includes(key) ? `/${fmt(o.tankCapacity[key])}` : "") +
    (inRovers > 0.5 ? ` +${fmt(inRovers)}🚙` : "") + (inShips > 0.5 ? ` +${fmt(inShips)}🚀` : "");
  // Made with nowhere to keep it, it's vented (integrateStores()): say so,
  // rather than show a rate that never adds up.
  if (PROPELLANT.includes(key) && rate > 0.001 && stock(o, key) >= o.tankCapacity[key] - 1e-6 && !dockedAt(o).some((v) => holdFree(v) > 1e-6)) {
    return { value, rate, status: "warn", left: o.tankCapacity[key] > 0 ? "tanks full: venting" : "no tank: vented" };
  }
  const left = status === "good" ? "" : sharedStock(o, key) <= 0.01 ? "EMPTY" : `${Math.ceil(timeLeft(o, key))}s left`;
  return { value, rate, status, left };
}
function hudRoverRow(v, key) {
  if (key === "credits") return { value: fmt(state.credits), rate: hudRate(null, key), status: "good", left: "" };
  const crew = crewIn(v).length;
  const has = key === "power" ? v.charge : v.cargo[key] || 0;
  const rate = key === "power" ? roverPowerRate(v)
    : Object.hasOwn(CREW_NEEDS, key) ? -CREW_NEEDS[key] * crew * difficulty().needs : 0;
  const tl = rate < -0.001 ? has / -rate : Infinity;
  const status = key === "materials" ? "good"
    : has <= 0.01 && rate < -0.001 ? "crit" : tl < 20 ? "crit" : tl < 60 ? "warn" : "good";
  const value = fmt(has) + (key === "power" ? `/${ROVER.battery}` : "");
  const left = status === "good" ? "" : has <= 0.01 ? "EMPTY" : `${Math.ceil(tl)}s left`;
  return { value, rate, status, left };
}

function updateHud() {
  followRover();
  const o = focusOutpost();
  const rover = ui.hudRover === null ? null : state.vehicles[ui.hudRover];
  // The title names the site on screen; a mission's own map is just Mars.
  const site = focusSite();
  $("hud-title").textContent = `🚀 ${Object.hasOwn(SITES, site.id) ? SITES[site.id].name : "Mars"}`.toUpperCase();
  // The outpost or rover the stores are for, on a line of its own, so a long
  // name never wraps the site's.
  // Stores from another site than the one on screen (a site with no outpost
  // yet shows the focused one's) say where they are.
  const s = state.sites.indexOf(site), from = rover ? rover.site : o.site;
  const where = from !== null && from !== s ? `, at ${siteLabel(from)}` : "";
  const place = rover ? `🚙 ${state.vehicles.length > 1 ? roverName(rover) : "Rover"}${where}`
    : liveOutposts().length > 1 || o.site !== s ? `🏠 ${o.name}${where}` : "";
  $("hud-place").textContent = place;
  $("hud-place").hidden = !place;
  for (const r of RESOURCES) {
    const row = $(`res-${r.key}`);
    row.hidden = PROPELLANT.includes(r.key) && !propellantShown(rover, o);
    if (row.hidden) continue;
    const { value, rate, status, left } = rover ? hudRoverRow(rover, r.key) : hudRow(o, r.key);
    row.className = `res ${status}`;
    row.querySelector(".rval").textContent = value;
    const rr = row.querySelector(".rrate");
    rr.textContent = fmtRate(rate);
    rr.className = `rrate ${rateShown(rate) < 0 ? "neg" : "pos"}`;
    row.querySelector(".rleft").textContent = left;
  }

  if (rover) {
    $("crew").textContent = `${crewIn(rover).length} / ${ROVER.seats} aboard`;
  } else {
    const here = crewAt(o);
    const busy = here.filter((m) => m.job).length;
    // Beyond the Habitats' beds: sleeping aboard a ship or a docked rover, or nowhere.
    const beds = assignBeds(o);
    const aboard = here.filter((m) => beds.get(m) && !beds.get(m).tile).length, nowhere = here.filter((m) => !beds.get(m)).length;
    $("crew").textContent = `${here.length} / ${o.crewCapacity}` + (aboard ? ` · ${aboard} sleep${aboard > 1 ? "" : "s"} aboard` : "") +
      (nowhere ? ` · ${nowhere} without a bed` : "") + (busy ? ` · ${busy} busy` : "") +
      (o.jobsWaiting ? ` · ${o.jobsWaiting} job${o.jobsWaiting > 1 ? "s" : ""} waiting` : "");
  }
  if (state.mission.crewArrivals === false) {
    // With orders, crew still come: only when they're paid for.
    $("arrival").textContent = state.mission.deliveries === "pad" ? "Crew land only when ordered (📦 Order)" : "No crew landings this mission";
  } else {
    const blocker = arrivalBlocker();
    $("arrival").innerHTML = `Next crew landing: Sol ${state.nextArrivalSol}` +
      (blocker ? ` <span class="warn-text">· blocked: ${blocker}</span>` : "");
  }
  $("btn-order").hidden = state.mission.deliveries !== "pad";
  const kept = rover ? samplesCount(rover.samples) : sharedSamples(o);
  const relay = state.relayAt === null ? "" : relayActive() ? "📡 Relay in orbit"
    : `📡 Relay satellite on its way: in orbit in ${Math.ceil((state.relayAt - state.tick) * SIM_STEP)} s`;
  const ships = [kept ? `🧪 ${Math.round(kept)} samples here` : "", relay, shipsHudText()].filter(Boolean).join("<br>");
  if (ships) $("arrival").innerHTML += `<br>${ships}`;
  const rad = $("radiation");
  const exposure = (rover || o).radiation;   // at the outpost in view, or in the rover
  rad.textContent = `${Math.round(exposure)}%`;
  rad.className = exposure > 50 ? "crit-text" : exposure > 25 ? "warn-text" : "";
  renderRoster();
  const m = state.mission;
  const diff = state.difficulty !== "normal" ? ` <span class="badge">${difficulty().name}</span>` : "";
  $("goal").innerHTML = `<div class="mtitle">${m.name}${diff}</div>` +
    m.objectives.map((o) => {
      const met = objectiveMet(o);
      return `<div class="obj ${met ? "met" : ""}">${met ? "✓" : "○"} ${objectiveLabel(o)} <span class="prog">(${objectiveProgress(o)})</span></div>`;
    }).join("") +
    m.failures.map((f) => `<div class="obj fail">⚠ ${failureHud(f)}</div>`).join("");
  $("power-note").innerHTML = rover ? "" : ["power", "water"].map(shortageNote).filter(Boolean).join("<br>");

  // Clock: the local time at the site in view
  const t = localSolTime(focusSite());
  $("sol").textContent = `SOL ${localSol(focusSite())}`;
  $("clock").textContent = clockText(t);
  $("phase").textContent = dayPhase(t);
  // What a clean array makes now, as a share of its rating: daylight, storms
  // and the mission's sunlight (weak winter sun on Long Night).
  const solarShare = daylight(t) * (hasEffect(focusSite(), "dust") ? 0.3 : 1) * (state.mission.sunlight ?? 1);
  $("solar-pct").textContent = `Solar ${Math.round(solarShare * 100)}%`;
  $("outside-temp").textContent = `Outside ${fmtC(outsideTempK(t))}`;
  const sun = $("sun");
  const day = Math.min(1, Math.max(0, (t - 0.2) / 0.65));
  const up = t >= 0.2 && t < 0.85;
  sun.style.left = `${day * 100}%`;
  sun.style.bottom = `${up ? Math.sin(day * Math.PI) * 70 : -10}%`;
  sun.style.opacity = up ? 1 : 0.15;
  $("speed").textContent = ui.paused ? "⏸ Paused" : `▶ ×${ui.speed}`;

  const inView = state.sites.indexOf(focusSite());   // the site in view's effects, and the planet's
  const storm = forecast(focusSite());
  $("effects").innerHTML = (storm === null ? "" : `<div class="effect forecast">📡 Forecast: dust storm in ${Math.ceil(storm)}s</div>`) +
    state.effects.filter((e) => e.site === null || e.site === inView)
      .map((e) => `<div class="effect">${e.label} · ${Math.ceil(e.remaining)}s</div>`).join("");

  if (ui.selected || ui.vehicle !== null) updatePanelLive();
  checkTips();
}

// ---------- Crew roster ----------
// One row per crew member: health, with the share of maximum health lost to
// radiation dose hatched at the right end. Past ROSTER_MAX rows, the healthiest
// are summarised so the HUD stays compact.
const ROSTER_MAX = 8;

// Where a crew member is, for the roster: shown only once there's more than
// one place to be.
function locationText(m) {
  if (m.retired) return `🏁 Retired: fly them to the station${m.location.kind === "ship" ? " (aboard)" : ""}`;
  if (m.location.kind === "vehicle") return `🚙 In rover ${m.location.vehicle + 1}`;
  if (m.location.kind === "ship") return `🚀 Aboard ${shipName(state.ships[m.location.ship])}`;
  if (liveOutposts().length < 2) return "";
  if (m.location.kind !== "outpost") return "";
  const o = outpostById(m.location.outpost);
  return `🏠 ${o.name} (${siteLabel(o.site)})`;
}

// Retired crew who have lifted off for the station have left Mars: the
// simulation drops them when the ship gets there, but the roster already has.
const onMars = (m) => !(m.retired && m.location.kind === "ship" && state.ships[m.location.ship].status === "station");

function renderRoster() {
  const crew = state.crewMembers.filter(onMars);
  let shown = crew;
  if (shown.length > ROSTER_MAX) {
    shown = [...shown].sort((a, b) => a.health - b.health || a.arrival - b.arrival).slice(0, ROSTER_MAX - 2)
      .sort((a, b) => a.arrival - b.arrival);
  }
  // Redrawn five times a second: morphed in place, never replaced, or a click
  // pressed on one row and released on its replacement would be lost.
  const bedsOf = new Map();   // where an outpost's crew sleep, by outpost id
  const placeOf = (m) => {
    if (m.location.kind !== "outpost") return null;
    if (!bedsOf.has(m.location.outpost)) bedsOf.set(m.location.outpost, assignBeds(outpostById(m.location.outpost)));
    return bedsOf.get(m.location.outpost).get(m) || "none";
  };
  setHtml($("roster"), shown.map((m) => {
    const max = maxHealth(m);
    const place = placeOf(m);
    const night = place === "none" && daylight(localSolTime(siteOf(outpostById(m.location.outpost)))) === 0;
    const doseShare = Math.min(1, m.dose / DOSE_LIMIT);
    const level = m.health < 30 ? "crit" : m.health < 60 ? "warn" : "";
    const bed = m.bed ? tileOf(m.bed) : null;
    const rover = m.location.kind === "vehicle" ? state.vehicles[m.location.vehicle] : null;
    const cold = night || (rover ? rover.tempK < COLD_K : bed && bed.building && bed.building.tempK < COLD_K);
    const where = locationText(m);
    const tip = `${m.name}${where ? ` (${where})` : ""}: health ${Math.ceil(m.health)} / ${Math.round(max)} · dose ${Math.round(doseShare * 100)}% of the career limit` +
      (bed && bed.building ? ` · sleeps in a Habitat at ${fmtC(bed.building.tempK)}`
        : place && place.ship !== undefined ? ` · sleeps aboard ${shipName(state.ships[place.ship])}`
        : place && place.vehicle !== undefined ? ` · sleeps in ${roverName(state.vehicles[place.vehicle])}'s cabin`
        : place === "none" ? ` · no bed: spends the night outside in a suit${night ? ", now" : ""}` : "") +
      (m.job && m.job.kind === "survey" ? " · running the rover's radar"
        : m.job && m.job.kind === "sample" ? " · taking samples"
        : m.job && m.job.vehicle !== undefined ? ` · ${JOB_NAME[m.job.kind]} a rover`
        : m.job && m.job.ship !== undefined ? ` · ${JOB_NAME[m.job.kind]} ${shipName(state.ships[m.job.ship])}`
        : m.job && tileOf(m.job.tile).building
        ? ` · ${JOB_NAME[m.job.kind]} the ${BUILDINGS[tileOf(m.job.tile).building.type].name}` : " · free");
    return `<div class="crew-row" data-member="${m.arrival}" title="${tip} · click to see where">
      <span class="cname">${cold ? "🥶 " : m.arrival === 0 ? "⭐ " : "👨‍🚀 "}${m.name}</span>
      <div class="bar"><div class="fill ${level}" style="width:${m.health}%"></div><div class="lost" style="width:${100 - max}%"></div></div>
      <span class="cval">${Math.ceil(m.health)}</span>
    </div>${where ? `<div class="crew-loc" data-member="${m.arrival}" title="Click to see where">${where}</div>` : ""}`;
  }).join("") + (shown.length < crew.length
    ? `<div class="crew-more">+${crew.length - shown.length} more, all healthier</div>` : ""));
}

// "being built by Tanaka" or "waiting for a free crew member", for a job on a building.
function workText(b, kind, verb) {
  const who = b.working && b.working[kind];
  return who ? `${verb} by ${who}` : "waiting for a free crew member";
}

// ---------- Side panel: build menu / building info ----------
let openWhy = null;

// A selected building's or rover's science note, behind a Why? button as in
// the build list; it closes again when something else is selected.
const whyToggle = (text) =>
  `<div class="actions"><button data-act="why" data-key="self" class="whybtn" aria-expanded="${openWhy === "self"}">Why?</button></div>` +
  (openWhy === "self" ? `<div class="why">${text}</div>` : "");
let panelKind = null;   // the layout the panel was drawn for (panelKindOf)

// Which layout a tile's panel needs. When it changes under an open panel (a
// site is finished, a neighbour is demolished), the panel is drawn again.
function panelKindOf(t) {
  if (!t) return null;
  if (!isDiscovered(focusSite(), t)) return "fog";
  if (t.building) return t.building.construct > 0 ? "site" : "building";
  return canPlaceOn(focusSite(), t) ? "build" : "info";
}

function selectTile(t) {
  const o = t && t.building && outpostOf(focusSite(), t);
  if (o) ui.outpost = o.id;   // a building brings its outpost into focus
  ui.selected = t;
  ui.vehicle = null;
  ui.hudRover = null;
  ui.driving = false;
  ui.target = null;
  openWhy = null;
  renderPanel();
}

function selectVehicle(id) {
  const dock = dockOf(state.vehicles[id]);
  if (dock) ui.outpost = dock.id;
  ui.dockSeen = dock ? dock.id : null;
  ui.hudRover = dock ? null : id;   // a rover docked nowhere shows its own stores
  ui.selected = null;
  ui.vehicle = id;
  ui.driving = false;
  ui.target = null;
  openWhy = null;
  renderPanel();
}

// Leave drive mode, keeping the rover selected.
function cancelDriveMode() {
  ui.driving = false;
  ui.target = null;
  ui.override = false;
  renderPanel();
}

// The panel, drawn for what's selected, and greyed out where nobody's there
// to act (D3).
function renderPanel() {
  drawPanel();
  applyViewOnly();
}

function drawPanel() {
  const panel = $("panel");
  if (ui.vehicle !== null) return renderRoverPanel(panel);
  const t = ui.selected;
  panelKind = panelKindOf(t);
  if (!t) { panel.hidden = true; return; }
  panel.hidden = false;
  if (panelKind === "fog") {   // nothing about fogged ground shows, its terrain least of all
    panel.innerHTML = `
      <div class="ptitle">🌫️ Unexplored ground<button class="close" data-act="close">✕</button></div>
      <p>Nobody has been out here yet.${buildingUnlocked("rover") ? " Send a crewed rover to explore it." : ""}</p>${orbitalIceNote(t)}`;
    return;
  }
  const terrain = TERRAIN[t.terrain].name;
  const o = t.building && outpostOf(focusSite(), t);
  const outpostLine = o ? ` · 🏠 ${o.name} <button class="linkbtn" data-act="rename" data-key="${o.id}" title="Rename this outpost">✏️</button>` : "";
  panel.dataset.outpost = panelOutpostKey(t);   // a merge, rename or reinforcement redraws it (refreshPanel())

  if (t.building && t.building.construct > 0) {
    const b = spec(t.building.type);
    panel.innerHTML = `
      <div class="ptitle">🔨 ${b.name}<button class="close" data-act="close">✕</button></div>
      <div class="sub">${terrain} · under construction${outpostLine}</div>
      <div id="live"></div>
      <div class="kv"><span>When finished</span><span>${makesText(b)}</span></div>
      ${priorityControl(t)}
      ${whyToggle(b.why)}
      <div class="actions">
        <button data-act="cancel" ${cancelBlocker(focusSite(), t) ? "disabled" : ""}
          title="${cancelBlocker(focusSite(), t) || (t.building.kit ? "Puts the kit back in store" : "Refunds the full cost")}">Cancel (${t.building.kit ? "kit back" : "full refund"})</button>
      </div>`;
    updatePanelLive();
  } else if (t.building) {
    const b = spec(t.building.type);
    panel.innerHTML = `
      <div class="ptitle">${b.icon} ${b.name}<button class="close" data-act="close">✕</button></div>
      <div class="sub">${terrain}${outpostLine}</div>
      <div id="live"></div>
      <div class="kv"><span>Consumes</span><span>${fmtList(b.consumes, true)}</span></div>
      ${b.heat ? `<div class="kv"><span>Heating</span><span>${ICON.power} up to ${b.heat}/s, most before dawn</span></div>` : ""}
      <div class="kv"><span>Produces</span><span>${makesText(b, t.building.output)}</span></div>
      ${b.pad || t.building.type === "control" ? `<div id="pad-ship"></div>` : ""}
      ${t.building.type === "mine" ? `<div id="ground-notes">${outcropNote(t)}</div>` : ""}
      ${t.building.type === "lab" ? `<div id="lab-analyse">${analyseControl(t)}</div>` : ""}
      ${outputControl(t)}
      ${priorityControl(t)}
      ${whyToggle(b.why)}
      ${b.pad ? "" : `<div class="opt">
        <div class="orow">
          <b>🧱 Regolith shielding</b>
          <button data-act="why" data-key="reinforce" class="whybtn">Why?</button>
          ${t.building.reinforced
            ? `<span class="bonus">✓ Reinforced (−${REINFORCE.radiation}% rad)</span>`
            : t.building.reinforcing > 0 ? `<span class="bonus" id="reinforce-progress"></span>`
            : `<button data-act="reinforce" ${reinforceBlocker(focusSite(), t) ? "disabled" : ""} title="${reinforceBlocker(focusSite(), t) || "Pile regolith over it"}">Reinforce</button>`}
        </div>
        ${t.building.reinforced ? "" : `<div class="ocost">Cost: ${fmtList(REINFORCE.cost)} · ${REINFORCE.work}s of crew work · Radiation −${REINFORCE.radiation}%, no power needed</div>`}
        ${openWhy === "reinforce" ? `<div class="why">${REINFORCE.why}</div>` : ""}
      </div>`}
      <div class="actions">
        ${b.solar ? `<button data-act="clean" ${cleanBlocker(focusSite(), t) ? "disabled" : ""}
          title="${cleanBlocker(focusSite(), t) || `${CLEAN_SECONDS}s of crew work, offline while it's done`}">🧹 Clean panels</button>` : ""}
        <button data-act="demolish" ${demolishBlocker(focusSite(), t) ? "disabled" : ""}
          title="${demolishBlocker(focusSite(), t) || "Refunds 50% of the cost"}">Demolish (50% refund)</button>
      </div>`;
    updatePanelLive();
  } else if (canPlaceOn(focusSite(), t)) {
    panel.innerHTML = `
      <div class="ptitle">🏗️ Build<button class="close" data-act="close">✕</button></div>
      <div class="sub">${terrain}</div>
      ${buildNote(t)}<div id="ground-notes">${surveyNote(t)}</div>${groundShipHtml(t)}
      ${BUILD_ORDER.filter(buildingUnlocked).map((k) => buildOption(k, t)).join("")}`;
  } else {
    const reason = t.terrain === "impassable" ? "Impassable terrain — nothing can be built here."
      : shipOn(focusSite(), t) ? "The ship stands on bare ground: build a Control Center beside it, then a Landing Pad under it."
      : `Too far from an outpost. Build next to an existing structure${buildingUnlocked("rover") ? ", or beside a crewed rover to found a new outpost" : ""}.`;
    panel.innerHTML = `
      <div class="ptitle">${terrain}<button class="close" data-act="close">✕</button></div>
      <p>${reason}</p><div id="ground-notes">${surveyNote(t)}</div>${groundShipHtml(t)}`;
  }
}

// What's known about the ground under discovered regolith, where a rover's
// radar could tell (step 18).
function surveyNote(t) {
  const site = focusSite();
  const out = site.outcrops ? site.outcrops[tileIndex(site, t)] : 0;
  return outcropNote(t) + groundNote(t);
}

// A Science Lab's Analyse samples switch, as the priority buttons, with what
// there is to analyse: the outpost's samples and its docked rovers'.
function analyseControl(t) {
  if (!buildingUnlocked("rover")) return "";
  const on = !!t.building.analyse, o = outpostOf(focusSite(), t);
  const n = o ? sharedSamples(o) : 0;
  const btn = (v, label) => {
    const blocker = analyseBlocker(focusSite(), t, v);
    return `<button data-act="analyse" data-key="${v ? "on" : "off"}" class="prio-btn ${on === v ? "selected" : ""}" aria-pressed="${on === v}" ${blocker && on !== v ? "disabled" : ""}
      title="${v ? `Analyse ${LAB_SAMPLES} samples a second for ${LAB_SAMPLE_CREDITS} credits each` : "Keep the samples, for the station"}">${label}</button>`;
  };
  return `<div class="prio"><div class="kv"><span>🧪 Analyse samples</span><span>${Math.round(n)} here and in docked rovers</span></div>` +
    `<div class="prio-row">${btn(false, "Off")}${btn(true, "On")}</div>` +
    `<div class="ocost">The station pays ${SAMPLE_VALUE} for a sample, more with variety; the Lab ${LAB_SAMPLE_CREDITS}.</div></div>`;
}

// An outcrop's note, and its Take samples button when an outpost's crew can.
function outcropNote(t) {
  const site = focusSite(), out = site.outcrops ? site.outcrops[tileIndex(site, t)] : 0;
  if (!out) return "";
  if (out === 2) return `<div class="ocost">⛰️ Outcrop: sampled.</div>`;
  const s = site.outcrops && outpostsAtOutcrop(site, t).find((o) => o.sampling && o.sampling.tile === tileIndex(site, t));
  const blocker = outpostSampleBlocker(site, t);
  return `<div class="opt"><div class="orow"><b>⛰️ Outcrop</b>` +
    (s ? `<span class="bonus">🧪 being sampled · ${Math.floor(100 * (1 - s.sampling.work / s.sampling.total))}%</span>` : `<button data-act="sample-here" ${blocker ? "disabled" : ""} title="${blocker || `Take ${SAMPLE.yield} samples: ${SAMPLE.work}s of crew time`}">🧪 Take samples</button>`) +
    `</div><div class="ocost">Layered rock worth sampling. Crew at an outpost beside it can walk out; a crewed rover parked beside it can too.</div></div>`;
}

function groundNote(t) {
  const site = focusSite();
  if (t.terrain !== "regolith" || !buildingUnlocked("rover") || !Object.hasOwn(SITES, site.id)) return "";
  return site.fog[tileIndex(site, t)] === 2
    ? `<div class="ocost">📡 Surveyed: no ice down here.</div>`
    : `<div class="ocost">📡 Unsurveyed: there may be ice down there. A crewed rover's radar can tell.</div>`;
}

// Fogged ground in a site's buried ice zone, where it's mapped from orbit.
function orbitalIceNote(t) {
  const site = focusSite();
  if (!Object.hasOwn(SITES, site.id) || !SITES[site.id].orbitalIce) return "";
  if (!site.iceZones.some((z) => hexDistance(t, tileAt(site, z.centre[0], z.centre[1])) <= z.radius)) return "";
  return `<p>🛰️ Radar from orbit has mapped ice buried under these plains: the faint blue. Only a crewed rover's own radar can find exactly where.</p>`;
}

// What building here would do to the outposts: found one, or join two.
function buildNote(t) {
  const near = outpostsNear(focusSite(), t);
  if (!near.length) {
    const hold = foundingHold(focusSite(), t);
    return `<div class="ocost">🚩 Founds a new outpost here, beside the ${hold ? holdName(hold) : "rover"}, paid for from its cargo.</div>`;
  }
  if (near.length > 1) return `<div class="ocost">🔗 Joins ${near.map((o) => o.name).join(" and ")} into one outpost, with shared stores.</div>`;
  return "";
}

// The shortage-priority buttons for a building, if it has a priority and the
// mission allows changing it.
function priorityControl(t) {
  if (!t.building.priority || state.mission.priorities === false) return "";
  const buttons = PRIORITY_ORDER.map((p) => {
    const blocker = priorityBlocker(focusSite(), t, p);
    const on = t.building.priority === p;
    return `<button data-act="priority" data-key="${p}" class="prio-btn ${on ? "selected" : ""}"
      aria-pressed="${on}" ${blocker ? "disabled" : ""} title="${blocker || PRIORITIES[p].tip}">${PRIORITIES[p].name}</button>`;
  }).join("");
  return `<div class="prio"><div class="kv"><span>Priority in a shortage</span></div><div class="prio-row">${buttons}</div></div>`;
}

// An Oxygen Plant's Air / Propellant switch (step 21), as the priority buttons.
const OUTPUT_NAMES = { oxygen: "Air", lox: "Propellant" };
function outputControl(t) {
  const outputs = BUILDINGS[t.building.type].outputs;
  if (!outputs || !buildingUnlocked("tank")) return "";
  const now = t.building.output || outputs[0];
  const buttons = outputs.map((o) => {
    const on = now === o;
    const blocker = on ? null : outputBlocker(focusSite(), t, o);
    return `<button data-act="output" data-key="${o}" class="prio-btn ${on ? "selected" : ""}" aria-pressed="${on}"
      ${blocker ? "disabled" : ""} title="${blocker || (o === "lox" ? "Its oxygen goes to the LOX tanks, for propellant" : "Its oxygen goes into the air")}">${OUTPUT_NAMES[o]}</button>`;
  }).join("");
  const why = BUILDINGS[t.building.type].propellantWhy;
  return `<div class="prio"><div class="kv"><span>Its oxygen goes to</span></div><div class="prio-row">${buttons}</div>` +
    `${now === "lox" && why ? `<div class="ocost">${why}</div>` : ""}</div>`;
}

// Kits for a building type at the outpost a building on tile t would join.
function kitAt(t, key) {
  const o = outpostNear(focusSite(), t);
  return o ? o.kits[key] || 0 : 0;
}

// A build option's refusal, after its cost. "Must touch a Habitat" has a line
// of its own under the option, so it isn't said twice.
const blkText = (key, blocker) => (!blocker || (spec(key).needsHabitat && blocker === "Must touch a Habitat") ? "" : `· ${blocker}`);

function buildOption(key, t) {
  const b = spec(key);
  const blocker = buildBlocker(focusSite(), key, t);
  const bonus = b.bonus && b.bonus[t.terrain];
  return `
    <div class="opt ${blocker ? "blocked" : ""}">
      <div class="orow">
        <b>${b.icon} ${b.name}</b>
        <button data-act="why" data-key="${key}" class="whybtn">Why?</button>
        <button data-act="build" data-key="${key}" ${blocker ? "disabled" : ""}>Build</button>
      </div>
      <div class="ocost">Cost: ${kitAt(t, key) ? `🎁 a kit from Earth (${kitAt(t, key)} here)` : fmtList(b.cost)} · ${b.work}s to build <span class="blk">${blkText(key, blocker)}</span></div>
      <div class="ocost">Uses: ${fmtList(b.consumes, true)}${b.heat ? ` + heating up to ${ICON.power} ${b.heat}/s, most before dawn` : ""} → Makes: ${makesText(b)}${b.solar ? " (× daylight)" : ""}</div>
      ${bonus ? `<div class="bonus">★ ${TERRAIN[t.terrain].name} bonus: ×${bonus} output</div>` : ""}
      ${b.needsHabitat ? `<div class="ocost">Must touch a Habitat</div>` : ""}
      ${openWhy === key ? `<div class="why">${b.why}</div>` : ""}
    </div>`;
}

// ---------- Rover panel ----------
// The rover's state, its charging priority, and driving: "Drive…" enters
// drive mode, where the map previews the path to the tile under the pointer;
// a click picks the destination, and "Drive here" confirms it. Esc leaves.
const selectedVehicle = () => (ui.vehicle === null ? null : state.vehicles[ui.vehicle]);

function renderRoverPanel(panel) {
  const v = selectedVehicle();
  panelKind = "rover";
  panel.hidden = false;
  const b = spec("rover");
  panel.innerHTML = `
    <div class="ptitle">${b.icon} ${state.vehicles.length > 1 ? roverName(v) : b.name}<button class="close" data-act="close">✕</button></div>
    <div class="sub" id="rover-where"></div>
    <div id="live"></div>
    ${state.mission.priorities === false ? "" : `<div class="prio"><div class="kv"><span>Charging priority in a shortage</span></div><div class="prio-row">${
      PRIORITY_ORDER.map((p) => `<button data-act="vpriority" data-key="${p}" class="prio-btn ${v.priority === p ? "selected" : ""}"
        aria-pressed="${v.priority === p}" title="${PRIORITIES[p].tip}">${PRIORITIES[p].name}</button>`).join("")}</div></div>`}
    <div class="actions">
      ${ui.driving
        ? `<button data-act="drive-cancel">Cancel</button>`
        : `<button data-act="drive-mode">🧭 Drive…</button>`}
      <button data-act="stop">⏹ Stop</button>
      <button data-act="survey">📡 Survey</button>
      <button data-act="sample">🧪 Sample</button>
      <label class="follow"><input type="checkbox" data-act="follow" ${ui.follow === v.id ? "checked" : ""}> Follow</label>
    </div>
    <div id="drive-plan"></div>
    <div id="rover-crew"></div>
    <div id="rover-cargo"></div>
    <div id="rover-robotic"></div>
    ${whyToggle(b.why)}`;
  updateRoverLive();
}

// Set an element's HTML, keeping the nodes already there wherever they still
// fit: only changed text and attributes are touched. The live parts of a panel
// (health, supplies, cargo) change many times a second, and replacing a button
// under the pointer between its press and its release loses the click.
function setHtml(el, html) {
  if (!el || el.dataset.html === html) return;
  el.dataset.html = html;
  const tpl = document.createElement("template");
  if (!el.childNodes || !tpl.content) { el.innerHTML = html; return; }   // the tests' stand-in DOM
  tpl.innerHTML = html;
  morphChildren(el, tpl.content);
}

// What a control does: a node is kept for another only when they'd do the same
// thing, so a press never lands on a button that now acts on someone else.
const ACTION_ATTRS = ["data-act", "data-key", "data-kind", "data-from", "data-to", "data-member", "data-site", "data-outpost", "data-thumb", "id"];
function sameNode(a, b) {
  if (a.nodeType !== b.nodeType) return false;
  if (a.nodeType !== 1) return true;
  return a.tagName === b.tagName && ACTION_ATTRS.every((k) => a.getAttribute(k) === b.getAttribute(k));
}

function morphChildren(into, from) {
  const want = [...from.childNodes], have = [...into.childNodes];
  want.forEach((w, i) => {
    const h = have[i];
    if (!h) into.appendChild(w);
    else if (!sameNode(h, w)) into.replaceChild(w, h);
    else if (h.nodeType !== 1) { if (h.nodeValue !== w.nodeValue) h.nodeValue = w.nodeValue; }
    else {
      for (const { name } of [...h.attributes]) if (!w.hasAttribute(name)) h.removeAttribute(name);
      for (const { name, value } of [...w.attributes]) if (h.getAttribute(name) !== value) h.setAttribute(name, value);
      if (h.tagName === "BUTTON" || h.tagName === "INPUT") h.disabled = w.hasAttribute("disabled");
      morphChildren(h, w);
    }
  });
  for (const h of have.slice(want.length)) if (h.parentNode === into) into.removeChild(h);
}

const RES_NAME = Object.fromEntries(RESOURCES.map((r) => [r.key, r.name]));

// What a hold's panel lists: everything with a mass, but methane and LOX only
// in missions with propellant, or when some is aboard.
const cargoKeys = (cargo) => Object.keys(MASS).filter((k) =>
  !PROPELLANT.includes(k) || buildingUnlocked("tank") || (cargo[k] || 0) > 0);
const CARGO_STEP = 50;   // units a Load or Unload button moves
// What a Load button moves: CARGO_STEP, or less to fill the last of the hold
// (`free`, in game mass) or take the last the outpost has. Never under 1:
// then the full step, so the blocker says why.
function loadStep(k, free, have) {
  const n = Math.min(CARGO_STEP, Math.floor(free / MASS[k] + 1e-9), Math.floor(have + 1e-9));
  return n >= 1 ? n : CARGO_STEP;
}
// What an Unload button moves: CARGO_STEP or what's aboard, and for methane
// and LOX no more than the outpost's tanks have room for.
function unloadStep(k, aboard, dock) {
  let n = Math.min(CARGO_STEP, aboard);
  if (dock && PROPELLANT.includes(k)) n = Math.min(n, Math.floor(dock.tankCapacity[k] - dock.resources[k] + 1e-9));
  return n > 1e-9 ? n : Math.min(CARGO_STEP, aboard) || CARGO_STEP;
}
const roverLoadStep = (v, k) => (dockOf(v) ? loadStep(k, holdFree(v), dockOf(v).resources[k] || 0) : CARGO_STEP);
const shipLoadStep = (ship, k) => (shipDock(ship) ? loadStep(k, shipHoldFree(ship), shipDock(ship).resources[k] || 0) : CARGO_STEP);

// The Robotic upgrade: what it does, and the button to buy it.
function roverRoboticHtml(v) {
  if (v.autonomous) return `<div class="opt"><div class="kv"><span>🤖 Robotic</span><span class="bonus">✓ Drives, loads and unloads itself</span></div></div>`;
  const blocker = automateBlocker(v);
  return `<div class="opt"><div class="orow rover-row"><b>🤖 Robotic upgrade</b>` +
    `<button data-act="automate" ${blocker ? "disabled" : ""} title="${blocker || "Lets it drive, load and unload with nobody aboard"}">Upgrade</button></div>` +
    `<div class="ocost">Cost: ${fmtList(ROVER.robotic)} · then it drives, loads and unloads with nobody aboard, over explored ground</div></div>`;
}

// Who's aboard (Leave), and at the dock who could be (Board).
function roverCrewHtml(v) {
  const dock = dockOf(v);
  const btn = (act, m, label, blocker) =>
    `<button data-act="${act}" data-key="${m.arrival}" ${blocker ? "disabled" : ""} title="${blocker || label}">${label}</button>`;
  const aboard = crewIn(v);
  // Beside another parked rover, crew can move across: from here to it, or
  // from it to here.
  const beside = roversBeside(v);
  const move = (m, from, to, label) =>
    `<button data-act="transfer" data-key="${m.arrival}" data-from="${from.id}" data-to="${to.id}" ${transferBlocker(from, to, m) ? "disabled" : ""} title="${transferBlocker(from, to, m) || label}">${label}</button>`;
  const rows = aboard.map((m) => `<div class="orow rover-row"><span>👨‍🚀 ${m.name} · health ${Math.ceil(m.health)}</span>` +
    `<span class="cargo-btns">${beside.map((o) => move(m, v, o, `To ${roverName(o)}`)).join("")}${btn("leave", m, "Leave", leaveBlocker(v, m))}</span></div>`);
  if (dock) for (const m of crewAt(dock)) rows.push(`<div class="orow rover-row"><span>${m.name} · at the outpost</span>${btn("board", m, "Board", boardBlocker(v, m))}</div>`);
  for (const o of beside) for (const m of crewIn(o)) rows.push(`<div class="orow rover-row"><span>${m.name} · in ${roverName(o)}</span>${move(m, o, v, "Bring aboard")}</div>`);
  // How long the supplies last one crew member, the same whoever's aboard,
  // and with two aboard, half that.
  const one = suppliesLast(v, 1);
  const lastLine = one.lasts <= 0
    ? `<div class="ocost warn-text">No ${one.first} aboard: load water, food and oxygen before anyone boards.</div>`
    : `<div class="ocost ${aboard.length && one.lasts / aboard.length < 30 ? "warn-text" : ""}">Supplies aboard last ${fmtMinSec(one.lasts)} for one crew member` +
      `${aboard.length > 1 ? `, ${fmtMinSec(one.lasts / aboard.length)} for the ${aboard.length} aboard` : ""} (${one.first} runs out first)</div>`;
  const supplies = aboard.length ? lastLine
    : `${lastLine}<div class="ocost">${v.autonomous ? "Nobody aboard: robotic, it drives itself over explored ground."
      : "Nobody aboard: it can't drive without crew, or the Robotic upgrade."}</div>`;
  return `<div class="opt"><div class="kv"><span>Crew aboard (${aboard.length}/${ROVER.seats})</span></div>${rows.join("")}${supplies}</div>`;
}

// The hold: what's aboard, what's waiting to be moved, and the buttons.
function roverCargoHtml(v) {
  const dock = dockOf(v);
  const used = ROVER.hold - holdFree(v);
  const pct = Math.min(100, Math.round((100 * used) / ROVER.hold));
  const rows = cargoKeys(v.cargo).map((k) => {
    const n = v.cargo[k] || 0;
    const load = cargoBlocker(v, "load", k, roverLoadStep(v, k)), unload = cargoBlocker(v, "unload", k, unloadStep(k, n, dockOf(v)));
    const lasts = Object.hasOwn(CREW_NEEDS, k) && n > 0 ? ` <span class="prog" title="How long it lasts one crew member">· ${fmtMinSec(supplyLasts(v, k))}</span>` : "";
    return `<div class="orow rover-row"><span>${ICON[k]} ${RES_NAME[k]} ${fmt(n)}${lasts}</span>
      <span class="cargo-btns">
        <button data-act="cargo" data-kind="load" data-key="${k}" ${load ? "disabled" : ""} title="${load || `Load ${roverLoadStep(v, k)}`}">+${CARGO_STEP}</button>
        <button data-act="cargo" data-kind="unload" data-key="${k}" ${unload ? "disabled" : ""} title="${unload || `Unload ${Math.max(1, Math.round(unloadStep(k, n, dock)))}`}">−${CARGO_STEP}</button>
      </span></div>`;
  });
  return `<div class="opt"><div class="kv"><span>Hold</span><span>${fmt(used)} / ${fmt(ROVER.hold)}${crewIn(v).length ? ` (${crewIn(v).length * ROVER.seatHold} for seats)` : ""}</span></div>
    <div class="bar"><div class="fill ${pct > 95 ? "warn" : ""}" style="width:${pct}%"></div></div>
    ${rows.join("")}
    ${samplesRowHtml(v, "cargo", cargoBlocker(v, "load", "samples", 1), cargoBlocker(v, "unload", "samples", 1))}
    ${dock ? "" : `<div class="ocost">Park next to an outpost's building to load or unload.</div>`}</div>`;
}

// The first unsampled outcrop next to a parked rover, or null.
function outcropBeside(v) {
  if (!onMap(v) || v.route) return null;
  const site = vehicleSite(v);
  return neighbors(site, vehicleTile(v)).find((n) => site.outcrops[tileIndex(site, n)] === 1 && isDiscovered(site, n)) || null;
}

// A hold's samples: how many, from how many sites, and buttons to move them all.
function samplesRowHtml(h, act, loadBlocker, unloadBlocker) {
  if (!buildingUnlocked("rover")) return "";
  const n = samplesCount(h.samples), sites = samplesSites(h.samples);
  return `<div class="orow rover-row"><span>🧪 Samples ${Math.round(n)}${n ? ` from ${sites === 1 ? "one site" : `${sites} sites`}` : ""}</span>
    <span class="cargo-btns">
      <button data-act="${act}" data-kind="load" data-key="samples" ${loadBlocker ? "disabled" : ""} title="${loadBlocker || "Load every sample at the outpost"}">+all</button>
      <button data-act="${act}" data-kind="unload" data-key="samples" ${unloadBlocker ? "disabled" : ""} title="${unloadBlocker || "Unload every sample"}">−all</button>
    </span></div>`;
}

// "about 12 s" for game seconds.
const fmtSeconds = (s) => `about ${Math.max(1, Math.round(s))} s`;
// "2 min 05 s" (or "45 s") for game seconds, rounded down.
function fmtMinSec(s) {
  const t = Math.max(0, Math.floor(s + 1e-9)), m = Math.floor(t / 60), r = t % 60;
  return m ? `${m} min ${String(r).padStart(2, "0")} s` : `${r} s`;
}
const chargePct = (x) => Math.round((100 * x) / ROVER.battery);

function updateRoverLive() {
  const v = selectedVehicle();
  const live = $("live");
  if (v && !onMap(v)) return selectTile(null);   // it's gone into a ship's hold
  if (!v || !live) return;
  const dock = dockOf(v);
  $("rover-where").textContent = v.route ? "On the move" : dock ? `Docked at ${dock.name}` : "Parked out on its own";
  const full = v.charge >= ROVER.battery - 1e-9;
  const status = v.survey
    ? `📡 Surveying · ${Math.floor(100 * (1 - v.survey.work / v.survey.total))}%${crewIn(v).some((m) => !m.retired) ? "" : " · waiting for working crew aboard"}`
    : v.sampling
    ? `🧪 Taking samples · ${Math.floor(100 * (1 - v.sampling.work / v.sampling.total))}%${crewIn(v).some((m) => !m.retired) ? "" : " · waiting for working crew aboard"}`
    : v.route
    ? `🚙 Driving · ${v.route.path.length} tile${v.route.path.length > 1 ? "s" : ""} to go`
    : full ? "✅ Parked · fully charged"
    : dock ? (v.priority === "off" ? "💤 Parked · charging switched off"
      : v.level > 0 ? `🔌 Charging from the outpost${v.level < 0.99 ? ` at ${Math.round(v.level * 100)}% (power short)` : ""}`
      : "⚡ Parked · the outpost has no power to spare")
    : daylight(localSolTime(focusSite())) > 0 ? "☀️ Parked · charging in the sun" : "🌑 Parked · waiting for sunlight";
  const pct = chargePct(v.charge);
  live.innerHTML = `<div class="kv"><span>Status</span><span>${status}</span></div>` +
    `<div class="kv"><span>Charge</span><span>⚡ ${pct}% · enough for ${Math.floor(v.charge / ROVER.energyPerTile)} tiles</span></div>` +
    `<div class="bar"><div class="fill ${pct < 20 ? "crit" : pct < 50 ? "warn" : ""}" style="width:${pct}%"></div></div>`;
  const drive = document.querySelector('#panel button[data-act="drive-mode"]');
  if (drive) { drive.disabled = !!v.route; drive.title = v.route ? "On the move: stop it first" : "Pick a destination on the map"; }
  const surveyBtn = document.querySelector('#panel button[data-act="survey"]');
  if (surveyBtn) {
    const blocker = surveyBlocker(v);
    surveyBtn.disabled = !!blocker;
    surveyBtn.title = blocker || `Map the ground within ${SURVEY.radius} tiles for buried ice: ${SURVEY.work}s of crew time, ${chargePct(SURVEY.energy)}% of the charge`;
  }
  const sampleBtn = document.querySelector('#panel button[data-act="sample"]');
  if (sampleBtn) {
    const t = outcropBeside(v);
    const blocker = t ? sampleBlocker(v, vehicleSite(v), t) : "Park next to an outcrop (⛰️)";
    sampleBtn.disabled = !!blocker;
    sampleBtn.title = blocker || `Take ${SAMPLE.yield} samples from the outcrop beside it: ${SAMPLE.work}s of crew time`;
  }
  const stopBtn = document.querySelector('#panel button[data-act="stop"]');
  if (stopBtn) { stopBtn.disabled = !!stopBlocker(v); stopBtn.title = stopBlocker(v) || "Stops at the next tile"; }
  if (ui.driving && v.route) ui.driving = false;   // it set off: nothing left to plan
  // Follow mode can start or stop outside the panel (panning by hand ends it).
  const follow = document.querySelector('#panel input[data-act="follow"]');
  if (follow) follow.checked = ui.follow === v.id;
  setHtml($("rover-crew"), roverCrewHtml(v));
  setHtml($("rover-cargo"), roverCargoHtml(v));
  setHtml($("rover-robotic"), roverRoboticHtml(v));
  renderDrivePlan();
}

// The drive being planned: to the picked tile, or else the one under the pointer.
function renderDrivePlan() {
  const box = $("drive-plan");
  if (!box) return;
  const v = selectedVehicle();
  if (!ui.driving) { box.innerHTML = ""; return; }
  const t = ui.target || ui.hovered;
  const plan = t ? previewPlan(v, t) : null;
  const crew = crewIn(v).length;
  const what = !plan ? "Click a tile on the map to drive there. Esc cancels."
    : plan.blocker ? `<span class="warn-text">${plan.blocker}</span>`
    : `${plan.path.length} tile${plan.path.length > 1 ? "s" : ""} · ${fmtSeconds(plan.seconds)} · uses ${chargePct(plan.energy)}% of the charge` +
      (plan.estimate ? " · an estimate: the way crosses unexplored ground" : "");
  // Short of supplies for the drive: a warning, which a second click overrides.
  const short = plan && !plan.blocker && plan.short.length
    ? `<div class="ocost warn-text">Not enough supplies aboard for ${crew} crew: ${plan.short.map((k) =>
        `${RES_NAME[k].toLowerCase()} ${fmt(plan.supplies[k])} needed, ${fmt(v.cargo[k] || 0)} aboard`).join("; ")}</div>`
    : "";
  const label = short && ui.override ? "Drive anyway" : "Drive here";
  setHtml(box, `<div class="opt"><div class="ocost">${ui.target ? "" : "Pointing at: "}${what}</div>${short}` +
    (ui.target ? `<div class="actions"><button data-act="drive-go" data-short="${short ? 1 : ""}" ${plan && !plan.blocker ? "" : "disabled"} title="${plan && plan.blocker ? plan.blocker : label}">${label}</button></div>` : "") +
    "</div>");
}

// A route to preview, remembered while the rover and the tile stay the same,
// so the map and the panel don't search for it every frame.
let previewCache = { key: "", plan: null };
function previewPlan(v, t) {
  const site = focusSite();
  const key = `${v.id}|${v.tile}|${!!v.route}|${Math.floor(v.charge)}|${tileIndex(site, t)}|${state.outposts.map((o) => o.tiles.length).join(",")}` +
    `|${crewIn(v).length}|${Object.values(v.cargo).map(Math.floor).join(",")}|${exploredShare(site)}`;
  if (previewCache.key !== key) previewCache = { key, plan: planRoute(v, site, t) };
  return previewCache.plan;
}

// Refresh parts of the panel that change every tick.
function updatePanelLive() {
  refreshPanel();
  applyViewOnly();
}

// ---------- View only (D3) ----------
// The command layer refuses actions where nobody's there (presenceBlocker()
// in js/commands.js). The panel says so up front: a banner, and every action
// greyed out with the reason. Looking, explaining and renaming stay open.
const FREE_ACTIONS = ["close", "why", "rename", "stop", "transfer", "cargo", "ship-map"];
// The panel's buttons for RELAY_KINDS (js/commands.js), which a relay lets through.
const RELAY_ACTS = ["priority", "output", "analyse", "vpriority", "ship-fuel", "ship-fly", "ship-cargo"];  // a transfer is acted on by the crew moving, wherever the panel is
// And those retired crew can use (RETIRED_KINDS): switching, and moving themselves.
const RETIRED_ACTS = [...RELAY_ACTS, "board", "leave", "ship-board", "ship-leave", "drive-mode", "drive-go", "drive-cancel"];

function viewOnlyReason() {
  if (ui.vehicle !== null) {
    const v = selectedVehicle();
    const drive = presenceBlocker({ kind: "drive" }, null, null, v);
    // Retired crew aboard may drive it, but nothing more (a survey stands for the rest).
    return drive || (presenceBlocker({ kind: "survey" }, null, null, v) === RETIRED_ONLY ? RETIRED_ONLY : null);
  }
  const t = ui.selected;
  if (!t || !isDiscovered(focusSite(), t)) return null;
  return presenceBlocker({ kind: t.building ? "demolish" : "build" }, focusSite(), t, null);
}

function applyViewOnly() {
  const panel = $("panel");
  const reason = panel.hidden ? null : viewOnlyReason();
  // Crew are back (a rover docked where they are, say), or the reason has
  // changed (the relay has reached orbit): redraw the panel, which drops the
  // banner and gives every button its own state again.
  const mode = reason ? `${reason}|${relayActive()}` : "";
  if (panel.innerHTML.includes('class="view-only"') && panel.dataset.viewOnly !== mode) drawPanel();
  if (!reason) return;
  if (!panel.innerHTML.includes('class="view-only"')) {
    panel.dataset.viewOnly = mode;
    const title = panel.querySelector(".ptitle");
    if (title && typeof title.insertAdjacentHTML === "function") {
      title.insertAdjacentHTML("afterend", reason === RETIRED_ONLY
        ? `<div class="view-only">🏁 Only retired crew here: they can switch things, but building, repairs and other crew jobs need working crew.</div>`
        : relayActive()
        ? `<div class="view-only">📡 Through the relay: you can switch things here, but building, repairs and other crew jobs need people.</div>`
        : `<div class="view-only">👁 View only: ${reason.toLowerCase()}. Bring crew here to act.</div>`);
    }
  }
  for (const b of panel.querySelectorAll("button[data-act]")) {
    if (FREE_ACTIONS.includes(b.dataset.act)) continue;
    if (reason === RETIRED_ONLY && RETIRED_ACTS.includes(b.dataset.act)) continue;   // the button keeps its own state
    if (relayActive() && RELAY_ACTS.includes(b.dataset.act)) continue;
    b.disabled = true;
    b.title = reason;
  }
}

// What a building's panel is drawn for that can change under it: its
// outpost (a merge or a rename) and whether it's reinforced (the reinforce
// section becomes a plain line). A change redraws the panel.
function panelOutpostKey(t) {
  const o = t && t.building && outpostOf(focusSite(), t);
  return o ? `${o.id}|${o.name}|${!!t.building.reinforced}` : "";
}

function refreshPanel() {
  if (ui.vehicle !== null) return updateRoverLive();
  const t = ui.selected;
  if (panelKind === "site" && t && !t.building) {   // a finished Rover leaves its tile as a vehicle: show it
    const v = vehicleOn(focusSite(), t);
    if (v) return selectVehicle(v.id);
  }
  if (panelKindOf(t) !== panelKind) return renderPanel();
  if (t.building) {
    if (($("panel").dataset.outpost || "") !== panelOutpostKey(t)) return renderPanel();   // merged, renamed or reinforced since
    const live = $("live");
    if (!live) return;
    const lv = t.building.level ?? 1;
    const bld = t.building;
    if (bld.construct > 0) {
      live.innerHTML = `<div class="kv"><span>Status</span><span>🔨 ${Math.floor(100 * jobProgress(bld, "construct"))}% · ${workText(bld, "construct", "being built")}</span></div>` +
        `<div class="kv"><span>Work left</span><span>${Math.ceil(bld.construct)}s of crew time</span></div>`;
      const cbtn = document.querySelector('#panel button[data-act="cancel"]');
      if (cbtn) cbtn.disabled = !!cancelBlocker(focusSite(), t);
      return;
    }
    const status = bld.disabled > 0 ? `🔧 Damaged · repairs ${Math.floor(100 * jobProgress(bld, "repair"))}% done · ${workText(bld, "repair", "being repaired")}`
      : bld.cleaning > 0 && beingWorked(bld, "clean") ? `🧹 Being cleaned by ${bld.working.clean} · ${Math.floor(100 * jobProgress(bld, "clean"))}% done`
      : t.building.priority === "off" ? "💤 Switched off"
      : lv < 0.99 ? `⚡ Short of inputs — running at ${Math.round(lv * 100)}%` : "✅ Running";
    const b = spec(t.building.type);
    const mult = outputMultiplier(outpostOf(focusSite(), t), t);
    const actual = Object.entries(b.produces)
      .map(([k, v]) => `${ICON[k === "oxygen" && t.building.output === "lox" ? "lox" : k]} ${(v * mult * (t.building.disabled > 0 ? 0 : k === "power" ? 1 : lv)).toFixed(1)}/s`).join("  ") +
      (analysing(outpostOf(focusSite(), t), t) ? ` + ${ICON.credits} ${(LAB_SAMPLES * LAB_SAMPLE_CREDITS).toFixed(1)}/s from samples` : "");
    const dust = b.solar
      ? `<div class="kv"><span>Dust on panels</span><span>${Math.round(t.building.dust * 100)}%${Math.round(t.building.dust * 100) ? ` · output −${Math.round(t.building.dust * 100)}%` : ""}` +
        `${t.building.cleaning > 0 && !beingWorked(t.building, "clean") ? " · cleaning queued" : ""}</span></div>`
      : "";
    let temp = "";
    if (t.building.tempK !== undefined) {
      const T = t.building.tempK;
      const trend = T >= SETPOINT_K - 0.05 ? "holding"
        : (t.building.heatDelivered || 0) >= heatingDemand(t, outsideTempK(localSolTime(focusSite()))) - 1e-6 ? "rewarming" : "cooling";
      // A Greenhouse's crop minds only frost; a Lab stops below COLD_K, and a
      // Habitat's sleepers suffer.
      const warn = t.building.type === "greenhouse" ? (T < FROST_K ? " · ❄️ frost!" : "")
        : T < COLD_K ? (t.building.type === "lab" ? " · too cold to work" : " · too cold") : "";
      temp = `<div class="kv"><span>Temperature</span><span>🌡️ ${fmtC(T)} · ${trend}${warn}</span></div>`;
      if (t.building.crop !== undefined) {
        temp += `<div class="kv"><span>Crop</span><span>${Math.round(t.building.crop * 100)}%${t.building.crop < 1 ? (T >= FROST_K ? " · regrowing" : " · freezing") : ""}</span></div>`;
      }
    }
    const drawing = powerDemand(t) > 0 ? `${ICON.power} ${(powerDemand(t) * lv).toFixed(1)}/s` : "";
    live.innerHTML = `<div class="kv"><span>Status</span><span>${status}</span></div>` +
      (actual ? `<div class="kv"><span>Output now</span><span>${actual}</span></div>` : "") +
      (drawing ? `<div class="kv"><span>Drawing now</span><span>${drawing}${b.heat ? " incl. heating" : ""}</span></div>` : "") + temp + dust;
    setHtml($("pad-ship"), padHtml(t));
    if (t.building.type === "mine") setHtml($("ground-notes"), outcropNote(t));
    if (t.building.type === "lab") setHtml($("lab-analyse"), analyseControl(t));   // samples come and go
    const rbtn = document.querySelector('#panel button[data-act="reinforce"]');
    if (rbtn) {
      const blocker = reinforceBlocker(focusSite(), t);
      rbtn.disabled = !!blocker;
      rbtn.title = blocker || "Pile regolith over it";
    }
    const rprog = $("reinforce-progress");
    if (rprog) {
      rprog.textContent = bld.reinforcing > 0
        ? `🧱 ${Math.floor(100 * jobProgress(bld, "reinforce"))}% · ${workText(bld, "reinforce", "being done")}`
        : "✓ Reinforced";
    }
    const dbtn = document.querySelector('#panel button[data-act="demolish"]');
    if (dbtn) {
      const blocker = demolishBlocker(focusSite(), t);
      dbtn.disabled = !!blocker;
      dbtn.title = blocker || "Refunds 50% of the cost";
    }
    const cbtn = document.querySelector('#panel button[data-act="clean"]');
    if (cbtn) {
      const blocker = cleanBlocker(focusSite(), t);
      cbtn.disabled = !!blocker;
      cbtn.title = blocker || `Offline for ${CLEAN_SECONDS}s, then the dust is gone`;
    }
  } else {
    setHtml($("pad-ship"), groundShip(t) ? shipHtml(groundShip(t)) : "");
    setHtml($("ground-notes"), surveyNote(t));   // an outcrop being sampled, then sampled; a survey
    // Update affordability of build options without losing the open "Why?"
    for (const btn of document.querySelectorAll('#panel button[data-act="build"]')) {
      const blocker = buildBlocker(focusSite(), btn.dataset.key, t);
      btn.disabled = !!blocker;
      const opt = btn.closest(".opt");
      opt.classList.toggle("blocked", !!blocker);
      opt.querySelector(".blk").textContent = blkText(btn.dataset.key, blocker);
    }
  }
}

// Panel buttons. Anything that changes the game is a command through act()
// (js/commands.js); the panel only words the result.
$("panel").addEventListener("click", (e) => {
  if (e.target.dataset && e.target.dataset.act === "follow") {
    ui.follow = e.target.checked ? ui.vehicle : null;
    return;
  }
  const btn = e.target.closest("button");
  if (!btn) return;
  const t = ui.selected;
  const action = btn.dataset.act;
  if (action === "close") return selectTile(null);
  if (action === "why") { openWhy = openWhy === btn.dataset.key ? null : btn.dataset.key; return renderPanel(); }
  if (action === "rename") return renameFocus(Number(btn.dataset.key));
  if (ui.vehicle !== null) return roverAction(action, btn);
  if (!t) return;
  const site = focusSite();
  const where = { site: state.sites.indexOf(site), tile: tileIndex(site, t) };
  if (action.startsWith("ship-")) return shipAction(btn);
  // A switch's current setting, clicked again, does nothing: no command, no
  // "Already off" from Watney.
  const b = t.building, key = btn.dataset.key;
  if (b && ((action === "priority" && b.priority === key)
    || (action === "output" && (b.output || BUILDINGS[b.type].outputs?.[0]) === key)
    || (action === "analyse" && !!b.analyse === (key === "on")))) return;
  const command =
    action === "build" ? { kind: "build", ...where, type: btn.dataset.key }
    : action === "priority" ? { kind: "priority", ...where, to: btn.dataset.key }
    : action === "output" ? { kind: "output", ...where, to: btn.dataset.key }
    : action === "analyse" ? { kind: "analyse", ...where, on: btn.dataset.key === "on" }
    : { kind: action, ...where };
  const name = t.building && BUILDINGS[t.building.type].name;   // before a demolish or cancel clears it
  const refused = act(command);
  if (refused) {
    say(refused, "bad");
    return renderPanel();
  }
  if (action === "build") {
    say(`Construction started on the ${BUILDINGS[btn.dataset.key].name}. ${BUILDINGS[btn.dataset.key].work}s of work.`, "good");
    // The HUD follows to the outpost it's part of, as clicking it would: a
    // building that founds a camp shows the camp's empty stores.
    const o = outpostOf(focusSite(), t);
    if (o) { ui.outpost = o.id; ui.hudRover = null; }
  } else if (action === "reinforce") {
    say(`Regolith shielding queued for the ${name}.`, "good");
  } else if (action === "clean") {
    say("Panel cleaning queued. The array goes offline while someone's on it.", "good");
  } else if (action === "cancel") {
    say("Construction cancelled. Everything went back into storage.", "good");
  }
  if (action === "cancel") selectTile(null);
  else renderPanel();
  updateHud();   // act() has recomputed the flows: show them, even while paused
});

// Ask for an outpost's new name.
function renameFocus(id) {
  const o = state.outposts[id];
  const name = window.prompt("Name this outpost:", o.name);
  if (name === null) return;
  const refused = act({ kind: "rename", outpost: id, name });
  if (refused) say(refused, "bad");
  renderPanel();
  updateHud();
}

// ---------- The ship on a pad ----------
// A pad's panel shows the ship on it, or the one bound for it, and whether
// ships can land; a Control Center's says whether it's guiding them in.

function padHtml(t) {
  const site = focusSite(), o = outpostOf(site, t);
  if (t.building.type === "control") {
    const ok = o && landingControl(o);
    return `<div class="kv"><span>Landings</span><span>${ok ? "✅ Guiding ships in to free pads" : `<span class="warn-text">Needs power: no ship can land here</span>`}</span></div>`;
  }
  const ship = shipOn(site, t);
  const control = o && landingControl(o) ? "" : `<div class="ocost warn-text">No working Control Center at this outpost: ships can't land.</div>`;
  if (!ship) return `<div class="kv"><span>Pad</span><span>Empty</span></div>${control}`;
  if (ship.status === "station") {
    return `<div class="kv"><span>Pad</span><span>Kept for ${shipName(ship)}, at the station: back in ${Math.max(0, Math.ceil((ship.eta - state.tick) * SIM_STEP))} s</span></div>${control}`;
  }
  if (ship.status === "inbound" || ship.status === "hop") {
    const what = ship.status === "hop" ? `${shipName(ship)}, from ${siteLabel(ship.from)},` : `a ${ship.label}`;
    return `<div class="kv"><span>Pad</span><span>Reserved: ${what} lands in ${Math.max(0, Math.ceil((ship.eta - state.tick) * SIM_STEP))} s</span></div>${control}`;
  }
  return shipHtml(ship);
}

// A pioneer ship stands on bare ground (D7) until its pad goes under it: its
// tile's panel shows it, as a pad's would.
function groundShip(t) {
  const ship = t && !t.building ? shipOn(focusSite(), t) : null;
  return ship && ship.status === "landed" ? ship : null;
}

function groundShipHtml(t) {
  const ship = groundShip(t);
  return ship ? `<div id="pad-ship">${shipHtml(ship)}</div>` : "";
}

const fillBar = (n, cap, cls = "") =>
  `<div class="bar"><div class="fill ${cls}" style="width:${Math.min(100, Math.round((100 * n) / cap))}%"></div></div>`;

function shipHtml(ship) {
  const kind = SHIPS[ship.kind], cap = kind.tankCap;
  const used = shipCargoMass(ship);
  const rows = cargoKeys(ship.cargo).map((k) => {
    const n = ship.cargo[k] || 0;
    const load = shipCargoBlocker(ship, "load", k, shipLoadStep(ship, k)), unload = shipCargoBlocker(ship, "unload", k, unloadStep(k, n, shipDock(ship)));
    return `<div class="orow rover-row"><span>${ICON[k]} ${RES_NAME[k]} ${fmt(n)}</span>
      <span class="cargo-btns">
        <button data-act="ship-cargo" data-kind="load" data-key="${k}" ${load ? "disabled" : ""} title="${load || `Load ${shipLoadStep(ship, k)}`}">+${CARGO_STEP}</button>
        <button data-act="ship-cargo" data-kind="unload" data-key="${k}" ${unload ? "disabled" : ""} title="${unload || `Unload ${Math.max(1, Math.round(unloadStep(k, n, shipDock(ship))))}`}">−${CARGO_STEP}</button>
      </span></div>`;
  });
  return `<div class="opt"><div class="kv"><span>🚀 ${shipName(ship)}</span><span>Landed</span></div>
    <div class="kv"><span>Methane</span><span>${fmt(ship.tanks.methane)} / ${fmt(cap.methane)}</span></div>${fillBar(ship.tanks.methane, cap.methane)}
    <div class="kv"><span>LOX</span><span>${fmt(ship.tanks.lox)} / ${fmt(cap.lox)}</span></div>${fillBar(ship.tanks.lox, cap.lox)}
    ${ship.damage > 0 ? `<div class="ocost warn-text">🔧 Damaged in a hard landing: ${Math.ceil(ship.damage)} s of repairs left. ${
      shipDock(ship) && crewAt(shipDock(ship)).some((m) => !m.retired) ? "Crew at the outpost repair it, as they do a building." : "Nobody's at the outpost to repair it: it needs working crew here."}</div>` : ""}
    ${PROPELLANT.every((k) => ship.tanks[k] <= cap[k] * ARRIVAL_PROPELLANT + 1e-6) ? `<div class="ocost">It came down with its tanks nearly empty: the propellant to leave has to be made here.</div>` : ""}
    ${pumpHtml(ship)}
    <div class="kv"><span>Hold</span><span>${fmt(used)} / ${fmt(kind.hold)}</span></div>${fillBar(used, kind.hold, used > 0.95 * kind.hold ? "warn" : "")}
    ${rows.join("")}
    ${samplesRowHtml(ship, "ship-cargo", shipCargoBlocker(ship, "load", "samples", 1), shipCargoBlocker(ship, "unload", "samples", 1))}
    <div class="ocost">What's aboard counts as the outpost's stores: it's drawn on once the outpost's own runs out.</div>
    ${shipCrewHtml(ship)}
    ${shipRoversHtml(ship)}
    ${shipFlyHtml(ship)}</div>`;
}

const actBtn = (act, key, label, blocker, extra = "") =>
  `<button data-act="${act}" data-key="${key}" ${extra} ${blocker ? "disabled" : ""} title="${blocker || label}">${label}</button>`;

// Who's aboard (Leave), and at the pad's outpost who could be (Board).
function shipCrewHtml(ship) {
  const aboard = crewAboardShip(ship), dock = shipDock(ship);
  // Crew of the outpost who sleep aboard for want of a Habitat bed.
  const sleepers = dock ? [...assignBeds(dock)].filter(([, p]) => p.ship === ship.id).map(([m]) => m.name) : [];
  const sleeping = sleepers.length
    ? `<div class="ocost warn-text">🛏️ ${sleepers.join(" and ")} ${sleepers.length === 1 ? "sleeps" : "sleep"} aboard: once it leaves, ${sleepers.length === 1 ? "they need a bed" : "they need beds"} in a Habitat, or the nights are spent outside.</div>` : "";
  const rows = aboard.map((m) => `<div class="orow rover-row"><span>👨‍🚀 ${m.name} · health ${Math.ceil(m.health)}</span>${actBtn("ship-leave", m.arrival, "Leave", leaveShipBlocker(ship, m))}</div>`);
  if (dock) for (const m of crewAt(dock)) rows.push(`<div class="orow rover-row"><span>${m.name} · at the outpost</span>${actBtn("ship-board", m.arrival, "Board", boardShipBlocker(ship, m))}</div>`);
  // On the ground, the crew aboard live on the hold, and step out when it runs dry.
  const last = aboard.length && ship.status === "landed" ? suppliesLast(ship, aboard.length) : null;
  const lasts = last ? `<div class="ocost ${last.lasts < 30 ? "warn-text" : ""}">Supplies aboard last ${fmtMinSec(last.lasts)} for the ${aboard.length === 1 ? "one" : aboard.length} aboard (${last.first} runs out first)` +
    `${dock ? ", then they step out" : ""}.</div>` : "";
  return `<div class="kv"><span>Seats</span><span>${aboard.length} / ${SHIPS[ship.kind].seats}</span></div>${rows.join("")}${lasts}${sleeping}`;
}

// The rovers in the hold (Unload), and those parked beside the pad (Load).
function shipRoversHtml(ship) {
  const site = state.sites[ship.site], pad = site.tiles[ship.pad];
  const rows = ship.rovers.map((id) => { const v = state.vehicles[id];
    return `<div class="orow rover-row"><span>🚙 ${roverName(v)} · in the hold</span>${actBtn("ship-unload-rover", id, "Unload", unloadRoverBlocker(ship, v))}</div>`; });
  for (const v of state.vehicles) {
    if (!onMap(v) || v.site !== ship.site || hexDistance(vehicleTile(v), pad) !== 1) continue;
    rows.push(`<div class="orow rover-row"><span>🚙 ${roverName(v)} · beside the pad</span>${actBtn("ship-load-rover", v.id, "Load", loadRoverBlocker(ship, v))}</div>`);
  }
  return rows.length ? `<div class="kv"><span>Rovers</span><span>${ship.rovers.length} aboard</span></div>${rows.join("")}`
    : buildingUnlocked("rover") ? `<div class="ocost">Park a rover next to the ${pad.building ? "pad" : "ship"} to load it.</div>` : "";
}

// Fly to…: every other site, with what the hop takes.
function shipFlyHtml(ship) {
  const up = flightPlan(ship, "orbit");
  const plans = state.sites.map((_, i) => i).filter((i) => i !== ship.site && Object.hasOwn(SITES, state.sites[i].id))
    .map((i) => ({ i, plan: flightPlan(ship, i) })).filter(({ plan }) => plan.dv);
  // One reason that stops every flight (repairs, the pump) is said once, below them.
  const blockers = [up, ...plans.map((p) => p.plan)].filter((p) => p.dv).map((p) => p.blocker);
  const shared = blockers.length > 1 && blockers.every((b) => b && b === blockers[0]) ? blockers[0] : null;
  const why = (b) => (b && !shared ? `<div class="ocost warn-text">${b}</div>` : "");
  const leaving = crewAboardShip(ship).filter((m) => m.retired).map((m) => m.name);
  const station = up.dv ? `<div class="orow rover-row"><span>🛰️ The station in orbit · Δv ${up.dv.toFixed(2)} km/s · ${ICON.methane} ${Math.ceil(up.need.methane)} ${ICON.lox} ${Math.ceil(up.need.lox)}` +
    ` · back in ${STATION_TRIP} s${leaving.length ? ` · ${leaving.join(" and ")} go${leaving.length === 1 ? "es" : ""} home` : ""}</span>${actBtn("ship-fly", "orbit", "Fly", up.blocker)}</div>` +
    why(up.blocker) : "";
  const rows = plans.map(({ i, plan }) =>
    `<div class="orow rover-row"><span>🚀 ${siteLabel(i)} · ${Math.round(plan.distKm)} km · Δv ${plan.dv.toFixed(2)} km/s` +
      ` · ${ICON.methane} ${Math.ceil(plan.need.methane)} ${ICON.lox} ${Math.ceil(plan.need.lox)}</span>${actBtn("ship-fly", i, "Fly", plan.blocker)}</div>` +
      why(plan.blocker));
  return `<div class="kv"><span>Fly to…</span><span><button data-act="ship-map" title="See the hops on the world map (G)">🌍 Pick on the map</button></span></div>${station}${rows.join("")}` +
    (shared ? `<div class="ocost warn-text">${shared}</div>` : "");
}

// The pad's pump: on or off, and what it's doing.
function pumpHtml(ship) {
  const cap = SHIPS[ship.kind].tankCap;
  const full = PROPELLANT.every((k) => ship.tanks[k] >= cap[k] - 1e-9);
  const blocker = fuelBlocker(ship, !ship.fuelling);
  const rate = ship.pumpRate || { methane: 0, lox: 0 };
  const status = !ship.fuelling ? "Off"
    : full ? "Tanks full"
    : !landingControl(shipDock(ship)) ? `<span class="warn-text">Stopped: no working Control Center</span>`
    : rate.methane + rate.lox > 1e-9 ? `${ICON.methane} ${rate.methane.toFixed(1)}/s · ${ICON.lox} ${rate.lox.toFixed(1)}/s`
    : `<span class="warn-text">Waiting: no propellant in the tanks${buildingUnlocked("rover") ? " or aboard the docked rovers" : ""}</span>`;
  return `<div class="orow rover-row"><span>⛽ Fuelling: ${status}</span>` +
    `<button data-act="ship-fuel" ${blocker ? "disabled" : ""} title="${blocker || (ship.fuelling ? "Stop the pumps" : "Pump propellant from the outpost's tanks into the ship")}">${ship.fuelling ? "Stop" : "Fuel"}</button></div>`;
}

function shipAction(btn) {
  const ship = shipOn(focusSite(), ui.selected);
  if (!ship) return;
  const key = Number(btn.dataset.key);
  if (btn.dataset.act === "ship-map") return openWorldMap(ship.id);
  const command = {
    "ship-board": { kind: "board-ship", ship: ship.id, member: key },
    "ship-leave": { kind: "leave-ship", ship: ship.id, member: key },
    "ship-load-rover": { kind: "load-rover", ship: ship.id, vehicle: key },
    "ship-unload-rover": { kind: "unload-rover", ship: ship.id, vehicle: key },
    "ship-fly": { kind: "fly", ship: ship.id, to: btn.dataset.key === "orbit" ? "orbit" : key },
  }[btn.dataset.act];
  if (command) {
    const refused = act(command);
    if (refused) say(refused, "bad");
    updatePanelLive();
    if (!refused && command.kind === "fly") followHop(ship);   // a hop: watch it land (after the panel, which this closes)
    return updateHud();
  }
  if (btn.dataset.act === "ship-fuel") {
    const refused = act({ kind: "fuel", ship: ship.id, on: !ship.fuelling });
    if (refused) say(refused, "bad");
    updatePanelLive();
    return updateHud();
  }
  const k = btn.dataset.key;
  const amount = k === "samples" ? 1 : btn.dataset.kind === "load" ? shipLoadStep(ship, k) : unloadStep(k, ship.cargo[k] || 0, shipDock(ship));
  const refused = act({ kind: btn.dataset.kind === "load" ? "ship-load" : "ship-unload", ship: ship.id, resource: k, amount });
  if (refused) say(refused, "bad");
  updatePanelLive();
  updateHud();
}

// ---------- Orders from Earth (step 23) ----------
// The order being put together is the UI's own (ui.order); sending it is a
// command, checked by orderBlocker().

function openOrders() {
  $("orders").hidden = false;
  renderOrders();
}

function renderOrders() {
  const items = ui.order || {};
  // Only what this mission can use: no kit for a building it hasn't got.
  $("orders-list").innerHTML = Object.entries(ORDERS).filter(([, o]) => !o.kit || buildingUnlocked(o.kit)).map(([k, o]) => {
    const what = o.kit ? `parts for a ${BUILDINGS[o.kit].name}` : o.crew ? "sleeps aboard until the ship leaves, then needs a bed"
      : o.relay ? "set up in orbit by the station: run outposts with nobody there" : fmtList(o.cargo);
    return `<div class="order-row"><span class="oname">${o.icon} ${o.name} <span class="sub">· ${what} · 💰 ${o.credits}</span></span>
      <button data-order="${k}" data-step="-1" ${items[k] ? "" : "disabled"}>−</button><span class="oqty">${items[k] || 0}</span><button data-order="${k}" data-step="1">+</button></div>`;
  }).join("");
  renderOrderTotal();
}

// The order's total and Send button: redrawn with the HUD while the order
// screen is open, as credits come in and pads free up.
function renderOrderTotal() {
  const items = ui.order || {};
  const picked = Object.fromEntries(Object.entries(items).filter(([, n]) => n > 0));
  const t = orderTotals(picked), blocker = orderBlocker(picked);
  setHtml($("orders-total"), `<div class="kv"><span>Total</span><span>💰 ${t.credits} of ${fmt(state.credits)} · mass ${fmt(t.mass)} / ${SHIPS.cargo.hold} · seats ${t.crew} / ${SHIPS.cargo.seats}</span></div>` +
    `<div class="actions"><button id="orders-send" ${blocker ? "disabled" : ""} title="${blocker || "Pay, and send the order"}">Send the order</button></div>` +
    (blocker && Object.keys(picked).length ? `<div class="ocost warn-text">${blocker}</div>` : "") +
    // Not a refusal (a pad may be ready by the time it arrives), but say so:
    // with nowhere to land, the ship holds in orbit, then goes home with it all.
    (!landingOutposts().length && Object.keys(picked).some((k) => !ORDERS[k].relay)
      ? `<div class="ocost warn-text">No free Landing Pad with a working Control Center yet. If there still isn't one when the ship arrives, it holds in orbit for ${HOLD_SOLS === 1 ? "a sol" : `${HOLD_SOLS} sols`}, then goes home with the order.</div>` : ""));
}

$("btn-order").addEventListener("click", openOrders);
$("orders-close").addEventListener("click", () => { $("orders").hidden = true; });
$("orders").addEventListener("click", (e) => {
  const step = e.target.closest("button[data-order]");
  if (step) {
    const k = step.dataset.order;
    ui.order[k] = Math.max(0, (ui.order[k] || 0) + Number(step.dataset.step));
    return renderOrders();
  }
  if (e.target.id !== "orders-send") return;
  const items = Object.fromEntries(Object.entries(ui.order).filter(([, n]) => n > 0));
  const refused = act({ kind: "order", items });
  if (refused) return say(refused, "bad");
  say(`Order sent. It'll come down on a free pad in ${ORDER_TRANSIT} s.`, "good");
  ui.order = {};
  $("orders").hidden = true;
  updateHud();
});

// The rover panel's buttons: drive mode is the UI's own; the rest are commands.
function roverAction(action, btn) {
  const v = selectedVehicle();
  if (action === "drive-mode") { ui.driving = true; ui.target = null; ui.override = false; return renderPanel(); }
  if (action === "drive-cancel") return cancelDriveMode();
  if (action === "drive-go" && btn.dataset.short && !ui.override) {   // short of supplies: confirm first
    ui.override = true;
    return renderDrivePlan();
  }
  const amount = (k) => (k === "samples" ? 1 : btn.dataset.kind === "load" ? roverLoadStep(v, k) : unloadStep(k, v.cargo[k] || 0, dockOf(v)));
  const command =
    action === "drive-go" && ui.target ? { kind: "drive", vehicle: v.id, site: state.sites.indexOf(focusSite()), tile: tileIndex(focusSite(), ui.target) }
    : action === "stop" ? { kind: "stop", vehicle: v.id }
    : action === "survey" ? { kind: "survey", vehicle: v.id }
    : action === "sample" && outcropBeside(v) ? { kind: "sample", vehicle: v.id, site: v.site, tile: tileIndex(vehicleSite(v), outcropBeside(v)) }
    : action === "automate" ? { kind: "automate", vehicle: v.id }
    : action === "vpriority" ? { kind: "vehicle-priority", vehicle: v.id, to: btn.dataset.key }
    : action === "board" || action === "leave" ? { kind: action, vehicle: v.id, member: Number(btn.dataset.key) }
    : action === "transfer" ? { kind: "transfer", vehicle: Number(btn.dataset.from), to: Number(btn.dataset.to), member: Number(btn.dataset.key) }
    : action === "cargo" ? { kind: btn.dataset.kind, vehicle: v.id, resource: btn.dataset.key, amount: amount(btn.dataset.key) }
    : null;
  if (!command) return;
  const refused = act(command);
  if (refused) say(refused, "bad");
  else if (action === "drive-go") { ui.driving = false; ui.target = null; ui.override = false; }
  renderPanel();
  updateHud();
}
