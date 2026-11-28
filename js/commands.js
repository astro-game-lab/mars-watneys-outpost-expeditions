// Player commands. Every player action, from the UI or the bot, goes through
// act(command), so it can be logged, replayed and saved:
//
//   act({ kind: "build", site: 0, tile: 57, type: "solar" })   // → null, or the refusal reason
//   act({ kind: "demolish", site: 0, tile: 57 })
//   act({ kind: "priority", site: 0, tile: 57, to: "low" })
//   act({ kind: "drive", vehicle: 0, site: 0, tile: 80 })   // a rover, by id
//   act({ kind: "stop", vehicle: 0 })
//   act({ kind: "automate", vehicle: 0 })                   // the Robotic upgrade
//   act({ kind: "board", vehicle: 0, member: 0 })            // crew, by arrival number
//   act({ kind: "transfer", vehicle: 0, to: 1, member: 0 })  // from one rover to the one beside it
//   act({ kind: "load", vehicle: 0, resource: "water", amount: 50 })
//   act({ kind: "rename", outpost: 1, name: "Ice Field" })   // an outpost, by id
//   act({ kind: "ship-unload", ship: 0, resource: "materials", amount: 50 })   // a ship, by id
//   act({ kind: "fuel", ship: 0, on: true })                 // its pad's pump
//   act({ kind: "fly", ship: 0, to: 1 })                     // a hop to another site, by index
//   act({ kind: "board-ship", ship: 0, member: 2 })          // also leave-ship
//   act({ kind: "load-rover", ship: 0, vehicle: 1 })         // also unload-rover
//   act({ kind: "output", site: 0, tile: 57, to: "lox" })    // an Oxygen Plant: Air or Propellant
//
// A command is plain data. It names its tile by identity, a site index and a
// tile index, never by object. act() runs the action's *Blocker(), applies
// it if allowed, recomputes the outpost's flows so the HUD shows the effect
// straight away, even while paused, and logs it in state.log. A refused
// command changes nothing and isn't logged.
//
// Commands take effect between steps: one logged at tick t is applied before
// step t + 1, and a replay applies it at the same point. The UI never changes
// the simulation any other way (tests/commands.test.mjs checks the UI files).

