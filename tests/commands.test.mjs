// Every player action is a command through act() (js/commands.js): checked by
// its blocker, applied, and logged. That one path is what lets a run be saved
// and replayed, so nothing else may change the simulation, the UI included.

import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { play } from "./bot.mjs";
import { home } from "./helpers.mjs";
import { ROOT, loadSim, snapshot } from "./load-sim.mjs";
import { STRATEGIES } from "./strategies.mjs";

function setUp() {
  const sim = loadSim();
  sim.createState({ ...sim.missionById("the-outpost"), events: null }, 1, "normal");
  return sim;
}
// A command's tile, by identity.
const at = (sim, t) => ({ site: 0, tile: sim.tileIndex(home(sim).site, t) });
const freeFor = (sim, type) => home(sim).site.tiles.find((t) => !sim.buildBlocker(home(sim).site, type, t));
const building = (sim, type) => home(sim).site.tiles.find((t) => t.building && t.building.type === type);

test("every kind of command has a blocker and an action", () => {
  const { COMMANDS } = loadSim();
  const kinds = Object.keys(COMMANDS);
  assert.deepEqual([...kinds].sort(), ["analyse", "automate", "board", "board-ship", "build", "cancel", "clean", "demolish", "drive", "fly", "fuel", "leave", "leave-ship", "load", "load-rover", "order", "output", "priority", "reinforce", "rename", "sample", "sample-here", "ship-load", "ship-unload", "stop", "survey", "transfer", "unload", "unload-rover", "vehicle-priority"]);
  for (const k of kinds) {
    assert.equal(typeof COMMANDS[k].blocker, "function", `${k} blocker`);
    assert.equal(typeof COMMANDS[k].apply, "function", `${k} apply`);
  }
});

test("an accepted command is applied and logged with the tick it happened at", () => {
  const sim = setUp();
  for (let i = 0; i < 7; i++) sim.updateGame();
  const t = freeFor(sim, "solar");
  assert.equal(sim.act({ kind: "build", ...at(sim, t), type: "solar" }), null);
  assert.equal(t.building.type, "solar");
  assert.equal(snapshot(sim.state.log), snapshot([{ tick: 7, kind: "build", ...at(sim, t), type: "solar" }]));
});

test("a refused command returns its blocker's reason, changes nothing, and isn't logged", () => {
  const sim = setUp();
  const { site } = home(sim);
  const cases = [
    [{ kind: "build", ...at(sim, building(sim, "habitat")), type: "solar" }, sim.buildBlocker(site, "solar", building(sim, "habitat"))],
    [{ kind: "demolish", ...at(sim, site.tiles[0]) }, sim.demolishBlocker(site, site.tiles[0])],
    [{ kind: "cancel", ...at(sim, building(sim, "habitat")) }, "Not under construction"],
    [{ kind: "clean", ...at(sim, building(sim, "habitat")) }, "Only Solar Arrays collect dust"],
    [{ kind: "priority", ...at(sim, building(sim, "habitat")), to: "nonsense" }, "Unknown priority"],
  ];
  for (const [command, reason] of cases) {
    const before = snapshot(sim.state);
    assert.ok(reason, `${command.kind} should be refused`);
    assert.equal(sim.act(command), reason, command.kind);
    assert.equal(snapshot(sim.state), before, `${command.kind} changed the state`);
  }
  assert.equal(sim.state.log.length, 0);
});

test("unknown kinds, missing tiles and finished missions are refused with a reason, not an exception", () => {
  const sim = setUp();
  const t = freeFor(sim, "solar");
  assert.match(sim.act({ kind: "teleport", ...at(sim, t) }), /Unknown command/);
  assert.match(sim.act({ kind: "toString", ...at(sim, t) }), /Unknown command/);
  assert.match(sim.act(null), /Unknown command/);
  assert.equal(sim.act({ kind: "build", site: 0, tile: 99999, type: "solar" }), "No such tile");
  assert.equal(sim.act({ kind: "build", site: 5, tile: 1, type: "solar" }), "No such tile");
  assert.equal(sim.act({ kind: "build", site: 0, tile: "3", type: "solar" }), "No such tile");
  sim.finish("lose", "health");
  assert.equal(sim.act({ kind: "build", ...at(sim, t), type: "solar" }), "The mission is over");
  assert.equal(sim.state.log.length, 0);
});

test("a command's own tick is ignored: it's logged at the tick it's applied", () => {
  const sim = setUp();
  const t = freeFor(sim, "solar");
  assert.equal(sim.act({ tick: 9999, kind: "build", ...at(sim, t), type: "solar" }), null);
  assert.equal(sim.state.log[0].tick, 0);
});

test("a command recomputes the outpost's flows, so the HUD can show its effect while paused", () => {
  const sim = setUp();
  const { outpost } = home(sim);
  const lab = freeFor(sim, "lab");
  sim.state.credits = 1e6;
  outpost.resources.materials = 1e6;
  sim.act({ kind: "build", ...at(sim, lab), type: "lab" });
  lab.building.construct = 0;   // finish it by hand
  delete lab.building.queued.construct;
  sim.refreshFlows(outpost);
  const before = outpost.rates.power;
  assert.equal(sim.act({ kind: "priority", ...at(sim, lab), to: "off" }), null);
  assert.ok(outpost.rates.power > before, `switching the Lab off should save power: ${before} → ${outpost.rates.power}`);
});

