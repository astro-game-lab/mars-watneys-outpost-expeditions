// Scoring (0.2.0 calibration draft). A mission's score is a signed ledger:
// completion, gains, and penalties for adverse conditions, each a share of the
// mission's value V, times the difficulty. The model and every number here are
// in the workspace's files/projects/mars-watneys-outpost-expeditions/scoring-model.md;
// all of them are v0, to be calibrated.
//
// The tracker only reads the simulation: createScoreTracker() after
// createState(), trackScore(tracker) after every updateGame(), and
// scoreRun(tracker) once the mission is over. Nothing here changes `state`,
// so saves, replays and state hashes are untouched. Replaying the same
// commands gives the same score.

const SCORE_RULES = "r1";

// Mission values (V) and medal thresholds (ratings). `medals` overrides the
// defaults per mission once calibrated.
const SCORE_DEFAULT_MEDALS = { silver: 1.5, gold: 2.0 };
const SCORE_MISSIONS = {
  "first-night": { value: 10000, emphasis: { A5: 3, A6: 3 }, medals: { silver: 1.60, gold: 1.90 } },
  "ice-line": { value: 12000, emphasis: { G1: 2, G2: 2 }, medals: { silver: 1.95, gold: 2.30 } },
  "thin-air": { value: 14000, emphasis: { G1: 2, A7: 2, A8: 2 }, medals: { silver: 1.80, gold: 2.15 } },
  "dust-season": { value: 16000, emphasis: { A5: 2, A6: 2, G3: 2 }, medals: { silver: 2.65, gold: 3.15 } },
  "long-night": { value: 18000, emphasis: { G2: 2, A5: 2, A6: 2 }, medals: { silver: 1.45, gold: 1.70 } },
  "flare-watch": { value: 20000, emphasis: { A3: 3 }, medals: { silver: 1.20, gold: 1.45 } },
  "crew-rotation": { value: 22000, emphasis: { G1: 2, A1: 2, A2: 2 }, medals: { silver: 2.90, gold: 3.45 } },
  "the-outpost": { value: 50000, emphasis: { G3: 2 }, medals: { silver: 3.35, gold: 3.95 } },
  "field-trip": { value: 25000, emphasis: { G5: 2, A7: 2, A8: 2 }, medals: { silver: 2.55, gold: 3.00 } },
  "ice-run": { value: 28000, emphasis: { G2: 2, G5: 2 }, medals: { silver: 2.20, gold: 2.60 } },
  "outpost-two": { value: 31000, emphasis: { G2: 2, A7: 2, A8: 2 }, medals: { silver: 1.15, gold: 1.35 } },
  "supply-line": { value: 60000, emphasis: { G6: 2 }, medals: { silver: 1.65, gold: 1.95 } },
  "pad": { value: 35000, emphasis: { G1: 2, G6: 2 }, medals: { silver: 2.20, gold: 2.60 } },
  "fill-it-up": { value: 38000, emphasis: { G7: 2, A11: 2 }, medals: { silver: 2.00, gold: 2.35 } },
  "first-hop": { value: 41000, emphasis: { G2: 2, G7: 2 }, medals: { silver: 1.90, gold: 2.25 } },
  "going-home": { value: 44000, emphasis: { G1: 2, A3: 2 }, medals: { silver: 1.70, gold: 2.00 } },
  "sample-return": { value: 80000, emphasis: { G3: 2, G1: 2 }, medals: { silver: 3.35, gold: 3.95 } },
  "mars-base": { value: 100000, emphasis: {}, medals: { silver: 3.00, gold: 3.55 } },
};

const SCORE_DIFFICULTY = { normal: 1, hard: 1.5, martian: 2 };
const SCORE_COMPLETION = { win: 1, evacuated: 0.5, lose: 0 };
const SCORE_FLOOR = { win: 0.5, evacuated: 0, lose: 0 };

