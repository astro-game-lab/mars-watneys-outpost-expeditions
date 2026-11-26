// What the briefings and tips tell the player, checked against the numbers the
// game runs on. Each claim below is rebuilt from the data and must appear in
// the text word for word, so changing a rate, cost or objective without the
// text fails here, and so does text that drifts from the rule. (Claims about
// the real Mars are sourced in docs/PHYSICS.md § Claims instead.)
//
// A new number in a briefing or tip gets a row here.

import test from "node:test";
import assert from "node:assert/strict";
import { loadSim } from "./load-sim.mjs";

const WORDS = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"];
const n = (x) => x.toLocaleString("en-US");   // 2,150

// A mission's state, for its own specs (a mission can override buildings).
function mission(id) {
  const sim = loadSim();
  sim.createState({ ...sim.missionById(id), events: null }, 1, "normal");
  return sim;
}
const textOf = (sim, id) => {
  const m = sim.missionById(id);
  return [...m.briefing, ...(m.tips || [])].join("\n");
};
const objective = (sim, id, type) => sim.missionById(id).objectives.find((o) => o.type === type);
const deadline = (sim, id) => sim.missionById(id).failures.find((f) => f.type === "deadline").sol;

// [mission, what the text must say, built from the data]
const CLAIMS = [
  // Rates, costs and rules.
  ["thin-air", (s) => `Each Oxygen Plant makes ${s.spec("moxie").produces.oxygen} oxygen a second`],
  ["thin-air", (s) => `each crew member breathes ${s.CREW_NEEDS.oxygen} on Normal`],
  ["thin-air", (s) => `An Oxygen Plant draws ${s.spec("moxie").consumes.power} power`],
  ["dust-season", (s) => `Nuclear Generator: ${s.spec("nuclear").cost.materials} materials and ${s.spec("nuclear").cost.credits} credits`],
  ["dust-season", (s) => `${WORDS[s.DUST_STORM_FACTOR]} times faster than clear skies`],
  ["flare-watch", (s) => `A Radiation Shield blocks ${s.spec("shield").radiation}%`],
  ["flare-watch", (s) => `blocks another ${s.REINFORCE.radiation}%`],
  ["crew-rotation", (s) => `Each Habitat sleeps ${WORDS[s.BUILDINGS.habitat.crew]}`],
  ["crew-rotation", (s) => `${Math.round(s.CREW_SCIENCE_BONUS * 100)}% more productive`],
  ["crew-rotation", (s) => s.missionById("crew-rotation").crewArrivalSols === 1 ? "there's a lander every sol" : "(not every sol)"],
  ["the-outpost", (s) => `a new crew member every ${WORDS[s.CREW_ARRIVAL_SOLS]} sols`],
  ["field-trip", (s) => `sees the ground for ${s.ROVER.reveal} tiles around it`],
  ["fill-it-up", (s) => `the plant drinks ${s.spec("methane").consumes.water} water a second`],
  ["fill-it-up", (s) => `A Methane Plant needs ${s.spec("methane").consumes.power} power`],
  ["fill-it-up", (s) => s.spec("nuclear").produces.power === s.spec("methane").consumes.power ? "a Nuclear Generator's worth" : "(not a Nuclear Generator's worth)"],
  ["ice-line", (s) => `on ice they pull out ${s.iceFactorText()}`],
  ["going-home", (s) => s.missionById("going-home").startShip.tanks === 0.2 ? "tanks are a fifth full" : "(not a fifth full)"],
  // Objectives and deadlines.
  ["first-night", (s) => `get through ${WORDS[objective(s, "first-night", "sol").value - 1]} nights`],
  ["ice-line", (s) => `NASA wants ${n(objective(s, "ice-line", "stock").value)} units of water banked before Sol ${deadline(s, "ice-line")}`],
  ["thin-air", (s) => `Get the crew up to ${WORDS[objective(s, "thin-air", "crew").value]}`],
  ["dust-season", (s) => `Earn ${n(objective(s, "dust-season", "credits").value)} credits for the science program before Sol ${deadline(s, "dust-season")}`],
  ["long-night", (s) => `Hold out until Sol ${objective(s, "long-night", "sol").value} with ${objective(s, "long-night", "stock").value} food in the stores, before Sol ${deadline(s, "long-night")} starts`],
  ["flare-watch", (s) => `exposure down to ${objective(s, "flare-watch", "radiation").value}% and hold out until Sol ${objective(s, "flare-watch", "sol").value}`],
  ["flare-watch", (s) => `passing ${Math.round(s.missionById("flare-watch").failures.find((f) => f.type === "dose").value * 100)}% of their career limit`],
  ["crew-rotation", (s) => `Get the crew up to ${WORDS[objective(s, "crew-rotation", "crew").value]} before Sol ${deadline(s, "crew-rotation")}`],
  ["the-outpost", (s) => `until Sol ${objective(s, "the-outpost", "sol").value} and earn ${n(objective(s, "the-outpost", "credits").value)} credits`],
  ["ice-run", (s) => `Keep at least ${s.missionById("ice-run").failures.find((f) => f.type === "stockBelow").value} water at home`],
  ["supply-line", (s) => `delivering at least ${objective(s, "supply-line", "delivered").value} units`],
  ["pad", (s) => `Have ${objective(s, "pad", "unloaded").value} materials land`],
  ["sample-return", (s) => `Sell ${objective(s, "sample-return", "samples").value} samples from ${WORDS[objective(s, "sample-return", "samples").sites]} sites`],
  ["mars-base", (s) => `until Sol ${objective(s, "mars-base", "sol").value} and earn ${n(objective(s, "mars-base", "credits").value)} credits`],
];

