// Weather Stations and dust-storm forecasts (js/weather.js): a forecast reads
// what's already scheduled, never changes it, and reaches as far ahead as the
// stations allow.

import test from "node:test";
import assert from "node:assert/strict";
import { buildNow, home, addOutpost, setLocalTime } from "./helpers.mjs";
import { loadSim, snapshot } from "./load-sim.mjs";

// The Outpost with the given events (none by default), at midday, with a
// Nuclear Generator so a station never runs short, and stores to spare.
function outpost(events = null, seed = 1) {
  const sim = loadSim();
  sim.createState({ ...sim.missionById("the-outpost"), events }, seed, "normal");
  const { site, outpost: o } = home(sim);
  for (const k of ["water", "food", "oxygen", "materials"]) o.resources[k] = 1e5;
  sim.state.credits = 1e5;
  setLocalTime(sim, 0.5);
  buildNow(sim, "nuclear", site.tiles.find((t) => !sim.buildBlocker(site, "nuclear", t)));
  sim.refreshFlows(o);
  return sim;
}

// Build a finished Weather Station at the home outpost, and return its tile.
function station(sim) {
  const { site, outpost: o } = home(sim);
  const t = site.tiles.find((x) => !sim.buildBlocker(site, "weather", x));
  assert.ok(buildNow(sim, "weather", t));
  sim.refreshFlows(o);
  return t;
}

const lead = (sim) => sim.WEATHER_LEAD_SOLS * sim.SOL_SECONDS;

test("a forecast changes nothing: the same events come, at the same times, with or without stations", () => {
  const events = { first: 20, interval: [20, 40], weights: { dust: 3, failure: 2, meteor: 2, devil: 1, flare: 1, supply: 1 } };
  const run = (withStation) => {
    const sim = outpost(events, 11);
    if (withStation) station(sim);
    const trace = [];
    let forecasts = 0;
    for (let i = 0; i < 3 * sim.STEPS_PER_SOL; i++) {
      if (withStation && sim.forecast(home(sim).site) !== null) forecasts++;
      sim.updateGame();
      sim.state.outbox.length = 0;
      trace.push(snapshot({
        rng: sim.rngState(sim.state.rng),
        timers: sim.state.sites.map((s) => [s.nextEventIn, s.nextEvent]),
        effects: sim.state.effects,
      }));
    }
    assert.ok(!sim.state.over, "the run ended early");
    return { trace, forecasts };
  };
  const plain = run(false), watched = run(true);
  assert.ok(watched.forecasts > 0, "the station never forecast a storm, so the test proves nothing");
  assert.equal(watched.trace.length, plain.trace.length);
  for (let i = 0; i < plain.trace.length; i++) assert.equal(watched.trace[i], plain.trace[i], `step ${i + 1}`);
});

test("a station warns of the next storm when it's within the lead, and not of anything else", () => {
  const sim = outpost();
  const { site } = home(sim);
  assert.equal(sim.forecastLead(site), 0, "no station, no lead");
  site.nextEventIn = 10;
  site.nextEvent = "dust";
  assert.equal(sim.forecast(site), null, "no station, no forecast");
  station(sim);
  assert.ok(Math.abs(sim.forecastLead(site) - lead(sim)) < 1e-9);
  assert.equal(sim.forecast(site), 10);
  site.nextEventIn = lead(sim) + 1;
  assert.equal(sim.forecast(site), null, "too far ahead to see");
  site.nextEventIn = 10;
  site.nextEvent = "failure";
  assert.equal(sim.forecast(site), null, "a pump failure isn't weather");
});

test("a station under construction, damaged, switched off or without power gives no forecast", () => {
  const sim = outpost();
  const { site, outpost: o } = home(sim);
  site.nextEventIn = 10;
  site.nextEvent = "dust";
  const t = site.tiles.find((x) => !sim.buildBlocker(site, "weather", x));
  assert.ok(sim.build(site, "weather", t));
  sim.refreshFlows(o);
  assert.equal(sim.forecast(site), null, "still being built");
  t.building.construct = 0;
  sim.refreshFlows(o);
  assert.equal(sim.forecast(site), 10, "finished");
  sim.startJob(t, "repair", 10);
  sim.refreshFlows(o);
  assert.equal(sim.forecast(site), null, "damaged");
  t.building.disabled = 0;
  assert.ok(sim.setPriority(site, t, "off"));
  sim.refreshFlows(o);
  assert.equal(sim.forecast(site), null, "switched off");
  assert.ok(sim.setPriority(site, t, "low"));
  sim.refreshFlows(o);
  assert.equal(sim.forecast(site), 10, "back on");
  // Night, flat batteries, and only solar: everything goes without.
  const nuclear = site.tiles.find((x) => x.building && x.building.type === "nuclear");
  nuclear.building.disabled = 50;
  setLocalTime(sim, 0.95);
  o.resources.power = 0;
  sim.refreshFlows(o);
  assert.equal(t.building.level, 0);
  assert.equal(sim.forecast(site), null, "no power");
});