// Every line, as a share of V per unit. Gains are positive, penalties negative.
const SCORE_LINES = {
  G0: { name: "Survival", per: 0.30, unit: "crew-weighted share of the mission's length" },
  G1: { name: "Time to spare", per: 0.50, unit: "share of the mission's length" },
  G2: { name: "Supplies left", per: 0.05, unit: "sol" },
  G3: { name: "Science", per: 0.01, unit: "100 credits" },
  G5: { name: "Exploration", per: 0.01, unit: "tile-equivalent ÷ 100" },
  G6: { name: "Cargo", per: 0.01, unit: "100 units" },
  G7: { name: "Propellant left", per: 0.10, unit: "climb" },
  A1: { name: "Crew health low", per: -0.10, unit: "member-sol" },
  A2: { name: "Crew health critical", per: -0.25, unit: "member-sol" },
  A3: { name: "Radiation high", per: -0.10, unit: "member-sol" },
  A3b: { name: "Dose warning", per: -0.20, unit: "member" },
  A4: { name: "Crew sent home", per: -0.20, unit: "member" },
  A5: { name: "Power low", per: -0.05, unit: "outpost-sol" },
  A6: { name: "Power out", per: -0.10, unit: "outpost-sol" },
  A7: { name: "Supplies low", per: -0.10, unit: "need-sol" },
  A8: { name: "Supplies out", per: -0.30, unit: "need-sol" },
  A9: { name: "Out of credits", per: -0.05, unit: "sol" },
  A10: { name: "Building out of action", per: -0.02, unit: "building-sol" },
  A11: { name: "Boil-off", per: -0.10, unit: "climb" },
};
// G5: tiles count 1 per 100, a feature or point of interest 5, a new site 10
// (as shares of V: 1 %, 5 %, 10 %).
const SCORE_EXPLORE = { tiles: 1 / 100, feature: 5, site: 10 };
// A3: exposure above this, %. The baseline is 30–45 % by site; a flare adds
// FLARE_RADIATION. A3b: the game's own warning, DOSE_WARNING of the limit.
const SCORE_EXPOSURE_HIGH = 50;
const SCORE_POWER_LOW = 0.2;      // A5: below this share of battery capacity
const SCORE_HEALTH = { low: 50, critical: 25 };

// The propellant for one climb to the station by an empty Cargo Lander: the
// unit G7 and A11 count in.
function climbUnit() {
  return propellantFor(SHIPS.cargo.dry, orbitDeltaV());
}

// What exploring has reached, summed over the sites.
function exploreCounts() {
  let tiles = 0, finds = 0;
  for (const site of state.sites) {
    tiles += site.fog.reduce((n, f) => n + (f > 0 ? 1 : 0), 0);
    finds += site.found.length + site.visited.length;
  }
  return { tiles, finds, sites: new Set(liveOutposts().map((o) => o.site)).size };
}

// The exposure a crew member is under where they are, %.
function exposureOf(m) {
  const at = m.location;
  if (at.kind === "outpost") return state.outposts[at.outpost].radiation || 0;
  if (at.kind === "vehicle") return state.vehicles[at.vehicle].radiation || 0;
  if (at.kind === "ship") return state.ships[at.ship].radiation || 0;
  return 0;
}

function createScoreTracker() {
  return {
    mission: state.mission.id,
    startCrew: Math.max(1, state.crew),
    warned: Object.fromEntries(state.crewMembers.map((m) => [m.arrival, m.dose >= DOSE_WARNING * DOSE_LIMIT])),
    start: exploreCounts(),
    startSols: localSteps(homeSite()) / STEPS_PER_SOL,
    unit: climbUnit(),
    c: {                      // the counters, in their own units
      survival: 0, healthLow: 0, healthCritical: 0, powerLow: 0, powerOut: 0,
      suppliesLow: 0, suppliesOut: 0, creditsOut: 0, broken: 0, boilOff: 0, radiationHigh: 0, doseWarning: 0,
    },
  };
}

