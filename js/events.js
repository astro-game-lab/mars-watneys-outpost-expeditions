// Random and scripted events, per site (step 10). Timed effects live in
// state.effects, each tagged with the site it's at, or untagged (site: null)
// when it covers the planet. Event settings (weights, gaps, durations,
// scripted events) come from the mission, merged over EVENT_DEFAULTS in
// createState(). All draws use the seeded rand(), in a fixed order: each site
// with an outpost has its own timer, ticked in site order.
//
// The home site's timer draws from every kind. Other sites draw only the
// local kinds (LOCAL_EVENTS): a flare covers the whole planet and a supply
// drop lands at home, so neither should come more often with more sites.
//
// A timer's next event is decided when the timer is set, kind and all
// (site.nextEvent), not when it fires, so a forecast (js/weather.js) can read
// what's coming without drawing anything.

const LOCAL_EVENTS = ["dust", "meteor", "failure", "devil"];

const EVENTS = {
  dust(site) {
    addEffect("dust", "🌪️ Dust storm: solar −70%", state.events.durations.dust, site);
    emit(`Dust storm incoming${atSite(site)}! My solar panels are going to hate this.`, "bad");
    spreadStorm(site, state.events.durations.dust);
  },
  "global-dust"() {
    addEffect("dust", "🌍 Global dust storm: solar −70%", state.events.durations["global-dust"] ?? GLOBAL_DUST_SECONDS, null);
    emit("The dust has gone global. It's a planet-wide storm, and it'll be a long one.", "bad");
  },
  flare() {
    addEffect("flare", `☢️ Solar flare: radiation +${FLARE_RADIATION}%`, state.events.durations.flare, null);
    emit("Solar flare! Staying inside the shielded areas.", "bad");
  },
  meteor(site) {
    const list = siteBuildings(site).filter((t) => !(t.building.construct > 0));
    const t = list[Math.floor(rand() * list.length)];
    // Nothing finished to hit (a new outpost's first building still going up):
    // it misses. The draw above still happens, so later draws don't move.
    if (!t) return;
    // Damage waits for a crew member to repair it (updateWork in js/simulation.js).
    if (t.building.disabled > 0) addWork(t, "repair", state.events.durations.meteor);
    else startJob(t, "repair", state.events.durations.meteor);
    emit(`Micrometeorite hit the ${BUILDINGS[t.building.type].name}${atSite(site)}! It's out until someone repairs it.`, "bad",
      { site, tile: tileIndex(state.sites[site], t) });
  },
  failure(site) {
    addEffect("failure", "🔧 Pump failure: water −50%", state.events.durations.failure, site);
    emit(`Water pump is acting up${atSite(site)}. Output's down until I fix it.`, "bad");
  },
  devil(site) {
    let cleaned = 0;
    for (const t of siteBuildings(site)) {
      if (!BUILDINGS[t.building.type].solar) continue;
      if (rand() < DEVIL.chance) {
        t.building.dust *= DEVIL.keep;
        cleaned++;
      }
    }
    if (cleaned) emit(`A dust devil just swept across ${cleaned === 1 ? "a Solar Array" : `${cleaned} Solar Arrays`}${atSite(site)}. Free cleaning!`, "good");
    else emit(`A dust devil wandered past${atSite(site)} and missed the panels entirely.`);
  },
  supply() {
    const drop = state.events.supply;
    // With deliveries by pad, NASA sends a supply ship instead (js/flight.js).
    if (state.mission.deliveries === "pad") {
      const cargo = Object.fromEntries(Object.entries(drop).filter(([k]) => Object.hasOwn(MASS, k)));
      scheduleDelivery({ cargo, credits: drop.credits || 0, label: "supply ship" }, SUPPLY_TRANSIT);
      return;
    }
    for (const [k, v] of Object.entries(drop)) addStock(homeOutpost(), k, v);
    emit(`Supply drop from NASA! ${Object.entries(drop).map(([k, v]) => `+${v} ${k}`).join(", ")}. Thanks, Earth!`, "good");
  },
};

// " at Utopia Planitia", for a message about a site other than home; "" at home.
function atSite(site) {
  if (site === null || site === state.sites.indexOf(homeSite())) return "";
  return ` at ${siteTitle(site)}`;
}