test("a new mission starts with its flows already worked out", () => {
  const sim = setUp();
  const { outpost } = home(sim);
  assert.ok(Object.keys(outpost.rates).length > 0);
  assert.ok(outpost.crewCapacity > 0);
});

test("the bot's whole run is in state.log, and replaying the log gives the same run", () => {
  // Flare Watch's winning strategy builds, sets priorities and reinforces.
  const seed = loadSim().missionById("flare-watch").seed;
  const args = { mission: "flare-watch", seed, difficulty: "martian", moves: STRATEGIES["flare-watch"].win };
  const { state } = play(args);
  const log = JSON.parse(snapshot(state.log));
  assert.ok(log.length >= STRATEGIES["flare-watch"].win.length, `only ${log.length} commands`);
  for (const kind of ["build", "priority", "reinforce"]) assert.ok(log.some((c) => c.kind === kind), `${kind} commands are logged`);

  // Apply each logged command just before the step after its tick, as the UI does.
  const sim = loadSim();
  sim.createState(sim.missionById("flare-watch"), seed, "martian");
  let next = 0;
  while (!sim.state.over && sim.state.tick < 20000) {
    while (next < log.length && log[next].tick === sim.state.tick) assert.equal(sim.act(log[next++]), null);
    sim.updateGame();
    sim.state.outbox.length = 0;
  }
  assert.equal(next, log.length, "every command was replayed");
  assert.equal(snapshot({ ...sim.state, mission: null }), snapshot({ ...state, mission: null }));
});

test("the UI changes the simulation only through act()", () => {
  // Rule functions that change the state. The UI may read the state, and call
  // blockers to explain a refusal, but never call these.
  const MUTATORS = [
    "build", "demolish", "cancel", "reinforce", "clean", "setPriority", "refreshFlows", "computeFlows",
    "startJob", "addWork", "spend", "addStock", "setStock", "addCrewMember", "removeCrewMember",
    "updateWork", "updateTemperatures", "updateDust", "updateEvents", "finish", "tryCrewArrival",
    "addOutpostTile", "removeOutpostTile", "placeStartingOutpost",
    "drive", "stop", "setVehiclePriority", "spawnVehicle", "updateVehicles",
    "board", "leave", "moveCargo", "drawFromHolds", "stepOutToBuild", "transfer", "disembarkIfOut", "reveal", "replan", "survey", "finishSurvey",
    "scheduleDelivery", "updateShips", "land", "moveShipCargo", "setFuelling", "setOutput", "pumpShips",
    "fly", "boardShip", "leaveShip", "loadRover", "unloadRover", "updateShipCrew", "arriveFromHop", "placeOrder", "backFromStation", "sample", "moveAllSamples", "analyseSamples", "outpostSample", "outpostSamplingStep", "setAnalyse", "updateRelay",
  ];
  const call = new RegExp(`(?<![\\w.$])(${MUTATORS.join("|")})\\s*\\(`);
  const code = (src) => src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "");
  for (const file of ["js/render.js", "js/worldmap.js", "js/ui.js", "js/panels.js", "js/screens.js", "js/main.js"]) {
    const lines = code(fs.readFileSync(path.join(ROOT, file), "utf8")).split("\n");
    const bad = lines.findIndex((l) => call.test(l));
    assert.equal(bad, -1, `${file}:${bad + 1} changes the simulation directly: ${lines[bad]?.trim()}`);
  }
});

test("commands from outside data are refused, never thrown on or half-applied", () => {
  // A replay file is outside data: a command in it may name anything.
  const sim = setUp();
  const { site } = home(sim);
  const free = freeFor(sim, "solar"), hab = building(sim, "habitat");
  const before = snapshot(sim.state);
  const cases = [
    [{ kind: "build", ...at(sim, free), type: "nonsense" }, "Unknown building"],
    [{ kind: "build", ...at(sim, free), type: "toString" }, "Unknown building"],
    [{ kind: "build", ...at(sim, free), type: "__proto__" }, "Unknown building"],
    [{ kind: "build", ...at(sim, free) }, "Unknown building"],
    [{ kind: "priority", ...at(sim, hab), to: "toString" }, "Unknown priority"],
    [{ kind: "priority", ...at(sim, hab), to: "constructor" }, "Unknown priority"],
    [{ kind: "priority", ...at(sim, hab), to: 3 }, "Unknown priority"],
    [{ kind: "build", site: "length", tile: 1, type: "solar" }, "No such tile"],
    [{ kind: "build", site: 0.5, tile: 1, type: "solar" }, "No such tile"],
    [{ kind: "build", site: 0, tile: -1, type: "solar" }, "No such tile"],
  ];
  for (const [command, reason] of cases) assert.equal(sim.act(command), reason, snapshot(command));
  assert.equal(snapshot(sim.state), before);
  assert.equal(site.tiles[sim.tileIndex(site, hab)].building.priority, "critical");
});

test("stateHash depends on the simulation's values, not on key order or on records of the run", () => {
  const sim = setUp();
  const h = sim.stateHash();
  assert.match(h, /^[0-9a-f]{8}$/);
  assert.equal(sim.canonicalJson({ b: 1, a: { d: 2, c: 3 } }), sim.canonicalJson({ a: { c: 3, d: 2 }, b: 1 }));
  sim.state.outbox.push({ kind: "say", text: "hello", tone: "" });
  sim.state.log.push({ tick: 0, kind: "clean", site: 0, tile: 0 });
  assert.equal(sim.stateHash(), h, "the outbox and the log don't count");
  sim.state.credits += 1;
  assert.notEqual(sim.stateHash(), h, "a value does");
});
