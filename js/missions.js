// The campaign, and the story text. Each mission teaches one piece of Mars
// science. A mission overrides the defaults in js/data.js; anything it leaves
// out uses the default. Every factual claim in this file has a row in
// docs/PHYSICS.md § Claims the game makes to the player.
//
// Mission fields:
//   seed         number, or null for a fresh random map every run
//   map          optional handmade terrain, one string per row (TERRAIN_CHARS)
//   sites        keys into SITES (js/sites.js): the sites this mission knows
//                about, each generated from the mission's seed. Without it, the
//                mission plays on one "home" site from `map` or the seed.
//                start.site (default the first) and start.at: [col, row]
//                (default the site's own start) place the starting outpost.
//   terrain      for the home site: terrain weights merged over its own,
//                such as { ice: 0 }
//   features     for the home site: clumps laid after its own, in the form
//                of SITES' features, such as { kind: "ridge", at, radius }
//   startArea    the starting area's shape, merged over START_AREA (js/fog.js)
//   start        overrides for DEFAULT_START (resources merge key by key)
//   buildings    the buildings the player may build, or null for all but the Rover
//   rovers       true to allow the Rover when `buildings` is null (chapter 1 has none)
//   startPad     true to start with a Control Center and a Landing Pad on the outpost's edge (step 25)
//   startShip    { tanks: share, cargo }: a ship on that pad   startRover: { cargo }: a rover beside it
//   start.retired  how many of the starting crew are already at the dose limit (the last ones)
//   camp.site    a camp at another of the mission's sites (at its start), with `pad: true` for a pad
//   moreSites    { from, far, count: [min, max] }: sites the seed adds to `sites`, one always far (the sandbox)
//   evacuation   true: lifting every crew member to the station ends the run (the sandbox)
//   pads         true to allow the Control Center and Landing Pad when `buildings` is null (from chapter 3)
//   camp         a second outpost to start with, on the home site: { name, at:
//                [col, row], outpost: [types], crew, resources, startArea }
//   overrides    per-building changes to BUILDINGS for this mission, merged
//                over the defaults, such as { habitat: { produces: {} } }
//   climate      overrides for the outside temperature curve: OUTSIDE_K, or
//                the home site's own, which is for northern spring
//   sunlight     multiplier on Solar Array output (default 1)
//   priorities   false to turn off shortage priorities: every building keeps
//                its default (PRIORITIES in js/data.js), and the panel hides them
//   events       overrides for EVENT_DEFAULTS, or null for no events at all
//   crewArrivals false to turn crew landings off
//   deliveries   "drop" (the default): supply drops and crew land at home, as ever;
//                "pad": they come by ship, onto a free Landing Pad (js/flight.js)
//   crewArrivalSols  sols between landings (default CREW_ARRIVAL_SOLS)
//   objectives   all must hold at once to win:
//                  { type: "sol", value }        reach the start of this sol
//                  { type: "credits", value }    credits earned in total
//                  { type: "crew", value }       crew size
//                  { type: "stock", resource, value }  amount in storage
//                  { type: "radiation", value }  exposure at or below this %
//                  { type: "discover", at: [c, r] }  the feature laid there found
//                  { type: "discover", poi: id } a point of interest reached
//                  { type: "crewHome" }          every crew member back at home
//                  { type: "outposts", value, crewed }  outposts standing (with crew)
//                  { type: "delivered", value }  units robotic rovers have unloaded
//                  { type: "unloaded", value }   units unloaded from landed ships, less any loaded back aboard
//                  { type: "fuelled" }           a ship landed at home with the propellant to climb to the station
//                  { type: "padAt", site }       a finished Landing Pad at that site
//                  { type: "flownHome", value }  retired crew flown up to the station
//                  { type: "samples", value, sites }  samples sold at the station, from at least that many sites
//   failures     extra ways to lose, besides crew health reaching zero:
//                  { type: "blackout" }          stored power reaches zero
//                  { type: "deadline", sol }     this sol starts, objectives unmet
//                  { type: "dose", value }       anyone's dose passes this share of DOSE_LIMIT
//                  { type: "stockBelow", resource, value }  the home store falls below this
//   chapter      the campaign chapter (1 if left out): its difficulty tiers
//                unlock when its last mission is won

const STORY = [
  "Mark Watney here: botanist, mechanical engineer, and as of this morning the person in charge of a small outpost on Mars. NASA has given me a couple of Habitats, a Science Lab, one Solar Array, and a planet that is not on my side.",
  "The job sounds simple. Keep the crew breathing, drinking and eating. Do enough science to keep the funding coming. Don't let a sunset turn into a crisis. Repeat every sol.",
  "The nearest hardware store is somewhere between 55 and 400 million kilometres away, depending on where Earth and Mars are in their orbits, so whatever this place needs, I build here.",
];

