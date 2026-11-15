// Player commands. Every player action, from the UI or the bot, goes through
// act(command), so it can be logged, replayed and saved:
//
//   act({ kind: "build", site: 0, tile: 57, type: "solar" })   // → null, or the refusal reason
//   act({ kind: "demolish", site: 0, tile: 57 })
//   act({ kind: "priority", site: 0, tile: 57, to: "low" })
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
};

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
function act(c) {
  const command = c && Object.hasOwn(COMMANDS, c.kind) ? COMMANDS[c.kind] : null;
  if (!command) return `Unknown command: ${c && c.kind}`;
  if (state.over) return "The mission is over";
  const site = Number.isInteger(c.site) ? state.sites[c.site] : undefined;
  const t = site && Number.isInteger(c.tile) ? site.tiles[c.tile] : undefined;
  if (!t) return "No such tile";
  const reason = command.blocker(c, site, t);
  if (reason) return reason;
  // The outpost whose flows change: the tile's before the command (a demolish
  // or cancel takes the tile out of it), or after (a build adds it).
  const touched = outpostOf(site, t);
  if (!command.apply(c, site, t)) return "Refused";   // the rule disagreed with its own blocker
  const outpost = touched || outpostOf(site, t);
  if (outpost) refreshFlows(outpost);
  const { tick, ...rest } = c;   // a replayed command's own tick is ignored: it's logged when applied
  state.log.push({ tick: state.tick, ...rest });
  return null;
}
