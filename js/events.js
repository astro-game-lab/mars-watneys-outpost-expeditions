// Random and scripted events. Timed effects live in state.effects. Events that
// strike buildings or bring supplies act on the home outpost. Event
// settings (weights, gaps, durations, scripted events) come from the mission,
// merged over EVENT_DEFAULTS in createState(). All draws use the seeded rand().

const EVENTS = {
  dust() {
    addEffect("dust", "🌪️ Dust storm: solar −70%", state.events.durations.dust);
    emit("Dust storm incoming! My solar panels are going to hate this.", "bad");
  },
  flare() {
    addEffect("flare", `☢️ Solar flare: radiation +${FLARE_RADIATION}%`, state.events.durations.flare);
    emit("Solar flare! Staying inside the shielded areas.", "bad");
  },
  meteor() {
    const list = buildings(homeOutpost()).filter((t) => !(t.building.construct > 0));
    const t = list[Math.floor(rand() * list.length)];
    // Damage waits for a crew member to repair it (updateWork in js/simulation.js).
    if (t.building.disabled > 0) addWork(t, "repair", state.events.durations.meteor);
    else startJob(t, "repair", state.events.durations.meteor);
    emit(`Micrometeorite hit the ${BUILDINGS[t.building.type].name}! It's out until someone repairs it.`, "bad");
  },
  failure() {
    addEffect("failure", "🔧 Pump failure: water −50%", state.events.durations.failure);
    emit("Water pump is acting up. Output's down until I fix it.", "bad");
  },
  devil() {
    let cleaned = 0;
    for (const t of buildings(homeOutpost())) {
      if (!BUILDINGS[t.building.type].solar) continue;
      if (rand() < DEVIL.chance) {
        t.building.dust *= DEVIL.keep;
        cleaned++;
      }
    }
    if (cleaned) emit(`A dust devil just swept across ${cleaned === 1 ? "a Solar Array" : `${cleaned} Solar Arrays`}. Free cleaning!`, "good");
    else emit("A dust devil wandered past and missed the panels entirely.");
  },
  supply() {
    const drop = state.events.supply;
    for (const [k, v] of Object.entries(drop)) addStock(homeOutpost(), k, v);
    emit(`Supply drop from NASA! ${Object.entries(drop).map(([k, v]) => `+${v} ${k}`).join(", ")}. Thanks, Earth!`, "good");
  },
};

function addEffect(kind, label, duration) {
  const existing = state.effects.find((e) => e.kind === kind);
  if (existing) existing.remaining = Math.max(existing.remaining, duration);
  else state.effects.push({ kind, label, remaining: duration });
}

function hasEffect(kind) {
  return state.effects.some((e) => e.kind === kind);
}

// The step, in the home site's local time, at which a scripted event fires.
function scriptedStep(e) {
  return Math.round((e.sol - 1 + e.at) * STEPS_PER_SOL);
}

function updateEvents(dt) {
  for (const e of state.effects) e.remaining -= dt;
  state.effects = state.effects.filter((e) => e.remaining > TIME_EPS);

  const cfg = state.events;
  while (state.nextScripted < cfg.scripted.length && localSteps(homeSite()) >= scriptedStep(cfg.scripted[state.nextScripted])) {
    EVENTS[cfg.scripted[state.nextScripted++].kind]();
  }

  const weights = Object.entries(cfg.weights).filter(([, w]) => w > 0);
  if (!weights.length) return;
  state.nextEventIn -= dt;
  if (state.nextEventIn <= TIME_EPS) {
    const [min, max] = cfg.interval;
    state.nextEventIn = (min + rand() * (max - min)) * difficulty().eventGap;
    EVENTS[pickWeighted(state.rng, weights)]();
  }
}