const COMMANDS = {
  build: {
    blocker: (c, site, t) => buildBlocker(site, c.type, t),
    apply: (c, site, t) => build(site, c.type, t),
  },
  demolish: {
    blocker: (c, site, t) => demolishBlocker(site, t),
    apply: (c, site, t) => demolish(site, t),
  },
  cancel: {
    blocker: (c, site, t) => cancelBlocker(site, t),
    apply: (c, site, t) => cancel(site, t),
  },
  reinforce: {
    blocker: (c, site, t) => reinforceBlocker(site, t),
    apply: (c, site, t) => reinforce(site, t),
  },
  clean: {
    blocker: (c, site, t) => cleanBlocker(site, t),
    apply: (c, site, t) => clean(site, t),
  },
  priority: {
    blocker: (c, site, t) => priorityBlocker(site, t, c.to),
    apply: (c, site, t) => setPriority(site, t, c.to),
  },
  // Rovers: `vehicle` names one by id. `tile: false` commands name no tile.
  drive: {
    vehicle: true,
    blocker: (c, site, t, v) => routeBlocker(v, site, t),
    apply: (c, site, t, v) => drive(v, site, t),
  },
  stop: {
    vehicle: true, tile: false,
    blocker: (c, site, t, v) => stopBlocker(v),
    apply: (c, site, t, v) => stop(v),
  },
  automate: {
    vehicle: true, tile: false,
    blocker: (c, site, t, v) => automateBlocker(v),
    apply: (c, site, t, v) => automate(v),
  },
  "vehicle-priority": {
    vehicle: true, tile: false,
    blocker: (c, site, t, v) => vehiclePriorityBlocker(v, c.to),
    apply: (c, site, t, v) => setVehiclePriority(v, c.to),
  },
  board: {
    vehicle: true, tile: false,
    blocker: (c, site, t, v) => boardBlocker(v, memberByArrival(c.member)),
    apply: (c, site, t, v) => board(v, memberByArrival(c.member)),
  },
  leave: {
    vehicle: true, tile: false,
    blocker: (c, site, t, v) => leaveBlocker(v, memberByArrival(c.member)),
    apply: (c, site, t, v) => leave(v, memberByArrival(c.member)),
  },
  transfer: {
    vehicle: true, tile: false,
    blocker: (c, site, t, v) => transferBlocker(v, Number.isInteger(c.to) ? state.vehicles[c.to] : null, memberByArrival(c.member)),
    apply: (c, site, t, v) => transfer(v, state.vehicles[c.to], memberByArrival(c.member)),
  },
  load: {
    vehicle: true, tile: false,
    blocker: (c, site, t, v) => cargoBlocker(v, "load", c.resource, c.amount),
    apply: (c, site, t, v) => moveCargo(v, "load", c.resource, c.amount),
  },
  unload: {
    vehicle: true, tile: false,
    blocker: (c, site, t, v) => cargoBlocker(v, "unload", c.resource, c.amount),
    apply: (c, site, t, v) => moveCargo(v, "unload", c.resource, c.amount),
  },
  rename: {
    tile: false,
    blocker: (c) => renameBlocker(Number.isInteger(c.outpost) ? state.outposts[c.outpost] : null, c.name),
    apply: (c) => renameOutpost(state.outposts[c.outpost], c.name),
  },
  sample: {
    vehicle: true,
    blocker: (c, site, t, v) => sampleBlocker(v, site, t),
    apply: (c, site, t, v) => sample(v, site, t),
  },
  // A Science Lab's Analyse samples switch.
  analyse: {
    blocker: (c, site, t) => analyseBlocker(site, t, c.on),
    apply: (c, site, t) => setAnalyse(site, t, c.on),
  },
  // An outcrop beside an outpost, sampled by its crew on foot.
  "sample-here": {
    blocker: (c, site, t) => outpostSampleBlocker(site, t),
    apply: (c, site, t) => outpostSample(site, t),
  },
  survey: {
    vehicle: true, tile: false,
    blocker: (c, site, t, v) => surveyBlocker(v),
    apply: (c, site, t, v) => survey(v),
  },
  output: {
    blocker: (c, site, t) => outputBlocker(site, t, c.to),
    apply: (c, site, t) => setOutput(site, t, c.to),
  },
  // Orders from Earth: { kind: "order", items: { crate: 2, crew: 1 } }.
  order: {
    tile: false,
    blocker: (c) => orderBlocker(c.items),
    apply: (c) => placeOrder(c.items),
  },
  // Ships: `ship` names one by id (js/flight.js).
  fly: {
    ship: true, tile: false,
    blocker: (c, site, t, v, ship) => flightPlan(ship, c.to).blocker,
    apply: (c, site, t, v, ship) => fly(ship, c.to),
  },
  "board-ship": {
    ship: true, tile: false,
    blocker: (c, site, t, v, ship) => boardShipBlocker(ship, memberByArrival(c.member)),
    apply: (c, site, t, v, ship) => boardShip(ship, memberByArrival(c.member)),
  },
  "leave-ship": {
    ship: true, tile: false,
    blocker: (c, site, t, v, ship) => leaveShipBlocker(ship, memberByArrival(c.member)),
    apply: (c, site, t, v, ship) => leaveShip(ship, memberByArrival(c.member)),
  },
  "load-rover": {
    ship: true, tile: false,
    blocker: (c, site, t, v, ship) => loadRoverBlocker(ship, Number.isInteger(c.vehicle) ? state.vehicles[c.vehicle] : null),
    apply: (c, site, t, v, ship) => loadRover(ship, state.vehicles[c.vehicle]),
  },
  "unload-rover": {
    ship: true, tile: false,
    blocker: (c, site, t, v, ship) => unloadRoverBlocker(ship, Number.isInteger(c.vehicle) ? state.vehicles[c.vehicle] : null),
    apply: (c, site, t, v, ship) => unloadRover(ship, state.vehicles[c.vehicle]),
  },
  fuel: {
    ship: true, tile: false,
    blocker: (c, site, t, v, ship) => fuelBlocker(ship, c.on),
    apply: (c, site, t, v, ship) => setFuelling(ship, c.on),
  },
  "ship-load": {
    ship: true, tile: false,
    blocker: (c, site, t, v, ship) => shipCargoBlocker(ship, "load", c.resource, c.amount),
    apply: (c, site, t, v, ship) => moveShipCargo(ship, "load", c.resource, c.amount),
  },
  "ship-unload": {
    ship: true, tile: false,
    blocker: (c, site, t, v, ship) => shipCargoBlocker(ship, "unload", c.resource, c.amount),
    apply: (c, site, t, v, ship) => moveShipCargo(ship, "unload", c.resource, c.amount),
  },
};