// The crew who live off each holder's stores, and those stores: outposts (with
// their docked holds and the crew in docked rovers), rovers out on their own,
// and ships with crew aboard.
function lifeSupportHolders() {
  const out = [];
  const docked = new Map();
  for (const v of state.vehicles) {
    const crew = crewIn(v).length;
    if (!crew) continue;
    const dock = dockOf(v);
    if (dock) docked.set(dock, (docked.get(dock) || 0) + crew);
    else out.push({ crew, stock: (k) => v.cargo[k] || 0 });
  }
  for (const o of liveOutposts()) {
    const crew = crewAt(o).length + (docked.get(o) || 0);
    if (crew) out.push({ crew, stock: (k) => sharedStock(o, k), outpost: o });
  }
  for (const ship of state.ships) {
    const crew = crewAboardShip(ship).length;
    if (crew && ship.status !== "gone") out.push({ crew, stock: (k) => ship.cargo[k] || 0 });
  }
  return out;
}

// One step's worth of the counters. Call after every updateGame().
function trackScore(tr) {
  const c = tr.c;
  const sols = SIM_STEP / SOL_SECONDS;
  const needs = DIFFICULTIES[state.difficulty].needs;
  c.survival += sols * state.crew / tr.startCrew;

  for (const m of state.crewMembers) {
    if (m.health < SCORE_HEALTH.critical) c.healthCritical += sols;
    else if (m.health < SCORE_HEALTH.low) c.healthLow += sols;
    if (exposureOf(m) > SCORE_EXPOSURE_HIGH) c.radiationHigh += sols;
    if (!tr.warned[m.arrival] && m.dose >= DOSE_WARNING * DOSE_LIMIT) {
      tr.warned[m.arrival] = true;
      c.doseWarning += 1;
    }
  }

  for (const h of lifeSupportHolders()) {
    for (const k of Object.keys(CREW_NEEDS)) {
      const s = h.stock(k);
      // "Low" is a sol's worth, and only at an outpost: a rover or ship packs
      // for its trip, which may be shorter.
      if (s <= 1e-6) c.suppliesOut += sols;
      else if (h.outpost && s < CREW_NEEDS[k] * needs * h.crew * SOL_SECONDS) c.suppliesLow += sols;
    }
    const o = h.outpost;
    if (!o) continue;
    // Out: the critical tier goes short. Rationing the lower tiers is the
    // priorities working as meant (Long Night's lesson), so it costs nothing;
    // what a cut does to the crew is charged by A1/A2. Low: below a fifth.
    const share = o.supply && o.supply.shares.power;
    if (share && share.critical < 1) c.powerOut += sols;
    else if (o.powerCapacity > 0 && o.resources.power < SCORE_POWER_LOW * o.powerCapacity) c.powerLow += sols;
  }

  if (state.credits < 1) c.creditsOut += sols;

  const unit = tr.unit;
  for (const o of liveOutposts()) {
    let cap = 0, cold = 0;
    for (const t of buildings(o)) {
      if (t.building.disabled > 0) c.broken += sols;
      const p = spec(t.building.type).propellant;
      if (p && !(t.building.construct > 0)) {
        cap += p.methane + p.lox;
        cold += (p.methane + p.lox) * (t.building.level || 0);
      }
    }
    const warm = cap > 0 ? 1 - cold / cap : 1;
    const lost = (k) => BOILOFF_RATE * warm * (o.resources[k] || 0) * SIM_STEP;
    c.boilOff += (lost("methane") / unit.methane + lost("lox") / unit.lox) / 2;
  }
}

