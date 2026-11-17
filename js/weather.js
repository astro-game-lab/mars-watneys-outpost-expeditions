// Weather Stations and dust-storm forecasts (plan.md § A weather network).
//
// A working Weather Station at a site warns of the dust storms coming there.
// The warning reads only what's already scheduled: the site's next event,
// whose kind its timer drew when it was set (js/events.js), a storm blowing
// in from another site (state.spreading), a scripted storm, and a planet-wide
// storm due from the home site's timer. Nothing here draws from the generator
// or changes the state, so a forecast can never change what happens.

// A Weather Station that's built, undamaged and getting power: switched off,
// or cut in a shortage, it sees nothing.
function stationWorking(t) {
  return t.building.type === "weather" && !offline(t.building) && t.building.level > 0;
}

// Whether a site (an index into state.sites) has a working station.
function stationAt(i) {
  return state.outposts.some((o) => o.site === i && buildings(o).some(stationWorking));
}

// How far ahead, in game seconds, a site sees its storms coming: nothing
// without a working station there; with one, WEATHER_LEAD_SOLS, plus
// WEATHER_NEIGHBOUR_LEAD for each other site within STORM_REACH_KM that has
// one too, and RELAY_LEAD_SOLS anywhere once a relay is in orbit, up to
// WEATHER_LEAD_MAX.
function forecastLead(site) {
  const i = state.sites.indexOf(site);
  const relay = relayActive() ? RELAY_LEAD_SOLS : 0;   // a relay's orbiter sees every site (step 24)
  if (!stationAt(i)) return relay * SOL_SECONDS;
  let lead = WEATHER_LEAD_SOLS + relay;
  if (Object.hasOwn(SITES, site.id)) {
    state.sites.forEach((other, j) => {
      if (j === i || !Object.hasOwn(SITES, other.id) || !stationAt(j)) return;
      if (siteDistanceKm(SITES[site.id], SITES[other.id]) <= STORM_REACH_KM) lead += WEATHER_NEIGHBOUR_LEAD;
    });
  }
  return Math.min(lead, WEATHER_LEAD_MAX) * SOL_SECONDS;
}

// Game seconds until the next dust storm reaches a site, if it's within the
// site's forecast lead; otherwise null.
function forecast(site) {
  const lead = forecastLead(site);
  if (lead <= 0) return null;
  const i = state.sites.indexOf(site), home = homeSite();
  const due = [];
  if (site.nextEventIn !== null && site.nextEvent === "dust") due.push(site.nextEventIn);
  if (home.nextEventIn !== null && home.nextEvent === "global-dust") due.push(home.nextEventIn);
  for (const s of state.spreading) if (s.site === i) due.push(s.in);
  const now = localSteps(home);
  for (const e of state.events.scripted.slice(state.nextScripted)) {
    if (e.kind === "global-dust" || (e.kind === "dust" && scriptedSite(e) === i)) {
      due.push((scriptedStep(e) - now) * SIM_STEP);
    }
  }
  const soon = due.filter((s) => s <= lead + TIME_EPS);
  return soon.length ? Math.max(0, Math.min(...soon)) : null;
}