function siteTitle(site) {
  const s = state.sites[site];
  return Object.hasOwn(SITES, s.id) ? SITES[s.id].name : s.id;
}

// Every building at a site: its outposts' in index order, each in tile order.
function siteBuildings(site) {
  return liveOutposts().filter((o) => o.site === site).flatMap((o) => buildings(o));
}

// An effect at a site (an index into state.sites), or over the whole planet
// (site null). A second one of the same kind in the same place extends it.
function addEffect(kind, label, duration, site) {
  const existing = state.effects.find((e) => e.kind === kind && e.site === site);
  if (existing) existing.remaining = Math.max(existing.remaining, duration);
  else state.effects.push({ kind, label, remaining: duration, site });
}

// Whether an effect of a kind holds at a site: one there, or one planet-wide.
function hasEffect(site, kind) {
  const i = state.sites.indexOf(site);
  return state.effects.some((e) => e.kind === kind && (e.site === null || e.site === i));
}

// A regional dust storm reaches the other sites within STORM_REACH_KM, later
// the further away they are. Only real sites have a distance between them.
function spreadStorm(from, duration) {
  const a = state.sites[from];
  if (!Object.hasOwn(SITES, a.id)) return;
  state.sites.forEach((b, i) => {
    if (i === from || !Object.hasOwn(SITES, b.id)) return;
    const km = siteDistanceKm(SITES[a.id], SITES[b.id]);
    if (km > STORM_REACH_KM) return;
    state.spreading.push({ site: i, in: km * STORM_SPREAD_S_PER_KM, duration });
  });
}

// The step, in the home site's local time, at which a scripted event fires.
function scriptedStep(e) {
  return Math.round((e.sol - 1 + e.at) * STEPS_PER_SOL);
}

// A scripted event's site: its own `site` key, or home.
function scriptedSite(e) {
  return e.site ? state.sites.findIndex((s) => s.id === e.site) : state.sites.indexOf(homeSite());
}

function updateEvents(dt) {
  for (const e of state.effects) e.remaining -= dt;
  state.effects = state.effects.filter((e) => e.remaining > TIME_EPS);

  // Storms on their way to other sites arrive.
  for (const s of state.spreading) s.in -= dt;
  for (const s of state.spreading.filter((x) => x.in <= TIME_EPS)) {
    addEffect("dust", "🌪️ Dust storm, blown in: solar −70%", s.duration, s.site);
    emit(`The dust storm has reached ${atSite(s.site) ? siteTitle(s.site) : "us"}.`, "bad");
  }
  state.spreading = state.spreading.filter((x) => x.in > TIME_EPS);

  const cfg = state.events;
  while (state.nextScripted < cfg.scripted.length && localSteps(homeSite()) >= scriptedStep(cfg.scripted[state.nextScripted])) {
    const e = cfg.scripted[state.nextScripted++];
    EVENTS[e.kind](scriptedSite(e));
  }

  state.sites.forEach((site, i) => {
    // No outpost there, or nothing the site's timer can draw: nothing to strike.
    if (site.nextEventIn === null || !site.nextEvent) return;
    site.nextEventIn -= dt;
    if (site.nextEventIn <= TIME_EPS) {
      const kind = site.nextEvent;
      const [min, max] = cfg.interval;
      scheduleEvent(i, (min + rand() * (max - min)) * difficulty().eventGap);
      EVENTS[kind](i);
    }
  });
}

// The kinds a site's timer draws from, with their weights: every kind the
// mission weights at home, only the local kinds elsewhere.
function eventWeights(i) {
  const all = Object.entries(state.events.weights).filter(([, w]) => w > 0);
  return i === state.sites.indexOf(homeSite()) ? all : all.filter(([k]) => LOCAL_EVENTS.includes(k));
}

// Set a site's event timer: its next event comes in `seconds`, and its kind is
// drawn now. A site whose timer has nothing to draw gets no kind, and its
// timer stands still.
function scheduleEvent(i, seconds) {
  const site = state.sites[i], weights = eventWeights(i);
  site.nextEventIn = seconds;
  site.nextEvent = weights.length ? pickWeighted(state.rng, weights) : null;
}