// ---------- Who's there (D3) ----------
// You can look at any site and outpost, but act only where crew are: at the
// outpost, or aboard a rover docked there. A rover answers to its crew, or to
// the crew at its dock; a building beside a crewed rover can go up on its
// crew's say. Renaming changes nothing anyone has to do. Step 24's relay lets
// a few kinds through at crewless outposts. Stopping a rover is always
// allowed: one sent off with nobody aboard could otherwise never be halted.
// A robotic rover drives, loads and unloads itself (SELF_DRIVEN). Through a
// relay in orbit (step 24), RELAY_KINDS work anywhere: switching, not fixing.
const NOBODY_HERE = "Nobody's here to do that";
const NEEDS_CREW = "Needs crew: the relay can switch things, not fix them";
const RELAY_KINDS = ["priority", "output", "analyse", "vehicle-priority", "fuel", "fly", "ship-load", "ship-unload"];
const ANYWHERE = ["rename", "stop"];
// What a rover with the Robotic upgrade does by itself, with nobody there.
const SELF_DRIVEN = ["drive", "load", "unload"];
// Retired crew (at the career dose limit) do no work, but can switch things,
// as the relay can, and move themselves: board, leave, change rovers, and
// drive the rover they're in (one with nobody aboard needs working crew, or
// its Robotic upgrade), so one who retires out on a trip can come back.
const RETIRED_KINDS = [...RELAY_KINDS, "board", "leave", "transfer", "board-ship", "leave-ship", "drive"];
const RETIRED_ONLY = "Only retired crew here: they can switch things, not work";

// Whether crew at an outpost, or aboard what's docked there, can act on it:
// anyone for RETIRED_KINDS (`anyone`), otherwise only crew who still work.
const acting = (list, anyone) => list.some((m) => anyone || !m.retired);
function crewPresent(outpost, anyone = false) {
  return acting(crewAt(outpost), anyone) || state.vehicles.some((v) => acting(crewIn(v), anyone) && dockOf(v) === outpost) ||
    state.ships.some((ship) => acting(crewAboardShip(ship), anyone) && shipDock(ship) === outpost);
}

function presenceBlocker(c, site, t, v, ship) {
  const reason = localPresenceBlocker(c, site, t, v, ship, false);
  if (!reason) return null;
  // Retired crew there: switching yes, work no.
  const retired = localPresenceBlocker(c, site, t, v, ship, true) === null;
  if (retired && RETIRED_KINDS.includes(c.kind)) return null;
  if (relayActive()) return RELAY_KINDS.includes(c.kind) ? null : NEEDS_CREW;
  return retired ? RETIRED_ONLY : reason;
}

function localPresenceBlocker(c, site, t, v, ship, anyone) {
  if (ANYWHERE.includes(c.kind)) return null;
  const here = (o) => crewPresent(o, anyone);
  if (ship) {
    if (acting(crewAboardShip(ship), anyone)) return null;
    const dock = shipDock(ship);
    return dock && here(dock) ? null : NOBODY_HERE;
  }
  if (v) {
    if (acting(crewIn(v), anyone)) return null;
    if (v.autonomous && SELF_DRIVEN.includes(c.kind)) return null;
    const dock = dockOf(v);
    return dock && here(dock) ? null : NOBODY_HERE;
  }
  if (!t) return null;
  if (c.kind === "build") {
    const near = outpostsNear(site, t);
    const hold = near.length ? null : foundingHold(site, t);
    return near.some(here) || (hold && acting(crewAboard(hold), anyone)) || (!near.length && !hold) ? null : NOBODY_HERE;
  }
  const o = outpostOf(site, t);
  return !o || here(o) ? null : NOBODY_HERE;
}

// ---------- Hashing ----------
// JSON with every object's keys sorted, so a hash depends on values alone:
// the order fields happen to be created in means nothing.
function canonicalJson(value) {
  return JSON.stringify(value, (_, v) =>
    v && typeof v === "object" && !Array.isArray(v)
      ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, v[k]]))
      : v);
}