for (const [id, says] of CLAIMS) {
  test(`${id} tells the truth: ${says.toString().slice(6, 70)}…`, () => {
    const sim = mission(id);
    const want = says(sim);
    assert.ok(textOf(sim, id).includes(want), `${id}'s briefing or tips should say "${want}"`);
  });
}

// Every "Sol N" a briefing or tip names is one the mission's rules use: an
// objective, a deadline or a scripted event (Sol 1 is where it starts).
test("every sol a briefing or tip names is one its mission's rules use", () => {
  const sim = loadSim();
  for (const m of sim.MISSIONS) {
    const sols = new Set([1]);
    for (const o of m.objectives) if (o.type === "sol") sols.add(o.value);
    for (const f of m.failures) if (f.sol !== undefined) sols.add(f.sol);
    for (const e of (m.events && m.events.scripted) || []) if (e.sol !== undefined) sols.add(e.sol);
    for (const [, sol] of textOf(sim, m.id).matchAll(/Sol (\d+)/g)) {
      assert.ok(sols.has(Number(sol)), `${m.id} names Sol ${sol}, which none of its objectives, deadlines or events use (${[...sols].join(", ")})`);
    }
  }
});

// Claims the code holds as literals, checked by behaviour.
test("a dust storm cuts solar output by 70%, as Dust Season says", () => {
  const sim = mission("dust-season");
  assert.ok(textOf(sim, "dust-season").includes("cuts solar output by 70%"));
  const o = sim.state.outposts[0];
  const array = sim.buildings(o).find((t) => t.building.type === "solar");
  array.building.dust = 0;
  const clear = sim.outputMultiplier(o, array);
  sim.addEffect("dust", "storm", 30, o.site);
  assert.ok(Math.abs(sim.outputMultiplier(o, array) / clear - 0.3) < 1e-9);
});

test("exposure above 50% hurts the crew, as Flare Watch says", () => {
  const sim = mission("flare-watch");
  assert.ok(textOf(sim, "flare-watch").includes("Exposure above 50% hurts the crew"));
  const o = sim.state.outposts[0];
  const m = sim.state.crewMembers[0];
  // Everyday exposure is under 50%: no harm, and health recovers.
  m.health = 80;
  sim.updateGame();
  assert.ok(o.radiation < 50 && m.health >= 80, `${o.radiation}%: no harm`);
  // A flare takes it over 50%: the harm is what's over 50, scaled.
  sim.addEffect("flare", "flare", 30, null);
  sim.updateGame();
  m.health = 80;
  sim.updateGame();
  assert.ok(o.radiation > 50, `${o.radiation}% in a flare`);
  const lost = 80 - m.health;
  assert.ok(Math.abs(lost - (o.radiation - 50) * 0.08 * sim.SIM_STEP) < 1e-6, `lost ${lost} at ${o.radiation}%`);
});

test("Going Home's ship holds about two fifths of what the climb needs", () => {
  const sim = mission("going-home");
  assert.ok(textOf(sim, "going-home").includes("about two fifths of what the climb needs"));
  const ship = sim.state.ships[0];
  const need = sim.flightPlan(ship, "orbit").need;
  for (const k of ["methane", "lox"]) {
    const share = ship.tanks[k] / need[k];
    assert.ok(share > 0.35 && share < 0.45, `${k}: ${share.toFixed(2)} of the need`);
  }
});

test("First Hop's distance to Ares Vallis is right", () => {
  const sim = mission("first-hop");
  const km = sim.siteDistanceKm(sim.SITES.acidalia, sim.SITES["ares-vallis"]);
  assert.ok(textOf(sim, "first-hop").includes("Ares Vallis is 760 km away"));
  assert.ok(Math.abs(km - 760) < 15, `${Math.round(km)} km`);
});

test("First Night's Sun starts going down in about a minute", () => {
  const sim = mission("first-night");
  assert.ok(textOf(sim, "first-night").includes("In about a minute the Sun starts going down"));
  const start = sim.localSolTime(sim.homeSite());
  let steps = 0;
  while (sim.daylight(sim.localSolTime(sim.homeSite())) >= sim.daylight(start) || sim.localSolTime(sim.homeSite()) < 0.5) { sim.updateGame(); sim.state.outbox.length = 0; steps++; }
  // Evening's dimmer sun comes at about 42 s, sunset at about 66 s: "about a minute".
  const seconds = steps * sim.SIM_STEP;   // game seconds, which are real seconds at 1×
  assert.ok(seconds >= 40 && seconds <= 75, `${seconds} s`);
});

test("Watney's tips and lines quote the right numbers", () => {
  const sim = mission("the-outpost");
  const cooling = sim.TIPS.find((t) => t.id === "habitatCooling").text;
  assert.ok(cooling.includes(`below about ${Math.round(sim.COLD_K - 273.15)} °C`));
  assert.ok(sim.WATNEY_LINES.sleepOut.includes(`Another Habitat sleeps ${WORDS[sim.BUILDINGS.habitat.crew]}`));
});