// The ledger, score, rating and medal for a finished (or stopped) run.
function scoreRun(tr) {
  const m = state.mission;
  const cfg = SCORE_MISSIONS[m.id] || { value: 10000, emphasis: {} };
  const V = cfg.value;
  const ending = state.over === "win" || state.over === "evacuated" ? state.over : "lose";
  const needs = DIFFICULTIES[state.difficulty].needs;
  const crewScale = state.crew / tr.startCrew;

  // Measurements: the raw amounts behind each line, in that line's units.
  const deadline = m.failures.find((f) => f.type === "deadline");
  const solGate = m.objectives.some((o) => o.type === "sol");
  // The mission's length runs from its start to its deadline, or to its `sol`
  // objective. A win before the deadline banks the survival points for the
  // rest of it, at the crew it ended with, and earns G1 for the time to spare.
  const endSol = deadline ? deadline.sol - 1 : Math.max(...m.objectives.filter((o) => o.type === "sol").map((o) => o.value - 1), 0);
  const length = Math.max(1e-9, endSol - tr.startSols);
  const solsLeft = ending === "win" && deadline && !solGate
    ? Math.max(0, endSol - localSteps(homeSite()) / STEPS_PER_SOL) : 0;

  const total = (k) => liveOutposts().reduce((n, o) => n + (o.resources[k] || 0), 0)
    + state.vehicles.reduce((n, v) => n + (v.cargo[k] || 0), 0)
    + state.ships.filter((s) => s.status !== "gone").reduce((n, s) => n + (s.cargo[k] || 0) + ((s.tanks && s.tanks[k]) || 0), 0);
  const supplySols = state.crew > 0
    ? Math.min(...Object.keys(CREW_NEEDS).map((k) => total(k) / (CREW_NEEDS[k] * needs * state.crew * SOL_SECONDS))) : 0;

  const now = exploreCounts();
  const explore = (now.tiles - tr.start.tiles) * SCORE_EXPLORE.tiles
    + (now.finds - tr.start.finds) * SCORE_EXPLORE.feature + (now.sites - tr.start.sites) * SCORE_EXPLORE.site;

  const unit = tr.unit;
  const climbs = m.pads ? Math.min(total("methane") / unit.methane, total("lox") / unit.lox) : 0;

  const measures = {
    G0: (tr.c.survival + solsLeft * crewScale) / length,
    G1: solsLeft / length,
    G2: ending === "lose" ? 0 : supplySols,
    G3: state.creditsEarned / 100,
    G5: explore,
    G6: (state.stats.delivered + state.stats.unloaded) / 100,
    G7: climbs,
    A1: tr.c.healthLow,
    A2: tr.c.healthCritical,
    A3: tr.c.radiationHigh,
    A3b: tr.c.doseWarning,
    // Crew who left at the dose limit; Watney leaving ends the mission instead.
    A4: state.stats.left.length - (state.endCause === "dose" ? 1 : 0),
    A5: tr.c.powerLow,
    A6: tr.c.powerOut,
    A7: tr.c.suppliesLow,
    A8: tr.c.suppliesOut,
    A9: tr.c.creditsOut,
    A10: tr.c.broken,
    A11: tr.c.boilOff,
  };

  const lines = [{ id: "C", name: "Completion", measure: 1, points: SCORE_COMPLETION[ending] * V }];
  for (const [id, line] of Object.entries(SCORE_LINES)) {
    const x = measures[id] || 0;
    const weight = cfg.emphasis[id] || 1;
    lines.push({ id, name: line.name, measure: x, weight, points: line.per * x * weight * V });
  }
  const raw = lines.reduce((n, l) => n + l.points, 0);
  const mult = SCORE_DIFFICULTY[state.difficulty];
  const score = Math.round(Math.max(SCORE_FLOOR[ending] * V, raw) * mult);
  const rating = raw / V;
  const t = { ...SCORE_DEFAULT_MEDALS, ...(cfg.medals || {}) };
  const medal = ending !== "win" ? null : rating >= t.gold ? "gold" : rating >= t.silver ? "silver" : "bronze";
  return { rules: SCORE_RULES, mission: m.id, difficulty: state.difficulty, seed: state.seed, ending, value: V, lines, raw, rating, score, medal, measures };
}