// FNV-1a, 32-bit, over a string's UTF-16 code units, as 8 hex digits.
function fnv1a(text) {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16).padStart(8, "0");
}

// A hash of the simulation's state, for a replay's checkpoints. It leaves out
// what records the run without changing it (the command log and the
// checkpoints), and the outbox, which the UI empties on its own schedule.
const HASH_LEFT_OUT = ["outbox", "log", "checkpoints"];
function stateHash(s = state) {
  const view = { ...s, mission: s.mission.id };
  for (const k of HASH_LEFT_OUT) delete view[k];
  return fnv1a(canonicalJson(view));
}

// ---------- Commands ----------
// Do a command, or say why not. Returns null on success, or a player-facing reason.
// While a replay plays, the player's commands are refused: the replay's own
// go through applyCommand().
function act(c) {
  if (playback) return "Watching a replay";
  return applyCommand(c);
}

function applyCommand(c) {
  const command = c && Object.hasOwn(COMMANDS, c.kind) ? COMMANDS[c.kind] : null;
  if (!command) return `Unknown command: ${c && c.kind}`;
  if (state.over) return "The mission is over";
  const v = command.vehicle && Number.isInteger(c.vehicle) ? state.vehicles[c.vehicle] : undefined;
  if (command.vehicle && !v) return "No such rover";
  const ship = command.ship && Number.isInteger(c.ship) ? state.ships[c.ship] : undefined;
  if (command.ship && !ship) return "No such ship";
  let site, t;
  if (command.tile !== false) {
    site = Number.isInteger(c.site) ? state.sites[c.site] : undefined;
    t = site && Number.isInteger(c.tile) ? site.tiles[c.tile] : undefined;
    if (!t) return "No such tile";
  }
  const reason = command.blocker(c, site, t, v, ship) || presenceBlocker(c, site, t, v, ship);
  if (reason) return reason;
  // The outpost whose flows change: the tile's, or the rover's dock, before
  // the command (a demolish takes the tile out of it, a drive leaves the
  // dock), or after (a build adds it, a stop may dock).
  const where = () => (v ? dockOf(v) : ship ? shipDock(ship) : t ? outpostOf(site, t) : null);
  const touched = where();
  if (!command.apply(c, site, t, v, ship)) return "Refused";   // the rule disagreed with its own blocker
  const outpost = touched || where();
  if (outpost) refreshFlows(outpost);
  const { tick, ...rest } = c;   // a replayed command's own tick is ignored: it's logged when applied
  state.log.push({ tick: state.tick, ...rest });
  return null;
}

// ---------- Replays ----------
// A replay is the seed and the command log: the simulation is deterministic,
// so playing the log back on the same seed gives the same mission, step for
// step. Its checkpoints, hashed as the mission was played, let playback
// notice a run that comes out differently, say from another version, and say
// so rather than show a silently different game.
//
//   { format, game, mission, seed, difficulty, end: { tick, result }, log, checkpoints }

const REPLAY_FORMAT = 1;

class ReplayError extends Error {
  constructor(message) {
    super(message);
    this.name = "ReplayError";
  }
}

const REPLAY_BAD = "This file isn't a replay this game can play";
const REPLAY_OLD = "This replay is from another version and can't be played";
const REPLAY_DIVERGED = "This replay doesn't match: it may be from a different version";

// The replay of a mission, so far. Its last checkpoint is always the state now.
function replayOf(s = state) {
  const last = s.checkpoints[s.checkpoints.length - 1];
  const checkpoints = last && last.tick === s.tick
    ? s.checkpoints
    : [...s.checkpoints, { tick: s.tick, hash: stateHash(s) }];
  return {
    format: REPLAY_FORMAT, game: GAME_VERSION,
    mission: s.mission.id, seed: s.seed, difficulty: s.difficulty,
    end: { tick: s.tick, result: s.over },
    log: s.log, checkpoints,
  };
}