test("the warning appears a lead ahead of the storm, and counts down to it", () => {
  const sim = outpost({ first: 60, interval: [60, 60], weights: { dust: 1 } });
  station(sim);
  const { site } = home(sim);
  let warnedAt = null, last = Infinity;
  while (!sim.hasEffect(site, "dust")) {
    const f = sim.forecast(site);
    if (f !== null) {
      warnedAt ??= sim.state.tick;
      assert.ok(f <= last, "counts down");
      last = f;
    }
    sim.updateGame();
  }
  const ahead = (sim.state.tick - warnedAt) * sim.SIM_STEP;
  assert.ok(Math.abs(ahead - lead(sim)) <= sim.SIM_STEP, `warned ${ahead} s ahead, lead ${lead(sim)} s`);
});

// Chryse (home), with outposts at Acidalia (1 146 km), Ares Vallis (834 km),
// Oxia Planum (1 271 km), Mawrth Vallis (1 578 km: out of reach) and Utopia.
function network() {
  const sim = loadSim();
  sim.createState({ ...sim.missionById("the-outpost"), map: null, events: null,
    sites: ["chryse", "acidalia", "ares-vallis", "oxia-planum", "mawrth-vallis", "utopia"] }, 9, "normal");
  const outposts = [1, 2, 3, 4, 5].map((i) => addOutpost(sim, [[30, 20, "solar"]], { power: 100 }, i));
  return { sim, outposts };
}
const addStation = (sim, o) => {
  const site = sim.state.sites[o.site];
  const t = sim.tileAt(site, 31, 20);
  t.terrain = "regolith";
  t.building = sim.makeBuilding("weather");
  sim.addOutpostTile(o, sim.tileIndex(site, t));
  sim.refreshFlows(o);
};

test("each working station at a site within reach adds to the lead, up to the cap", () => {
  const { sim, outposts: [acidalia, ares, oxia, mawrth, utopia] } = network();
  const chryse = sim.state.sites[0];
  const sols = () => sim.forecastLead(chryse) / sim.SOL_SECONDS;
  assert.ok(sim.siteDistanceKm(sim.SITES.chryse, sim.SITES["mawrth-vallis"]) > sim.STORM_REACH_KM);
  addStation(sim, acidalia);
  assert.equal(sols(), 0, "a neighbour's station gives no lead to a site without one");
  station(sim);
  const { WEATHER_LEAD_SOLS: own, WEATHER_NEIGHBOUR_LEAD: each, WEATHER_LEAD_MAX: max } = sim;
  assert.ok(Math.abs(sols() - (own + each)) < 1e-12, "home and Acidalia");
  addStation(sim, mawrth);
  addStation(sim, utopia);
  assert.ok(Math.abs(sols() - (own + each)) < 1e-12, "stations out of reach add nothing");
  addStation(sim, ares);
  assert.ok(own + 2 * each <= max + 1e-12);
  assert.ok(Math.abs(sols() - (own + 2 * each)) < 1e-12, "and Ares Vallis");
  addStation(sim, oxia);
  assert.ok(own + 3 * each > max);
  assert.ok(Math.abs(sols() - max) < 1e-12, "capped");
});

test("a forecast sees storms blowing in from other sites, scripted storms and global storms", () => {
  const { sim, outposts: [acidalia] } = network();
  const [chryse, acidaliaSite] = sim.state.sites;
  addStation(sim, acidalia);
  // A storm at Chryse reaches Acidalia about 80 s later.
  sim.EVENTS.dust(0);
  sim.state.outbox.length = 0;
  const spread = sim.state.spreading.find((s) => s.site === 1);
  assert.ok(spread.in > lead(sim));
  assert.equal(sim.forecast(acidaliaSite), null, "too far off yet");
  while (spread.in > lead(sim)) sim.updateEvents(sim.SIM_STEP);
  assert.equal(sim.forecast(acidaliaSite), spread.in);
  // A global storm due from home's timer covers Acidalia too.
  sim.state.spreading.length = 0;
  chryse.nextEventIn = 12;
  chryse.nextEvent = "global-dust";
  assert.equal(sim.forecast(acidaliaSite), 12);
  // A scripted storm at Acidalia, 10 s from now in home's local time.
  chryse.nextEvent = null;
  const step = sim.clockSteps() + sim.siteOffsetSteps(chryse) + 10 / sim.SIM_STEP;
  sim.state.events.scripted.push({ sol: Math.floor(step / sim.STEPS_PER_SOL) + 1, at: (step % sim.STEPS_PER_SOL) / sim.STEPS_PER_SOL, kind: "dust", site: "acidalia" });
  assert.ok(Math.abs(sim.forecast(acidaliaSite) - 10) < 1e-9);
});

test("a station's forecast survives a save and restore", () => {
  const sim = outpost();
  station(sim);
  const { site } = home(sim);
  site.nextEventIn = 10;
  site.nextEvent = "dust";
  const json = sim.serialize(sim.state);
  sim.restore(json);
  assert.equal(sim.forecast(home(sim).site), 10);
});
