// Saving a game in progress. serialize() turns the state into a JSON string;
// restore() turns one back into the state, exactly, so the mission carries on
// as if it had never stopped. Storing the string is the UI's job (js/screens.js).
//
// A save is { format, game, mission, seed, difficulty, sol, ui, state }.
// `state` is everything in the simulation's state except:
//   - what the mission sets and play never changes (the mission object, its
//     events, specs and climate), rebuilt from the mission on restore
//   - the outbox of messages not yet shown
//   - the generator and the tiles, which are saved compactly: the generator
//     as its one integer, a site's terrain as one character per tile, and its
//     buildings as [tile index, building] pairs.
// The flows (rates, capacities, shortage shares, building levels) are saved
// as they are, not recomputed: a crew landing is decided from the last step's
// rates, so recomputing them between steps could change what happens next.
// `ui` holds whatever the UI wants back (the tips already shown); the
// simulation ignores it.
//
// A save in another format is refused, not migrated, after release too: a
// mission is short, and campaign progress is kept separately (js/screens.js).

// 2: state.checkpoints (replays). 3: sites' event timers, effects' sites,
// state.spreading. 4: outposts' radiation (both step 10). 5: sites' fog (step 11).
// 6: sites' next event kind (step 13). 7: state.vehicles (step 14).
// 8: rovers' cargo, jobs, cabin and radiation; crew aboard (step 15).
// 9: outposts' names, merges and built-in batteries; sites' features (step 16).
// 10: sites' discoveries and visited points of interest (step 17).
// 11: sites' buried ice and ice zones; rovers' surveys (step 18).
// 12, 13: instant cargo, the Robotic upgrade. 14: state.ships (step 20).
// 15: methane and LOX stores, tank capacity, ships' pumps, plants' outputs (step 21).
// 16: crew and rovers aboard ships, hops (step 22).
// 17: flights to the station, retired crew, orders, kits, outcrops and samples (step 23).
// 18: outposts' sampling. 19: Science Labs' Analyse samples switch.
// 20: state.relayAt, the relay satellite (step 24).
// 21: stats.damage.outside, crew with no bed spending the night outside.
// 22: rovers' loadedHere, so cargo moved off and back at one dock isn't a delivery.
// 23: buildings' kit flag, so cancelling one built from a kit gives the kit back.
// 24: ships' damage, after a hard landing. 25: outposts' delivered, so cargo
// carried back and forth counts as delivered once.
const SAVE_FORMAT = 25;

// A save that can't be continued. Its message is for the player.
class SaveError extends Error {
  constructor(message) {
    super(message);
    this.name = "SaveError";
  }
}

const SAVE_OLD = "This save is from another version and can't be continued";
const SAVE_DAMAGED = "This save is damaged and can't be continued";
const SAVE_NO_MISSION = "This save is for a mission this version doesn't have, and can't be continued";

// Left out of `state`, or saved in their own form.
const NOT_SAVED = ["mission", "events", "specs", "climate", "outbox", "rng", "sites"];

const TERRAIN_CHAR_OF = Object.fromEntries(Object.entries(TERRAIN_CHARS).map(([c, terrain]) => [terrain, c]));

function serialize(s, ui = {}) {
  const body = {};
  for (const [k, v] of Object.entries(s)) if (!NOT_SAVED.includes(k)) body[k] = v;
  body.rng = rngState(s.rng);
  body.sites = s.sites.map(({ tiles, fog, buried, outcrops, ...rest }) => ({
    ...rest,   // id, cols, rows, and anything else a site keeps, such as its event timer
    terrain: tiles.map((t) => TERRAIN_CHAR_OF[t.terrain]).join(""),
    fog: fog.join(""),   // one digit a tile
    buried: buried.join(""),
    outcrops: outcrops.join(""),   // a digit a tile: 0, 1 an outcrop, 2 sampled
    buildings: tiles.flatMap((t, i) => (t.building ? [[i, t.building]] : [])),
  }));
  return JSON.stringify({
    format: SAVE_FORMAT, game: GAME_VERSION,
    mission: s.mission.id, seed: s.seed, difficulty: s.difficulty, sol: s.sol,
    ui, state: body,
  });
}

// A save's envelope, checked: its format, mission, sol and the UI's part.
// Throws a SaveError if it can't be continued.
function readSave(json) {
  let save;
  try { save = JSON.parse(json); } catch { throw new SaveError(SAVE_DAMAGED); }
  if (!save || typeof save !== "object") throw new SaveError(SAVE_DAMAGED);
  if (save.format !== SAVE_FORMAT) throw new SaveError(SAVE_OLD);
  if (!MISSIONS.some((m) => m.id === save.mission)) throw new SaveError(SAVE_NO_MISSION);
  if (!DIFFICULTIES[save.difficulty] || !save.state || typeof save.state !== "object") throw new SaveError(SAVE_DAMAGED);
  return save;
}

// The state a save holds. It becomes the running state, as createState()'s does.
function restore(json) {
  const save = readSave(json);
  const mission = MISSIONS.find((m) => m.id === save.mission);
  const { rng, sites, ...rest } = save.state;
  if (!Number.isInteger(rng) || !Array.isArray(sites) || !Array.isArray(rest.outposts) || !Array.isArray(rest.crewMembers) ||
      !Array.isArray(rest.vehicles) || !Array.isArray(rest.ships)) {
    throw new SaveError(SAVE_DAMAGED);
  }
  const restoredSites = sites.map((site) => {
    const { cols, rows, terrain, buildings, fog, buried, outcrops, ...rest } = site || {};
    if (!Number.isInteger(cols) || !Number.isInteger(rows) || typeof terrain !== "string" ||
        terrain.length !== cols * rows || !Array.isArray(buildings) ||
        typeof fog !== "string" || !/^[0-9]*$/.test(fog) || fog.length !== cols * rows ||
        typeof buried !== "string" || !/^[01]*$/.test(buried) || buried.length !== cols * rows ||
        typeof outcrops !== "string" || !/^[012]*$/.test(outcrops) || outcrops.length !== cols * rows) throw new SaveError(SAVE_DAMAGED);
    const tiles = [...terrain].map((c, i) => {
      if (!TERRAIN_CHARS[c]) throw new SaveError(SAVE_DAMAGED);
      return { col: i % cols, row: Math.floor(i / cols), terrain: TERRAIN_CHARS[c], building: null };
    });
    for (const [i, building] of buildings) {
      if (!tiles[i] || !building || !BUILDINGS[building.type]) throw new SaveError(SAVE_DAMAGED);
      tiles[i].building = building;
    }
    return { ...rest, cols, rows, tiles, fog: [...fog].map(Number), buried: [...buried].map(Number), outcrops: [...outcrops].map(Number) };
  });
  const { events, specs, climate } = missionConfig(mission);
  state = {
    mission, seed: save.seed, difficulty: save.difficulty, rng: rngFrom(rng), events, specs, climate,
    ...rest,
    outbox: [],
    sites: restoredSites,
  };
  return state;
}