// A replay from a file, checked. Throws a ReplayError the player can read.
function readReplay(json) {
  let r;
  try { r = typeof json === "string" ? JSON.parse(json) : json; } catch { throw new ReplayError(REPLAY_BAD); }
  if (!r || typeof r !== "object" || !Number.isInteger(r.format)) throw new ReplayError(REPLAY_BAD);   // no format: not a replay at all
  if (r.format !== REPLAY_FORMAT) throw new ReplayError(REPLAY_OLD);
  const tickOk = (t) => Number.isInteger(t) && t >= 0;
  const ok = MISSIONS.some((m) => m.id === r.mission) &&
    Object.hasOwn(DIFFICULTIES, r.difficulty) &&
    Number.isInteger(r.seed) && r.seed >= 0 && r.seed <= 0xffffffff &&
    r.end && tickOk(r.end.tick) &&
    Array.isArray(r.log) && r.log.every((c, i) => c && typeof c === "object" && typeof c.kind === "string" &&
      tickOk(c.tick) && c.tick <= r.end.tick && (i === 0 || c.tick >= r.log[i - 1].tick)) &&
    Array.isArray(r.checkpoints) && r.checkpoints.length > 0 &&
    r.checkpoints.every((p, i) => p && tickOk(p.tick) && typeof p.hash === "string" && /^[0-9a-f]{8}$/.test(p.hash) &&
      (i === 0 || p.tick > r.checkpoints[i - 1].tick)) &&
    r.checkpoints[r.checkpoints.length - 1].tick === r.end.tick;
  if (!ok) throw new ReplayError(REPLAY_BAD);
  return {
    format: r.format, game: r.game, mission: r.mission, seed: r.seed, difficulty: r.difficulty,
    end: { tick: r.end.tick, result: r.end.result ?? null },
    log: r.log.map((c) => ({ ...c })), checkpoints: r.checkpoints.map((p) => ({ tick: p.tick, hash: p.hash })),
  };
}

// The replay being played, or null: { replay, next (log index), checked
// (checkpoints compared), diverged: null | { tick, sol, reason } }.
let playback = null;

// Start playing a replay (from readReplay()) from its first tick. The state
// becomes the replay's.
function startPlayback(replay) {
  createState(MISSIONS.find((m) => m.id === replay.mission), replay.seed, replay.difficulty);
  playback = { replay, next: 0, checked: 0, diverged: null };
  compareCheckpoints();
  return state;
}

function stopPlayback() {
  playback = null;
}

// Compare every checkpoint recorded since last time with the replay's.
function compareCheckpoints() {
  const theirs = playback.replay.checkpoints;
  while (!playback.diverged && playback.checked < state.checkpoints.length) {
    const mine = state.checkpoints[playback.checked], want = theirs[playback.checked];
    if (!want || mine.tick !== want.tick || mine.hash !== want.hash) {
      playback.diverged = { tick: mine.tick, sol: state.sol, reason: REPLAY_DIVERGED };
    } else playback.checked++;
  }
  // The replay's final checkpoint may be mid-sol: check it on its tick.
  const last = theirs[theirs.length - 1];
  if (!playback.diverged && state.tick === last.tick && playback.checked === theirs.length - 1) {
    if (stateHash() !== last.hash) playback.diverged = { tick: state.tick, sol: state.sol, reason: REPLAY_DIVERGED };
    else playback.checked++;
  }
}

// "playing", "done" (at the replay's end) or "diverged" (see playback.diverged).
function playbackStatus() {
  if (playback.diverged) return "diverged";
  return state.tick >= playback.replay.end.tick || state.over ? "done" : "playing";
}

// One step of playback: the commands logged at this tick, then updateGame().
function stepPlayback() {
  if (playbackStatus() !== "playing") return playbackStatus();
  const { log } = playback.replay;
  while (playback.next < log.length && log[playback.next].tick === state.tick) {
    const refused = applyCommand(log[playback.next++]);
    if (refused) {
      // It was accepted when the mission was played, so this run has gone its own way.
      playback.diverged = { tick: state.tick, sol: state.sol, reason: REPLAY_DIVERGED };
      return "diverged";
    }
  }
  updateGame();
  compareCheckpoints();
  return playbackStatus();
}

// Jump to a tick: back to the start and forward again if it's behind, then
// step forward, at most `budget` steps this call (so the UI can spread a long
// jump across frames). Messages from the steps skipped over are dropped.
// Returns true once there, or once playback can go no further.
function seekPlayback(tick, budget = Infinity) {
  if (tick < state.tick) startPlayback(playback.replay);
  for (let n = 0; n < budget && state.tick < tick; n++) {
    const status = stepPlayback();
    state.outbox.length = 0;
    if (status !== "playing") return true;
  }
  return state.tick >= tick || playbackStatus() !== "playing";
}
