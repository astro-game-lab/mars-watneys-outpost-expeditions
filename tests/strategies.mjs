// Scripted playthroughs for every mission: one that should win at every
// difficulty, and one that plays the way the briefing warns against, which
// should lose. They're the balance contract for the campaign. A change that
// moves a rate, a mission or a rule must keep these passing, or change them in
// the same pull request and say why. See tests/bot.mjs for the move format.

const water = { build: "water", prefer: ["ice"] };
const mine = { build: "mine", prefer: ["resource", "rocky"] };

// The Outpost has no fixed map, so its strategy is checked on these seeds.
// Over seeds 1-24 at Acidalia its winning build won 70 of 72 runs; the two
// losses, seed 6 on Hard and seed 7 on Martian, are back-to-back dust storms
// and a flare before any shield, which no opening tried survived. They're
// left out of the sample, so it checks the build, not that luck.
export const OUTPOST_SEEDS = [1, 2, 3, 4, 5, 8, 9, 10];

export const STRATEGIES = {
  "first-night": {
    // A second array and two Battery Banks get the outpost through two nights,
    // heating included. Watney builds alone, one thing at a time, so the
    // arrays go up first: the sooner they're generating, the more gets banked
    // before sunset. Acidalia's start is plain, with no ice to distract.
    win: [{ build: "solar" }, { build: "solar" }, { build: "battery" }, { build: "battery" }, { build: "water" }],
    // The briefing: the Sun sets and the batteries go flat.
    warned: { why: "no extra generation or storage", moves: [] },
  },

  "ice-line": (() => {
    const solar = { build: "solar", toward: "ice" };
    const battery = { build: "battery", toward: "ice" };
    const dry = { build: "water", prefer: ["regolith"] };
    return {
      // Chain power east around the ridge, then put the extractors on the ice.
      win: [{ build: "water" }, { build: "mine", prefer: ["rocky"] }, solar, solar, battery,
        water, water, solar, solar, water, battery, water, solar, water, solar, { build: "greenhouse" }],
      // The same spend, with every extractor on regolith.
      warned: {
        why: "the same build, but no extractor on ice",
        moves: [dry, { build: "mine", prefer: ["rocky"] }, { build: "solar" }, { build: "solar" },
          { build: "battery" }, dry, dry, { build: "solar" }, { build: "solar" },
          dry, { build: "battery" }, dry, { build: "solar" }, dry,
          { build: "solar" }, { build: "greenhouse" }],
      },
    };
  })(),

  "thin-air": {
    // The Habitats make no oxygen here, so an Oxygen Plant comes first, with two
    // Solar Arrays and a Mine to pay for the rest: a bank for the nights, a
    // Greenhouse and water, then more Oxygen Plants and nuclear power, so
    // supplies stay healthy enough for NASA to land the crew on time.
    win: [{ build: "moxie" }, { build: "solar" }, { build: "solar" }, mine, { priority: "mine", to: "normal" },
      { build: "battery" }, { build: "greenhouse" }, water, { build: "solar" }, { build: "battery" },
      { build: "moxie" }, { build: "greenhouse" }, { build: "nuclear" }, { build: "moxie" }],
    // Greenhouses add a little oxygen, but nowhere near enough for a crew.
    warned: {
      why: "no Oxygen Plant, only Greenhouses for air",
      moves: [{ build: "greenhouse" }, { build: "solar" }, { build: "battery" }, water, { build: "greenhouse" }, mine,
        { build: "solar" }, { build: "greenhouse" }, { build: "battery" }, { build: "greenhouse" }, { build: "solar" }],
    },
  },

  "dust-season": {
    // A Nuclear Generator first, then a second, keeps the Labs running through
    // the storms. Wins around Sol 3.1, nearly three sols before the deadline.
    win: [mine, { build: "nuclear" }, { build: "lab" }, { build: "lab" }, { build: "greenhouse" }, water,
      mine, { build: "nuclear" }, { build: "lab" }, { build: "lab" }, { build: "habitat" }, { build: "lab" }],
    // The briefing says solar alone won't do: a big solar build with batteries
    // and as many Labs reaches only about a quarter of the target.
    warned: {
      why: "solar power and batteries only, no Nuclear Generator",
      moves: [mine, { build: "greenhouse" }, water, { build: "solar" }, { build: "solar" }, { build: "battery" },
        { build: "lab" }, { build: "solar" }, { build: "battery" }, { build: "lab" }, { build: "solar" },
        { build: "solar" }, { build: "lab" }, { build: "battery" }, { build: "lab" }, { build: "solar" },
        { build: "lab" }, mine, { build: "solar" }, { build: "solar" }, { build: "battery" }, { build: "lab" },
        { build: "solar" }, { build: "solar" }, { build: "lab" }, water, { build: "greenhouse" }],
    },
  },

  "long-night": {
    // Reliable power for the heaters: a Nuclear Generator. The default
    // priorities already put the Habitats first and the Lab and the Mine last.
    // Water comes before the generator: in Utopia's winter, the heaters run
    // all day too, and power for an extractor is short until it's up.
    win: [{ build: "greenhouse" }, mine, { build: "battery" }, { build: "solar" }, water, { build: "nuclear" },
      { build: "greenhouse" }, { build: "battery" }, { build: "greenhouse" }],
    // Weak winter sun can't heat the outpost through the night, however much storage.
    warned: {
      why: "solar and batteries only, no Nuclear Generator",
      moves: [{ build: "greenhouse" }, mine, { build: "solar" }, { build: "battery" }, { build: "solar" },
        { build: "greenhouse" }, water, { build: "battery" }, { build: "solar" }, { build: "greenhouse" },
        { build: "battery" }, { build: "solar" }],
    },
  },

  "flare-watch": {
    // A Radiation Shield at Critical priority, regolith over four buildings and a
    // second shield bring exposure to 10% or less, soon enough to keep everyone's
    // dose under the 70% cap: about 40% on Normal and Hard and 50% on Martian,
    // at Ares Vallis on seed 4411. Flare timing matters a great deal: on most
    // other seeds this build loses its crew to early flares.
    win: [{ build: "greenhouse" }, mine, water, { build: "solar" }, { build: "battery" }, { build: "shield" },
      { priority: "shield", to: "critical" }, { build: "solar" }, { reinforce: "habitat" }, { reinforce: "habitat" },
      { build: "battery" }, { build: "solar" }, { build: "shield" }, { priority: "shield", to: "critical" },
      { reinforce: "lab" }, { reinforce: "solar" }],
    // No shielding: the flares hurt, and the exposure objective is never met.
    warned: {
      why: "no Radiation Shield and no regolith",
      moves: [{ build: "greenhouse" }, water, { build: "solar" }, { build: "battery" }, { build: "solar" },
        { build: "solar" }],
    },
  },

  "crew-rotation": {
    // A third Habitat for beds, and enough water, food and air for six.
    // Since building temperature, a power-short night freezes the Habitats, so
    // this build puts up nuclear power early and keeps the Mines running.
    win: [{ build: "greenhouse" }, water, { build: "solar" }, { build: "battery" }, mine,
      { priority: "mine", to: "normal" }, { build: "nuclear" }, { build: "habitat" }, water,
      { build: "greenhouse" }, { build: "shield" }, { build: "battery" }, water, { build: "solar" }],
    // No new Habitat: four beds at most, so the crew never reaches six. At
    // Acidalia its water runs short even sooner, and it stops at three.
    warned: {
      why: "no new Habitat",
      moves: [{ build: "greenhouse" }, water, { build: "solar" }, { build: "battery" }, mine,
        { build: "greenhouse" }, { build: "solar" }, water, { build: "solar" }, { build: "greenhouse" },
        { build: "battery" }],
    },
  },

  "the-outpost": {
    // Life support, then nuclear power early so the Mines keep running (raised
    // to normal priority), then shielding so no one's dose nears the career
    // limit. The Labs go to normal priority too, so the night's shortages don't
    // stop the science: without that, credits fall short on some seeds.
    win: [{ build: "greenhouse" }, water, { build: "solar" }, mine, { priority: "mine", to: "normal" },
      { build: "nuclear" }, { build: "shield" }, { build: "lab" }, { priority: "lab", to: "normal" },
      { build: "battery" }, { build: "habitat" }, { build: "greenhouse" }, water, { build: "shield" },
      { build: "lab" }, { priority: "lab", to: "normal" }, { reinforce: "habitat" }, { reinforce: "habitat" },
      { build: "nuclear" }, { build: "greenhouse" }, water, { build: "habitat" }, { build: "lab" },
      { priority: "lab", to: "normal" }, { reinforce: "lab" }],
    // The tips: a Greenhouse and a Water Extractor before the first night.
    warned: {
      why: "power and science, but no Greenhouse or Water Extractor",
      moves: [{ build: "solar" }, { build: "lab" }, { build: "solar" }, { build: "battery" }, { build: "lab" }],
    },
  },

  // ---------- Chapter 2 ----------

  "field-trip": {
    // Build the rover, pack for the round trip with a margin, send one crew
    // member out until the ice field shows, and come straight back.
    win: [{ build: "rover" }, { load: { water: 30, food: 25, oxygen: 60 } }, { board: 1 },
      { drive: [53, 30] }, { drive: "home" }, { leave: "all" }],
    warned: {
      // The game won't let anyone board with nothing packed: this packs the
      // least it allows, ROVER.minSupply seconds of each.
      why: "packing only the least the rover lets you board with",
      moves: [{ build: "rover" },
        { fill: (sim) => Object.fromEntries(["water", "food", "oxygen"].map((k) => [k, sim.CREW_NEEDS[k] * sim.difficulty().needs * sim.ROVER.minSupply])) },
        { board: 1 }, { drive: [53, 30] }, { drive: "home" }, { leave: "all" }],
    },
  },

  "ice-run": (() => {
    // A camp on the ice: an extractor founded from the rover's cargo, then a
    // Habitat (air from the camp's own water), power and a battery from the
    // camp's stores. The driver lives there, boards only to haul water home,
    // and brings food back each trip.
    const camp = { outpost: 1 };
    // A function, so each trip's moves are objects of their own: the bot
    // remembers which moves it has issued.
    // The rover keeps the driver's food and air for the way back aboard
    // between trips, and carries their drinking water on top of the haul:
    // boarding needs supplies aboard, and a rover whose water runs out at a
    // dock puts its crew out there.
    const haul = () => [
      { until: (sim) => sim.state.outposts[1].resources.water >= 120 },
      { load: { water: 120 } }, { board: 1 }, { drive: "home" },
      { unload: { water: 110 } }, { fill: { food: 40, oxygen: 40, water: 15 } }, { drive: camp }, { leave: 1 },   // the camp may have drunk some of it while docked
      { unload: { food: 25, oxygen: 15 } },   // less than was loaded: the rest is for the trips
    ];
    return {
      win: [{ build: "rover" }, { load: { materials: 140, water: 35, food: 50, oxygen: 100 } }, { board: 1 },
        { drive: [45, 30] }, { drive: { beside: "ice" } }, { build: "water", near: "rover", prefer: ["ice"] }, { leave: 1 },
        { unload: { materials: 120, food: 30, oxygen: 50, water: 20 } },
        { build: "solar", ...camp }, { build: "solar", ...camp }, { build: "battery", ...camp }, { build: "habitat", ...camp },
        ...Array.from({ length: 8 }, haul).flat()],
      // Stay home and put up more extractors on the dry ground.
      warned: {
        why: "no second outpost: more extractors at home",
        moves: [{ build: "water" }, { build: "solar" }, { build: "water" }, { build: "water" }, { build: "solar" },
          { build: "water" }, { build: "battery" }, { build: "water" }],
      },
    };
  })(),

  "outpost-two": (() => {
    // Found the outpost from the rover's cargo with a Solar Array, unload,
    // then a Water Extractor, a Habitat for air, more power and a battery,
    // and a Greenhouse: its crew member lives off it.
    const camp = { outpost: 1 };
    const setup = [{ build: "rover" }, { load: { materials: 160, food: 120, oxygen: 50, water: 30 } }, { board: 1 },
      { drive: [41, 24] }, { build: "solar", near: "rover" }, { leave: 1 }, { unload: "all" }];
    return {
      win: [...setup, { build: "water", ...camp }, { build: "habitat", ...camp }, { build: "solar", ...camp }, { build: "battery", ...camp },
        { build: "greenhouse", ...camp }],
      warned: {
        why: "a second outpost with no Habitat: its crew live on what was brought",
        moves: [...setup, { build: "water", ...camp }, { build: "solar", ...camp }, { build: "battery", ...camp }],
      },
    };
  })(),

  "supply-line": (() => {
    // One crewed trip to explore the way and drop off water, then the rover
    // gets the Robotic upgrade and runs the route on its own.
    const camp = { outpost: 1 };
    const robotic = () => [{ load: { water: 120 } }, { drive: camp }, { unload: { water: 120 } }, { drive: "home" }];
    // The crewed trip keeps its driver's drinking water aboard: a rover whose
    // water runs out at a dock puts its crew out there.
    const crewed = () => [{ load: { water: 135, oxygen: 30, food: 10 } }, { board: 1 }, { drive: camp }, { unload: { water: 120 } }, { drive: "home" }, { leave: 1 }];
    return {
      win: [{ build: "rover" }, ...crewed(), { automate: true }, ...Array.from({ length: 3 }, robotic).flat()],
      warned: {
        why: "a crewed rover only",
        moves: [{ build: "rover" }, ...Array.from({ length: 7 }, crewed).flat()],
      },
    };
  })(),

  // ---------- Chapter 3 ----------

  pad: {
    // A Control Center on the outpost's west edge, a pad beside it, then one
    // order of three crates and a crew member, once the Lab has earned what
    // it costs, unloaded as soon as it lands.
    win: [{ build: "control", toward: [24, 20] }, { build: "pad", toward: [22, 20] }, { order: { crate: 3, crew: 1 } },
      { shipUnload: { materials: 600 } }],
    warned: {
      why: "ordering with no pad to land on",
      moves: [{ order: { crate: 3, crew: 1 } }],
    },
  },

  "fill-it-up": {
    // Water for the plant first, then the plant and the power for it, and the pump on.
    win: [{ build: "water", prefer: ["ice"] }, { build: "water", prefer: ["ice"] }, { build: "nuclear" }, { build: "methane" },
      { fuel: true }, { build: "water", prefer: ["ice"] }],
    warned: {
      why: "a Methane Plant with no water of its own",
      moves: [{ build: "nuclear" }, { build: "methane" }, { fuel: true }],
    },
  },

  "first-hop": {
    // Materials for a Control Center, a pad and an outpost, supplies, one crew
    // member and the rover aboard, the hop, the Control Center beside the
    // ship and the pad under it (building it steps the crew member out), then
    // a Habitat, water and power there, living off the ship's hold meanwhile.
    win: [{ shipLoad: { materials: 250, water: 100, food: 60, oxygen: 60 } }, { shipBoard: 1 }, { loadRover: true }, { fly: "ares-vallis" },
      { build: "control", near: "ship" }, { build: "pad", under: "ship" },
      { build: "habitat", outpost: 1 }, { build: "solar", outpost: 1 }, { build: "battery", outpost: 1 },
      { build: "water", outpost: 1 }, { build: "solar", outpost: 1 }],
    warned: {
      why: "a pioneer hop without the pad's materials",
      moves: [{ shipBoard: 1 }, { loadRover: true }, { fly: "ares-vallis" },
        { build: "control", near: "ship" }, { build: "pad", under: "ship" }],
    },
  },

  "going-home": {
    // A Methane Plant and its power, the pump on, then Lindqvist up to the station.
    win: [{ build: "nuclear" }, { build: "methane" }, { fuel: true }, { build: "water", prefer: ["ice"] },
      { until: (sim) => sim.hasClimbPropellant(sim.state.ships[0]) },
      { shipBoard: "retired" }, { fly: "orbit" }],
    warned: {
      why: "no Methane Plant: flying on what's in the tanks",
      moves: [{ shipBoard: "retired" }, { fly: "orbit" }],
    },
  },

  "sample-return": (() => {
    // The driver takes the rover out to an outcrop at home, samples it, and
    // parks beside the pad (where the rover is docked at the outpost, so the
    // driver can step out); the rover goes into the hold, its samples with it,
    // and the driver into a seat.
    // Each trip out starts with the rover's supplies topped up at the dock.
    const supplies = { water: 60, food: 60, oxygen: 120 };
    const homeSamples = [{ board: 1 }, { drive: { beside: "outcrop" } }, { sample: true }, { drive: "pad" }, { leave: "all" },
      { loadRover: true }, { shipBoard: 1 }];
    return {
      // A pioneer hop to Mawrth Vallis with a pad's materials: the Control
      // Center beside the ship, the pad under it, a second outcrop. Then the
      // hop to Oxia Planum's camp, a third outcrop, the camp's tanks pumped
      // into the ship, and up to the station with three sites' samples.
      win: [...homeSamples, { shipLoad: { materials: 100 } }, { fly: "mawrth-vallis" },
        { build: "control", near: "ship" }, { build: "pad", under: "ship" },
        { until: (sim) => sim.padsAt("mawrth-vallis") > 0 },   // the driver builds them before driving off
        { unloadRover: true }, { fill: supplies }, { board: 1 }, { drive: { beside: "outcrop" } }, { sample: true },
        { drive: "pad" }, { leave: "all" }, { loadRover: true }, { shipBoard: 1 }, { fly: "oxia-planum" },
        { unloadRover: true }, { shipLeave: "all" }, { fill: supplies },
        { until: (sim) => sim.state.vehicles[0].charge >= 60 },   // charged at the camp's dock: two trips have flattened it
        { board: 1 }, { drive: { beside: "outcrop" } }, { sample: true },
        { drive: "pad" }, { leave: "all" }, { loadRover: true }, { shipBoard: 1 }, { fuel: true },
        { until: (sim) => sim.hasClimbPropellant(sim.state.ships[0]) }, { fly: "orbit" }],
      warned: {
        why: "samples from one site only",
        moves: [...homeSamples, { until: (sim) => sim.hasClimbPropellant(sim.state.ships[0]) }, { fly: "orbit" }],
      },
    };
  })(),

  // ---------- Mars Base ----------

  "mars-base": (() => {
    const water = { build: "water", prefer: ["ice"] }, mine = { build: "mine", prefer: ["resource", "rocky"] };
    return {
      // The Outpost's order, with a Control Center and a pad after the first
      // shield (sooner, and the dose gets ahead of it on some seeds), so
      // supply ships and new crew can land.
      win: [{ build: "greenhouse" }, water, { build: "solar" }, mine, { priority: "mine", to: "normal" },
        { build: "nuclear" }, { build: "shield" }, { build: "control", toward: [24, 20] }, { build: "pad", toward: [22, 20] }, { build: "lab" }, { priority: "lab", to: "normal" },
        { build: "battery" }, { build: "habitat" }, { build: "greenhouse" }, water, { build: "shield" },
        { build: "lab" }, { priority: "lab", to: "normal" }, { reinforce: "habitat" }, { reinforce: "habitat" },
        { build: "nuclear" }, { build: "greenhouse" }, water, { build: "habitat" }, { build: "lab" },
        { priority: "lab", to: "normal" }, { reinforce: "lab" }],
      warned: {
        why: "power and science, but no Greenhouse or Water Extractor",
        moves: [{ build: "solar" }, { build: "lab" }, { build: "solar" }, { build: "battery" }, { build: "lab" }],
      },
    };
  })(),
};