const MISSIONS = [
  {
    id: "first-night",
    name: "First Night",
    lesson: "Solar power stops at sunset. An outpost needs storage, or enough generation to bank power for the night.",
    briefing: [
      "Sol 1, morning, on Acidalia Planitia. The outpost is up: two Habitats, a Science Lab, and one Solar Array that is very pleased with itself.",
      "Here's the problem. In about a minute the Sun starts going down, and the Solar Array goes from hero to decoration. Mars gets well under half the sunlight Earth does, and none of it at night. Everything here runs on power, so if the batteries go flat, so does the mission.",
      "Job for today: get through two nights without a blackout.",
    ],
    tips: [
      "Watch ⚡ Power's rate and time left in the HUD before evening. At night the Habitats and the Lab also draw power for heating.",
      "A second Solar Array fills the batteries faster. A Battery Bank holds more for the night. Watney builds one thing at a time, so put the arrays up first: the sooner they're generating, the more you bank before sunset.",
      "On Normal difficulty, water and food will hold for this mission. Power won't.",
    ],
    seed: 1111,         // a plain start at Acidalia: no ice to distract from the lesson
    sites: ["acidalia"],
    start: { resources: { food: 100, oxygen: 400, materials: 120, credits: 300 } },
    buildings: ["solar", "battery", "water", "greenhouse"],
    priorities: false,          // the lesson is storage; switching the Lab off would dodge it
    events: null,
    crewArrivals: false,
    objectives: [{ type: "sol", value: 3 }],
    failures: [{ type: "blackout" }],
  },
  {
    id: "ice-line",
    name: "Ice Line",
    lesson: "Water comes from the ground, not from Earth. Ice deposits yield far more than ordinary soil.",
    briefing: [
      "Water. Habitats need it to make oxygen, Greenhouses need it to grow food, and I need it because I'm a human. Shipping it from Earth, at thousands of dollars a kilogram? No thanks.",
      "Good news: Mars has water ice in the ground. Orbiters have mapped it, and the Phoenix lander dug some up in 2008. Bad news: the nearest deposit is to the east, past a ridge. Water Extractors work on ordinary regolith, but on ice they pull out twice as much.",
      "NASA wants 2,150 units of water banked before Sol 4. The pumps here are old, so expect a failure or two.",
    ],
    tips: [
      "Water is short from the start. Build an extractor right away.",
      "Build a chain of useful buildings east, around the ridge, to reach the ice.",
      "Extractors need power, and they stop if the batteries run flat at night.",
    ],
    seed: 2238,
    sites: ["acidalia"],
    // An ice field east of the outpost, its near edge just inside the starting
    // area, behind a ridge with a way round at each end. No scattered ice, so
    // the field is the place to go.
    terrain: { ice: 0 },
    startArea: { rx: 8 },     // wide enough to see the field
    features: [
      { kind: "ice-field", at: [38, 19], radius: 4 },
      { kind: "ridge", at: [34, 16], radius: 1, dir: 5 },
      { kind: "ridge", at: [35, 19], radius: 1, dir: 4 },
    ],
    start: { resources: { water: 200, food: 120, materials: 120, credits: 400 } },
    buildings: ["water", "solar", "battery", "greenhouse", "mine", "habitat"],
    events: { first: 50, interval: [50, 80], weights: { failure: 2, supply: 1 } },
    crewArrivals: false,
    objectives: [{ type: "stock", resource: "water", value: 2150 }],
    failures: [{ type: "deadline", sol: 4 }],
  },
  {
    id: "thin-air",
    name: "Thin Air",
    lesson: "Mars' air is a resource too. An Oxygen Plant pulls oxygen out of carbon dioxide with power alone, no water needed.",
    briefing: [
      "Bad landing at Oxia Planum. The outpost came down in one piece, but the Habitats' oxygen generators didn't. The Habitats still keep us warm and pressurised. They just can't make air any more, and the spares are on a lander that hasn't launched yet.",
      "Luckily the air outside is about 95% carbon dioxide, and NASA packed an Oxygen Plant, a grown-up version of the MOXIE experiment that made oxygen on the Perseverance rover. It splits carbon dioxide and keeps the oxygen. All it wants is power, and plenty of it.",
      "Two more crew are due before Sol 6, and NASA won't land them unless the oxygen is in good shape. Get the crew up to three.",
    ],
    tips: [
      "Each Oxygen Plant makes 1 oxygen a second, and each crew member breathes 0.5 on Normal, more on Hard and Martian. Plan for the crew you'll have, not the crew you've got.",
      "An Oxygen Plant draws 3 power around the clock. At night that means batteries, or a Nuclear Generator.",
      "Greenhouses add a little oxygen too, but not enough on their own.",
    ],
    seed: 2601,
    sites: ["oxia-planum"],
    terrain: { ice: 0 },      // no ice to mine: the air is the resource
    // Some spares came down with the outpost: one supply drop's worth, so the
    // build doesn't depend on a lucky drop.
    start: { resources: { oxygen: 250, materials: 150, credits: 600 } },
    buildings: null,
    overrides: {
      habitat: {
        produces: {},
        consumes: { power: 1 },
        why: "Habitats are pressurised shelters, heated against the Martian night, and their walls block some of the radiation the thin atmosphere lets through. Normally their life support turns water and power into oxygen, but on this landing the oxygen generators were wrecked: these Habitats shelter the crew and make no air.",
      },
    },
    events: { first: 60, interval: [50, 80], weights: { dust: 2, meteor: 1, supply: 2, devil: 1 } },
    objectives: [{ type: "crew", value: 3 }],
    failures: [{ type: "deadline", sol: 6 }],
  },
  {
    id: "dust-season",
    name: "Dust Season",
    lesson: "Solar power is at the mercy of the weather. Nuclear power runs through storms and nights alike.",
    briefing: [
      "It's dust storm season at Chryse Planitia. On Mars a storm can keep growing until it wraps the whole planet. In 2018 one blotted out the Sun for months and ended the Opportunity rover's mission.",
      "Ours will be shorter, but there will be a lot of them, and each one cuts solar output by 70%. They also coat the panels in dust, which stays until someone cleans it off. Batteries buy time. What I really need is power that doesn't care about the weather.",
      "NASA has approved a Nuclear Generator. It's expensive, but it runs day and night, storm or no storm. Viking 1 landed here in 1976 on radioisotope power, and kept working for six years, through several storms that covered the planet. Earn 3,000 credits for the science program before Sol 6.",
    ],
    tips: [
      "Save up for a Nuclear Generator: 80 materials and 300 credits.",
      "A Mine on rocky or high-resource ground pays back fastest.",
      "Science Labs earn the credits, but they start at Low priority. In a storm, raise them above the Mines so they're the last to lose power.",
      "Storms coat Solar Arrays in dust five times faster than clear skies. Clean them, or wait for a dust devil to do it.",
    ],
    seed: 3301,
    sites: ["chryse"],
    start: { resources: { materials: 120 } },
    buildings: null,
    events: { first: 25, interval: [30, 45], weights: { dust: 6, meteor: 1, supply: 1, devil: 2 }, durations: { dust: 90 } },
    objectives: [{ type: "credits", value: 3000 }],
    failures: [{ type: "deadline", sol: 6 }],
  },
  {
    id: "long-night",
    name: "Long Night",
    lesson: "Keeping an outpost warm through a cold night takes power, and at night all of it comes from storage. When a night gets cold enough, you decide what stays warm.",
    briefing: [
      "NASA has moved us north for the winter, to Utopia Planitia, the plain where Viking 2 landed. Up here the Sun stays low, the days are short, and the nights get properly cold. Viking 2 measured about −113 °C before dawn in late winter.",
      "Everything that's pressurised needs heating, and on nights like these the heaters want more than they ever have. If power runs short, something gets cold. A cold Greenhouse loses its crop. A cold Habitat hurts whoever's sleeping in it.",
      "Hold out until Sol 5 with 400 food in the stores, before Sol 6 starts. Decide what matters: shortage priorities say who gets the heat when there isn't enough to go round.",
    ],
    tips: [
      "Leave the Habitats at Critical: they're what keeps people warm. Raising a Greenhouse to Critical makes it share their heat. Let the Lab and the Mine, on Low, be the first to go cold.",
      "Solar is weak this far north in winter. A Nuclear Generator doesn't care.",
      "Watch each building's temperature in its panel: holding, cooling or rewarming.",
    ],
    seed: 4601,
    sites: ["utopia"],
    // One supply drop's worth more than the defaults, so the Nuclear Generator
    // doesn't wait on a lucky drop.
    start: { crew: 2, resources: { food: 150, materials: 190, credits: 600 } },
    buildings: null,
    // Utopia in late northern winter (Ls 330°), from the Mars Climate Database,
    // in place of the site's own spring climate.
    climate: { min: 159.1, max: 182.8, minAt: 7/24, maxAt: 15/24 },
    sunlight: 0.6,
    crewArrivals: false,
    events: { first: 70, interval: [60, 90], weights: { meteor: 1, supply: 1, devil: 1 } },
    objectives: [{ type: "sol", value: 5 }, { type: "stock", resource: "food", value: 400 }],
    failures: [{ type: "deadline", sol: 6 }],
  },
  {
    id: "flare-watch",
    name: "Flare Watch",
    lesson: "With no global magnetic field and a thin atmosphere, radiation reaches the surface. The answer is mass between you and the sky.",
    briefing: [
      "Mars has no global magnetic field and only a thin atmosphere, so much of the radiation that Earth keeps out reaches the ground here. Curiosity measured it: a steady background dose, with spikes when the Sun flares up. And it adds up: NASA caps how much radiation an astronaut may take over a whole career, so every bit of exposure counts.",
      "Here at Ares Vallis, where Pathfinder landed, the Sun is in a mood this week. Flares will come often, and one is forecast for midday on Sol 2. Each one pushes exposure way up for a while.",
      "Get the outpost's everyday exposure down to 10% and hold out until Sol 5, without anyone's dose passing 70% of their career limit. Every flare adds to it, and it never comes back down, so shield early. Radiation Shields help. So does shovelling regolith over buildings, which needs no power at all.",
    ],
    tips: [
      "Exposure above 50% hurts the crew. Watch it during a flare.",
      "A Radiation Shield blocks 15% while it has power.",
      "Reinforcing any building with regolith blocks another 5%, power or not.",
      "Dose never heals. The hatched end of each health bar in the crew roster is maximum health it has already cost.",
    ],
    seed: 4411,
    sites: ["ares-vallis"],
    buildings: null,
    events: {
      first: 30, interval: [35, 50], weights: { flare: 5, dust: 1, supply: 1 },
      scripted: [{ sol: 2, at: 0.5, kind: "flare" }],
    },
    objectives: [{ type: "sol", value: 5 }, { type: "radiation", value: 10 }],
    failures: [{ type: "dose", value: 0.7 }],   // dose adds up: shielding late is too late
  },
  {
    id: "crew-rotation",
    name: "Crew Rotation",
    lesson: "Every person needs a bed, water, food and air. An outpost grows only as fast as its life support.",
    briefing: [
      "Back at Acidalia Planitia, NASA is sending company. A lot of company. Real crews wait for a launch window, which comes round about every 26 months. Here someone has found a shortcut, because there's a lander every sol.",
      "Every new crewmate means more science and more hands. They also mean another bed, another pair of lungs and another stomach. NASA won't land anyone unless there's a free bed and water, food and oxygen are all in good shape.",
      "Get the crew up to six before Sol 9. And mind the radiation: anyone who reaches the career dose limit goes home, and the count goes down with them.",
    ],
    tips: [
      "Each Habitat sleeps two, so you need a third before the fifth crew member lands.",
      "A landing is postponed if water, food or oxygen is running low. Keep all three green.",
      "Each extra crew member makes every Science Lab 25% more productive, and is another pair of hands for building and repairs.",
    ],
    seed: 5502,
    sites: ["acidalia"],
    startArea: { rx: 7, ry: 5.3 },   // room for more Habitats
    buildings: null,
    crewArrivalSols: 1,
    objectives: [{ type: "crew", value: 6 }],
    failures: [{ type: "deadline", sol: 9 }],
  },
  {
    id: "the-outpost",
    name: "The Outpost",
    lesson: "A closed loop of power, water, air and food, on a planet that isn't trying to help.",
    briefing: [
      "This is the full mission: everything from the last seven, all at once, on a fresh patch of Acidalia Planitia every time. Past the edge of what we've surveyed there's a whole plain nobody has seen up close. One day we'll go and look.",
      "Keep everyone alive until Sol 8 and earn 4,000 credits of science. NASA lands a new crew member every two sols if there's a bed and supplies are healthy. Dust storms, flares, micrometeorites and dodgy pumps will all turn up, along with the odd supply drop from home.",
      "No pressure. Well, some pressure: about 0.6% of Earth's.",
    ],
    tips: [
      "Before the first night: a Greenhouse, a Water Extractor, and storage or a second Solar Array.",
      "Science Labs earn the credits, and more crew make them earn faster.",
      "Every building's “Why?” button explains the real reason it exists.",
    ],
    seed: null,
    sites: ["acidalia"],
    startArea: { rx: 6.5, ry: 5 },   // about 12 tiles across
    buildings: null,
    objectives: [{ type: "sol", value: 8 }, { type: "credits", value: 4000 }],
    failures: [],
  },

  // ---------- Chapter 2: exploring ----------
  {
    id: "field-trip",
    chapter: 2,
    name: "Field Trip",
    lesson: "Out in a rover, the crew live on what they packed. Plan for the way back, not just the way there.",
    briefing: [
      "Back at Acidalia Planitia, NASA has sent the parts for a pressurised rover. Build it, and the plain past the edge of our map is ours to explore.",
      "The orbiters say there's an ice field out to the south-east, past where anyone has looked. Somebody needs to drive out and see it.",
      "Out there, the crew breathe, drink and eat whatever's in the rover's hold, and nothing else. Apollo astronauts could only drive as far as they could walk back if their rover broke down. Ours can drive further, but only as far as their supplies go: pack for the round trip.",
      "Find the ice field, and bring everyone home, before Sol 4.",
    ],
    tips: [
      "Build the Rover, then load it with water, food and oxygen from the outpost's stores: +50 at a time, at once, while it's parked beside the outpost.",
      "Board a crew member and choose Drive…, then click out into the fog. A crewed rover sees the ground for 5 tiles around it as it goes.",
      "The rover panel says how long the supplies aboard will last. Each crew member uses them the whole time they're aboard.",
    ],
    seed: 9101,
    sites: ["acidalia"],
    rovers: true,
    buildings: null,
    // An ice field out in the fog, near the site's south-east corner.
    features: [{ kind: "ice-field", at: [56, 30], radius: 3 }],
    start: { crew: 2, outpost: ["habitat", "habitat", "water", "solar", "solar", "battery", "battery"],
      resources: { water: 600, food: 300, materials: 120, credits: 600 } },
    crewArrivals: false,
    events: { first: 60, interval: [60, 90], weights: { devil: 1, supply: 1, failure: 1 } },
    objectives: [{ type: "discover", at: [56, 30], label: "Find the ice field to the south-east" }, { type: "crewHome" }],
    failures: [{ type: "deadline", sol: 4 }],
  },
  {
    id: "ice-run",
    chapter: 2,
    name: "Ice Run",
    lesson: "When the water is somewhere else, an outpost there and a rover to haul it are worth more than another extractor at home.",
    briefing: [
      "NASA has moved us to a dry patch of Acidalia. The ground round the outpost holds hardly any water: an extractor here barely trickles. Out to the south-east, though, there's an ice field.",
      "Plan: drive out with materials, build a Solar Array and a Water Extractor on the ice, and haul the water home. The new outpost is an outpost in its own right, with stores of its own, so someone has to be there to load the rover.",
      "Keep at least 80 water at home, and keep both outposts going until Sol 5.",
    ],
    tips: [
      "Load the rover at home with materials for the new outpost, and some food and oxygen for whoever goes.",
      "Park beside the ice, and build: the first building beside a crewed rover founds a new outpost. Then step out, unload what it needs, and put a Water Extractor on the ice. Whoever stays needs a Habitat to sleep in once the rover leaves.",
      "Water is heavy. A rover carries well over a hundred units a trip, so start hauling early.",
    ],
    seed: 9209,
    sites: ["acidalia"],
    rovers: true,
    buildings: null,
    terrain: { ice: 0 },
    features: [{ kind: "ice-field", at: [50, 30], radius: 4 }],
    // Dry ground: an extractor off the ice here pulls out a tenth of the
    // usual; on ice, the usual ice rate.
    overrides: { water: { bonus: { ice: 2, regolith: 0.1, rocky: 0.1, resource: 0.1 } } },
    start: { time: 0.21, crew: 2, outpost: ["habitat", "habitat", "water", "solar", "solar", "battery", "battery"],   // just after dawn
      resources: { water: 500, food: 600, materials: 250, credits: 900 } },
    crewArrivals: false,
    events: { first: 60, interval: [60, 90], weights: { devil: 1, supply: 1, failure: 1 } },
    objectives: [{ type: "outposts", value: 2 }, { type: "sol", value: 5 }],
    failures: [{ type: "stockBelow", resource: "water", value: 80 }],
  },
  {
    id: "outpost-two",
    chapter: 2,
    name: "Outpost Two",
    lesson: "Every outpost needs its own life support. Stores run out; a Habitat and a water supply keep going.",
    briefing: [
      "Ares Vallis, where Pathfinder landed. NASA wants a second crewed outpost here, out past the edge of ours, so the science can reach further down the channel.",
      "A new outpost has stores of its own, and they start empty: whatever its crew eat, drink and breathe has to be brought, or made there. Supplies carried out in a rover only last so long.",
      "Have two outposts, each with crew living in it, on Sol 5.",
    ],
    tips: [
      "Load the rover with materials for a Habitat, a Water Extractor, power and a battery, and food for whoever moves out.",
      "Drive out, found the outpost beside the rover, step out and unload. A Habitat makes air from water, and an extractor makes the water.",
      "Food doesn't make itself: bring plenty, or build a Greenhouse.",
    ],
    seed: 9301,
    sites: ["ares-vallis"],
    rovers: true,
    buildings: null,
    start: { crew: 3, outpost: ["habitat", "habitat", "water", "greenhouse", "solar", "solar", "battery"],
      resources: { water: 600, food: 500, materials: 250, credits: 900 } },
    crewArrivals: false,
    events: { first: 60, interval: [60, 90], weights: { devil: 1, supply: 1, meteor: 1 } },
    objectives: [{ type: "outposts", value: 2, crewed: true }, { type: "sol", value: 5 }],
    failures: [{ type: "deadline", sol: 6 }],
  },
  {
    id: "supply-line",
    chapter: 2,
    name: "Supply Line",
    lesson: "Over ground the crew have explored, a robotic rover can do the hauling, and leave the crew free for everything else.",
    briefing: [
      "Oxia Planum. The clays here are why we came, and NASA has set up a mining camp out to the south-east to dig into them. It has no water of its own: everything it drinks comes from home.",
      "Nobody has driven the way between the two. Once a crewed rover has, a robotic rover can run it on its own, loading at one end and unloading at the other.",
      "Keep both outposts crewed until Sol 5, with robotic rovers delivering at least 300 units to wherever they're needed.",
    ],
    tips: [
      "The first trip needs crew aboard: a robotic rover can only drive over explored ground.",
      "Then give the rover the Robotic upgrade, in its panel, so it can drive, load and unload with nobody aboard. Load, choose Drive…, and send it.",
      "Water is heavy. A robotic rover, with no seats to carry, takes the most.",
    ],
    seed: 9401,
    sites: ["oxia-planum"],
    rovers: true,
    buildings: null,
    // One Habitat sleeps the two at home; three arrays and two banks keep
    // home lit through the night with the rover charging there.
    start: { crew: 2, outpost: ["habitat", "water", "solar", "solar", "solar", "battery", "battery"],
      resources: { water: 400, food: 500, materials: 200, credits: 900 } },
    camp: { name: "Clay Camp", at: [46, 26], crew: 1, outpost: ["habitat", "solar", "solar", "battery", "mine"],
      resources: { water: 150, food: 250, oxygen: 200, power: 100 } },
    crewArrivals: false,
    events: { first: 60, interval: [60, 90], weights: { devil: 1, supply: 1, meteor: 1 } },
    objectives: [{ type: "outposts", value: 2, crewed: true }, { type: "delivered", value: 300 }, { type: "sol", value: 5 }],
    failures: [{ type: "deadline", sol: 6 }],
  },

  // ---------- Chapter 3: Flying ----------
  // Ships, pads and propellant (steps 20-24). Every chapter 3 mission has
  // supplies and crew come by ship (`deliveries: "pad"`), and pads unlocked.
  {
    id: "pad",
    chapter: 3,
    name: "Pad",
    lesson: "Nothing lands on bare ground twice: deliveries need a Landing Pad, run from a Control Center, and the plumes need room.",
    briefing: [
      "Acidalia again. NASA can send down whatever we pay for now, but only onto a Landing Pad. A rocket landing blasts dust and stones outwards, so a pad goes beside a Control Center or another pad, and nothing else.",
      "We need three crates of materials and a third pair of hands. That's more than we can pay for today, so the Lab has to earn the rest first.",
      "Have 600 materials land and unload them, and land a new crew member, before Sol 3.",
    ],
    tips: [
      "Build a Control Center at the edge of the outpost, then a Landing Pad beside it, on flat ground.",
      "Order from Earth (📦 Order) once the credits are there. The ship comes down on a free pad shortly after: the HUD counts it down.",
      "Click the pad with the ship on it to unload the cargo. A new crew member steps out by themselves, and sleeps aboard while the ship is on the pad. Once it leaves they need a bed in a Habitat, or they spend the nights outside.",
    ],
    seed: 9501,
    sites: ["acidalia"],
    pads: true,
    deliveries: "pad",
    buildings: null,
    start: { crew: 2, outpost: ["habitat", "habitat", "water", "solar", "solar", "battery", "lab"],
      resources: { water: 400, food: 300, materials: 150, credits: 600 } },
    crewArrivals: false,
    events: { first: 60, interval: [60, 90], weights: { dust: 1, devil: 1, meteor: 1 } },
    objectives: [{ type: "unloaded", value: 600 }, { type: "crew", value: 3 }],
    failures: [{ type: "deadline", sol: 3 }],
  },
  {
    id: "fill-it-up",
    chapter: 3,
    name: "Fill It Up",
    lesson: "A ship that lands with empty tanks can only leave on propellant made from Martian water and air: the plant needs ice, power, and patience.",
    briefing: [
      "A ship stands on our pad with its tanks nearly empty. That's how Mars Direct planned it in 1991: a ship can afford to land only because the propellant to leave is made here.",
      "A Methane Plant splits water and turns its hydrogen and carbon dioxide from the air into methane, with oxygen to burn it. It's thirsty: it needs water of its own, not the crew's.",
      "Fuel the ship for the climb to the station in orbit before Sol 6.",
    ],
    tips: [
      "Build Water Extractors first: the plant drinks 1.5 water a second, and so do the Habitats and the crew.",
      "A Methane Plant needs 12 power: a Nuclear Generator's worth.",
      "Click the pad and switch the pump on: it fills the ship as fast as the plant makes propellant.",
    ],
    seed: 9601,
    sites: ["acidalia"],
    pads: true,
    deliveries: "pad",
    buildings: null,
    startPad: true,
    startShip: { tanks: 0.05 },
    start: { crew: 2, outpost: ["habitat", "habitat", "solar", "solar", "battery", "battery", "nuclear"],
      resources: { water: 300, food: 400, materials: 400, credits: 1200 } },
    crewArrivals: false,
    events: { first: 60, interval: [60, 90], weights: { dust: 1, devil: 1, meteor: 1 } },
    objectives: [{ type: "fuelled" }],
    failures: [{ type: "deadline", sol: 6 }],
  },
  {
    id: "first-hop",
    chapter: 3,
    name: "First Hop",
    lesson: "The first landing anywhere is on bare ground. Everything to make it a place ships can come back to has to travel with it.",
    briefing: [
      "Ares Vallis is 760 km away: a short hop for a rocket, and far beyond any rover. Opportunity holds the record: about 45 km in all. Nobody has landed there yet, so there's no pad: the first ship comes down on bare ground, on the landing zone picked out from orbit.",
      "It can't take off again until it stands on a pad. Whoever flies out has to build a Control Center beside it and a Landing Pad under it, from what the ship carries.",
      "And whoever goes stays: NASA wants a crewed outpost at Ares Vallis, still going at Sol 3. Until it makes its own, they live on what the ship brought.",
      "Build a Landing Pad at Ares Vallis, and keep a crew living there and here, until Sol 3. The deadline is the start of Sol 4.",
    ],
    tips: [
      "Load the ship with materials for a Control Center, a pad and an outpost, and supplies for whoever flies: enough to last until Sol 3.",
      "Board one crew member. The rover can come too: park it beside the pad and load it.",
      "Fly to Ares Vallis, then build a Control Center beside the ship and the pad under it. The ship's hold is the new outpost's stores.",
    ],
    seed: 9701,
    sites: ["acidalia", "ares-vallis"],
    pads: true,
    rovers: true,
    deliveries: "pad",
    buildings: null,
    startPad: true,
    startShip: { tanks: 1, cargo: { water: 40, food: 40, oxygen: 80 } },
    startRover: {},
    start: { crew: 3, outpost: ["habitat", "habitat", "water", "solar", "solar", "battery", "nuclear"],
      resources: { water: 500, food: 400, materials: 300, credits: 900 } },
    crewArrivals: false,
    events: { first: 60, interval: [60, 90], weights: { dust: 1, devil: 1, meteor: 1 } },
    objectives: [{ type: "padAt", site: "ares-vallis" }, { type: "outposts", value: 2, crewed: true }, { type: "sol", value: 3 }],
    failures: [{ type: "deadline", sol: 4 }],
  },
  {
    id: "going-home",
    chapter: 3,
    name: "Going Home",
    lesson: "A crew member at the career dose limit stays a mouth to feed until a ship flies them up: crew rotation is a logistics job.",
    briefing: [
      "Lindqvist has reached the career radiation dose limit and stopped work. NASA wants them home: the station in orbit will take them the rest of the way, if we can get them up there.",
      "Our ship's tanks are a fifth full: about two fifths of what the climb needs. The rest has to be made here.",
      "Fly Lindqvist up to the station before Sol 6.",
    ],
    tips: [
      "Build a Methane Plant and the power to run it, and switch the pump on.",
      "When the ship has enough for the climb, board Lindqvist and fly to the station. The station refuels the ship for its way back down.",
    ],
    seed: 9801,
    sites: ["acidalia"],
    pads: true,
    deliveries: "pad",
    buildings: null,
    startPad: true,
    startShip: { tanks: 0.2, cargo: { water: 30, food: 30, oxygen: 60 } },
    start: { crew: 3, retired: 1, outpost: ["habitat", "habitat", "water", "water", "solar", "solar", "battery"],
      resources: { water: 500, food: 900, materials: 400, credits: 1200 } },
    crewArrivals: false,
    events: { first: 60, interval: [60, 90], weights: { dust: 1, devil: 1, meteor: 1 } },
    objectives: [{ type: "flownHome", value: 1 }],
    failures: [{ type: "deadline", sol: 6 }],
  },
  {
    id: "sample-return",
    chapter: 3,
    name: "Sample Return",
    lesson: "Rock samples are worth most in Earth's labs, and more from several places than from one.",
    briefing: [
      "Ares Vallis is an old flood channel; Oxia Planum is rich in clays; Mawrth Vallis was a candidate landing site for Curiosity. NASA's labs on Earth want samples from all three, and the station in orbit can send them on.",
      "We have a rover, a ship on the pad, and a camp at Oxia Planum with a pad of its own and propellant in its tanks. Nobody has landed at Mawrth Vallis yet.",
      "Sell 30 samples from three sites at the station before Sol 6.",
    ],
    tips: [
      "Drive the rover with a crew member to an outcrop (⛰️) and take samples. Then park it beside the pad.",
      "Load materials for a Control Center and a pad, the rover and its driver, and fly to Mawrth Vallis. The ship can't leave until it stands on a pad there.",
      "Sample Mawrth and Oxia Planum, refuel at the camp, and fly up to the station: it buys the samples.",
    ],
    seed: 9901,
    sites: ["ares-vallis", "oxia-planum", "mawrth-vallis"],
    pads: true,
    rovers: true,
    deliveries: "pad",
    buildings: null,
    startPad: true,
    startShip: { tanks: 1, cargo: { water: 60, food: 60, oxygen: 120 } },
    startRover: { cargo: { water: 90, food: 80, oxygen: 160 } },
    start: { crew: 2, outpost: ["habitat", "habitat", "water", "solar", "solar", "battery", "nuclear", "lab"],
      resources: { water: 500, food: 400, materials: 300, credits: 900 } },
    camp: { site: "oxia-planum", name: "Clay Camp", crew: 1, pad: true,
      outpost: ["habitat", "water", "solar", "solar", "battery", "nuclear", "tank", "tank"],
      resources: { water: 300, food: 300, oxygen: 300, power: 100, methane: 2000, lox: 7000 } },
    crewArrivals: false,
    events: { first: 60, interval: [60, 90], weights: { dust: 1, devil: 1, meteor: 1 } },
    objectives: [{ type: "samples", value: 30, sites: 3 }],
    failures: [{ type: "deadline", sol: 6 }],
  },

  // ---------- Mars Base: the sandbox ----------
  {
    id: "mars-base",
    chapter: 4,
    name: "Mars Base",
    lesson: "Everything at once: an outpost, its supplies, its crew, and the ships and propellant that tie Mars together.",
    briefing: [
      "Acidalia, with every site we know of within reach, and a few far ones. Everything's unlocked: rovers, pads, ships, propellant, the station.",
      "Keep everyone alive until Sol 8 and earn 4,000 credits of science. If it all goes wrong, a fuelled ship on a pad is a lifeboat: lift everyone to the station and the run ends as an evacuation.",
    ],
    tips: [
      "Life support first, as ever: water, food and air for the crew you have.",
      "A Control Center and a pad let supply ships and new crew land.",
      "Samples sold at the station pay well, more from several sites.",
    ],
    seed: null,
    sites: ["acidalia"],
    startArea: { rx: 6.5, ry: 5 },   // as The Outpost's
    moreSites: { from: ["ares-vallis", "oxia-planum", "mawrth-vallis", "chryse"], far: ["arcadia", "utopia"], count: [3, 5] },
    pads: true,
    rovers: true,
    deliveries: "pad",
    evacuation: true,
    buildings: null,
    objectives: [{ type: "sol", value: 8 }, { type: "credits", value: 4000 }],
    failures: [],
  },
];

function missionById(id) {
  return MISSIONS.find((m) => m.id === id) || MISSIONS[0];
}
