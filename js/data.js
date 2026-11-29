// Game data: terrain, buildings, balance constants. Tune numbers here.

// The game's version, as in package.json (tests/save.test.mjs checks they match).
// Saves record it.
const GAME_VERSION = "0.1.0-dev";

// Mars's volumetric mean radius: NASA Mars Fact Sheet (NSSDCA), 3389.5 km.
const MARS_RADIUS_KM = 3389.5;

const COLS = 11;
const ROWS = 8;

const SOL_SECONDS = 120;        // one Mars sol in real seconds
const POWER_CAPACITY = 200;     // base battery size (Battery Banks add more)
const BASE_RADIATION = 35;      // % exposure with no protection, at Gale Crater (Curiosity's measured dose)
// Surface dose against surface pressure: Guo et al. (2017), JGR Planets 122,
// 329-341, Fig. 2b, total dose rate in water at solar modulation 500 MV,
// D = 217.82 - 0.027 P (µGy/day, P in Pa), fitted over 700-950 Pa.
const DOSE_FIT = { c0: 217.82, c1: -0.027 };
// Gale Crater's mean surface pressure in the same model and season as the
// sites' (Mars Climate Database v6.2, Ls 0°, at Curiosity's landing site).
const GALE_PRESSURE_PA = 853.0;
const FLARE_RADIATION = 40;     // % exposure added during a solar flare

// Temperatures, in kelvin; the UI shows °C. Heated buildings (those with
// `heat`) hold SETPOINT_K while their heater keeps up. Each loses heat in
// proportion to the difference from the outside temperature, which follows a
// smooth daily curve between the Viking 1 extremes: its low just before dawn,
// its high in the early afternoon. A heater can deliver HEATER_HEADROOM times
// the loss on the coldest default night (OUTSIDE_K.min), which sets each
// building's heat loss per kelvin. A mission's colder climate doesn't change
// it, so there the heaters have less to spare. THERMAL_TAU sets how fast a building cools with no heat at all: an
// unpowered building at night reaches FROST_K in about two minutes.
const SETPOINT_K = 293;            // 20 °C
const COLD_K = 283;                // 10 °C: crew in a colder Habitat get hurt, and Labs stop
const FROST_K = 273;               // 0 °C: Greenhouse crops take frost damage
const OUTSIDE_K = { min: 184, max: 242, minAt: 0.18, maxAt: 0.58 };   // sol fractions
const HEATER_HEADROOM = 1.25;
const THERMAL_TAU = 600;           // game seconds
const COLD_HARM = 0.1;             // health per second per kelvin below COLD_K
// Crew with no bed (a Habitat's, or a seat in a ship landed at the outpost or
// a rover docked there) spend the night outside in their suits.
const SLEEP_OUT_HARM = 1;          // health per second, at night only: about 42 a night
const CROP_FROST_RATE = 0.02;      // crop lost per second below FROST_K: 50 s of frost kills it
const CROP_REGROW_SOLS = 1;        // a dead crop regrows in this long, while warm

// Dust on Solar Arrays. `dust` is the share of an array's output lost, from 0
// to DUST_MAX. It settles faster during a dust storm. Cleaning by hand takes an
// array offline for CLEAN_SECONDS; a dust devil cleans each array with chance
// DEVIL.chance, leaving DEVIL.keep of its dust behind.
const DUST_PER_SOL = 0.04;      // in clear weather; real arrays lose ~0.2% a sol
const DUST_STORM_FACTOR = 5;
const DUST_MAX = 0.6;
const CLEAN_SECONDS = 10;       // the work it takes to clean an array
const DEVIL = { chance: 0.6, keep: 0.2 };

// Fixed simulation step, in game seconds: a whole number of steps to the sol.
// The frame loop accumulates game time and runs whole steps, so a mission
// plays out the same at any frame rate. The clock counts steps, so the time of
// day and the sol never depend on rounding. Timers that count down by whole
// steps end when less than TIME_EPS (half a step) is left, for the same reason.
const STEPS_PER_SOL = 2400;
const SIM_STEP = SOL_SECONDS / STEPS_PER_SOL;
const TIME_EPS = SIM_STEP / 2;

// What a mission starts with unless it says otherwise (see js/missions.js).
// `time` is the fraction of Sol 1 the mission starts at. The outpost is placed
// on the centre tile and its neighbours, in this order, so the first entry
// should be a Habitat (Science Labs must touch one).
const DEFAULT_START = {
  time: 0.3,
  crew: 1,
  outpost: ["habitat", "habitat", "lab", "solar"],
  resources: { water: 320, food: 60, oxygen: 800, power: 100, materials: 100, credits: 500 },
};

// Random events unless a mission overrides them. A random event fires every
// `interval` game seconds (uniform in [min, max]); the first after `first`.
const EVENT_DEFAULTS = {
  first: 45,
  interval: [40, 70],
  // A mission may add "global-dust", a rare planet-wide storm, to its weights.
  weights: { dust: 3, flare: 2, meteor: 2, failure: 2, supply: 2, devil: 1 },
  durations: { dust: 30, flare: 20, meteor: 15, failure: 25 },   // meteor: work to repair
  supply: { materials: 50, credits: 100 },
  scripted: [],                 // [{ sol, at: fraction of the sol, kind, site? }], in home's local time
};

// A regional dust storm reaches other sites within this distance, later the
// further away they are. Balance values: real storms vary widely.
const STORM_REACH_KM = 1500;
const GLOBAL_DUST_SECONDS = 90;   // a global storm lasts this long, unless a mission's durations say
const STORM_SPREAD_S_PER_KM = 0.07;   // game seconds a kilometre: about a sol per 1 700 km

// Weather Stations (js/weather.js). A working station at a site sees its dust
// storms coming WEATHER_LEAD_SOLS ahead; each working station at another site
// within STORM_REACH_KM adds WEATHER_NEIGHBOUR_LEAD, up to WEATHER_LEAD_MAX.
// Balance values, in sols, set against the 40-70 s between events: one
// station sees a storm about 24 s ahead, time to top up the batteries.
const WEATHER_LEAD_SOLS = 0.2;
const WEATHER_NEIGHBOUR_LEAD = 0.1;
const WEATHER_LEAD_MAX = 0.4;
// A relay satellite in orbit (step 24) gives every site RELAY_LEAD_SOLS of
// warning, station or not: an orbiter's camera watches the weather planet-wide.
const RELAY_LEAD_SOLS = 0.1;

// Difficulty tiers, unlocked once the campaign is finished. They scale crew
// consumption, the starting water, food and oxygen (not the build budget),
// and the gap between random events.
const DIFFICULTIES = {
  normal:  { name: "Normal",  needs: 1,    start: 1,    eventGap: 1,    blurb: "The missions as designed." },
  hard:    { name: "Hard",    needs: 1.2,  start: 0.9,  eventGap: 0.8,  blurb: "Hungrier crew, thinner supplies, more frequent trouble." },
  martian: { name: "Martian", needs: 1.4,  start: 0.8,  eventGap: 0.6,  blurb: "A crew that eats like it's training for something, short supplies, and trouble every half-minute or so." },
};
const DIFFICULTY_ORDER = ["normal", "hard", "martian"];

const TERRAIN = {
  regolith:   { name: "Regolith", color: "#c9824f" },
  rocky:      { name: "Rocky", color: "#8a3b2a" },
  ice:        { name: "Ice deposit", color: "#7fc8ff" },
  resource:   { name: "High-resource", color: "#f2c94c" },
  impassable: { name: "Impassable", color: "#1a1a1a" },
};
const TERRAIN_WEIGHTS = [
  ["regolith", 5], ["rocky", 3], ["ice", 1], ["resource", 1], ["impassable", 1],
];
// Characters for handmade mission maps (one string per row, COLS long).
const TERRAIN_CHARS = { ".": "regolith", r: "rocky", i: "ice", $: "resource", "#": "impassable" };

const RESOURCES = [
  { key: "water",     icon: "💧", name: "Water" },
  { key: "food",      icon: "🥔", name: "Food" },
  { key: "oxygen",    icon: "O₂", name: "Oxygen" },
  { key: "power",     icon: "⚡", name: "Power" },
  { key: "materials", icon: "⛏️", name: "Materials" },
  { key: "methane",   icon: "🔥", name: "Methane" },     // propellant (step 21), kept only in Propellant Tanks
  { key: "lox",       icon: "🧊", name: "LOX" },         // liquid oxygen for propellant, a store apart from breathing oxygen (D8)
  { key: "credits",   icon: "💰", name: "Credits" },
];
const ICON = Object.fromEntries(RESOURCES.map((r) => [r.key, r.icon]));

// Crew arrivals: NASA sends one astronaut every CREW_ARRIVAL_SOLS sols,
// if there's a free bed and water/food/oxygen aren't in warning.
const CREW_ARRIVAL_SOLS = 2;
const CREW_SCIENCE_BONUS = 0.25;  // Science Lab output per extra crew member
const CREW_NAMES = ["Okafor", "Lindqvist", "Tanaka", "Moreau", "Silva", "Novak", "Reyes", "Chen"];

// Radiation dose. Each crew member builds up dose at (exposure / 100) per
// second: one unit is a second at 100% exposure. It never heals. As it grows,
// that member's maximum health falls linearly from 100 to MIN_MAX_HEALTH, and
// at DOSE_LIMIT they go home. Tuned so that a crew left at the 35% baseline
// reaches the limit around Sol 7 of The Outpost; real limits are in mSv.
const DOSE_LIMIT = 240;
const MIN_MAX_HEALTH = 50;
const DOSE_WARNING = 0.75;      // share of the limit at which Watney warns

// Consumption per crew member per second
const CREW_NEEDS = { water: 0.3, food: 0.25, oxygen: 0.5 };

// Shortage priorities. When stored power (or water) runs out and demand is
// more than supply, supply goes to critical buildings first, then normal,
// then low; buildings in the same tier share alike. An "off" building draws
// nothing and makes nothing. Buildings that draw no power or water have none.
const PRIORITIES = {
  critical: { name: "Critical", tip: "Served first in a shortage" },
  normal:   { name: "Normal",   tip: "Served after critical buildings in a shortage" },
  low:      { name: "Low",      tip: "First to be cut in a shortage" },
  off:      { name: "Off",      tip: "Switched off: draws nothing and makes nothing" },
};
const PRIORITY_ORDER = ["critical", "normal", "low", "off"];
const SUPPLY_TIERS = ["critical", "normal", "low"];   // served in this order

// Crew work. Building, repairing, cleaning panels and reinforcing are jobs,
// each done by one crew member at a time at 1 unit of work per second. Each
// building's `work` is how long it takes to build; repairs take the
// micrometeorite's damage (EVENT_DEFAULTS.durations.meteor). Jobs are done in
// JOB_ORDER, oldest first within a kind.
const JOB_ORDER = ["repair", "construct", "clean", "reinforce"];
const JOB_FIELD = { repair: "disabled", construct: "construct", clean: "cleaning", reinforce: "reinforcing" };
const JOB_NAME = { repair: "repairing", construct: "building", clean: "cleaning", reinforce: "reinforcing", survey: "surveying", sample: "sampling" };

// Buildings. produces/consumes are per second at 100% efficiency. `priority`
// is the default shortage priority; `alwaysOn` buildings can't be switched off.
// `heat` is the most power a heated building's heater can draw. How much it
// actually draws comes from the building's temperature and the weather
// outside (heatingDemand() in js/simulation.js).
const BUILDINGS = {
  habitat: {
    name: "Habitat", icon: "🏠", sprite: "habitat",
    cost: { materials: 40, credits: 60 },
    work: 12,
    consumes: { power: 1, water: 0.5 },
    produces: { oxygen: 1.5 },
    heat: 1,
    crew: 2, radiation: 5,
    priority: "critical", alwaysOn: true,
    why: "Habitats are pressurised shelters with built-in life support that turns water and power into breathable oxygen (via electrolysis). Their walls also block some of the radiation that the thin Martian atmosphere lets through. They need heating too, hardest at night: the thin air holds little of the day's warmth, so Martian nights are far colder than the days.",
  },
  water: {
    name: "Water Extractor", icon: "💧", sprite: "water",
    cost: { materials: 20, credits: 40 },
    work: 6,
    consumes: { power: 1.5 },
    produces: { water: 2 },
    bonus: { ice: 2 },
    priority: "critical",       // the crew drinks what it pulls out of the ground
    why: "Mars has lots of water locked up as ice in the ground. Heating icy soil releases water that can be collected. Bringing water from Earth would be far too heavy, so extracting it locally (in-situ resource utilisation) is essential.",
  },
  greenhouse: {
    name: "Greenhouse", icon: "🌱", sprite: "greenhouse",
    cost: { materials: 30, credits: 100 },
    work: 9,
    consumes: { power: 2, water: 1 },
    produces: { food: 2, oxygen: 0.3 },
    heat: 1,
    priority: "normal",
    why: "Growing food locally reduces how much must be shipped from Earth, but plants need water, energy, warmth and light. Let a greenhouse freeze and the frost kills the leaves: the plants grow back, but it takes time. As a bonus, photosynthesis adds a little oxygen.",
  },
  moxie: {
    name: "Oxygen Plant", icon: "⚗️", sprite: "moxie",
    cost: { materials: 40, credits: 150 },
    work: 9,
    consumes: { power: 3 },
    produces: { oxygen: 1 },
    priority: "critical",       // life support, like the Habitats
    why: "Mars' air is about 95% carbon dioxide. An Oxygen Plant splits it, pulling out oxygen and venting carbon monoxide, so it needs power but no water. NASA's MOXIE experiment did exactly this on the Perseverance rover, making 122 grams of oxygen in 16 runs before it finished in 2023.",
    outputs: ["oxygen", "lox"],   // Air or Propellant (step 21): its oxygen to breathe, or to the LOX tanks
    propellantWhy: "The same oxygen can go into a rocket. NASA built MOXIE as a first step toward making the oxidiser for the flight home on Mars: a full-scale plant would need to make about 200 times as much.",
  },
  solar: {
    name: "Solar Array", icon: "☀️", sprite: "solar",
    cost: { materials: 20, credits: 80 },
    work: 6,
    consumes: {},
    produces: { power: 6 },
    solar: true,
    why: "Solar panels give clean, renewable power, but only when the Sun is up. Mars gets less than half of Earth's sunlight, and dust storms can block the Sun for days. Dust also settles on the panels and slowly smothers them: it ended NASA's InSight lander in 2022. Now and then a gust or a dust devil sweeps them clean, as happened to the Spirit rover more than once.",
  },
  nuclear: {
    name: "Nuclear Generator", icon: "☢️", sprite: "nuclear",
    cost: { materials: 80, credits: 300 },
    work: 18,
    consumes: {},
    produces: { power: 12 },
    why: "Nuclear power (like NASA's Kilopower project) works day and night, in any weather. It is expensive and needs careful engineering and shielding, but it never stops at sunset.",
  },
  battery: {
    name: "Battery Bank", icon: "🔋", sprite: "battery",
    cost: { materials: 30, credits: 60 },
    work: 6,
    consumes: {},
    produces: {},
    storage: 150,
    why: "Solar panels only work in daylight, so a solar-powered outpost must store energy for the night, and for dust storms that can last weeks. Real Mars mission designs need large battery banks; they are heavy, but they turn cheap daytime solar into round-the-clock power.",
  },
  mine: {
    name: "Mine", icon: "⛏️", sprite: "mine",
    cost: { materials: 10, credits: 50 },
    work: 6,
    consumes: { power: 2 },
    produces: { materials: 1.5 },
    bonus: { rocky: 1.5, resource: 2 },
    priority: "low",
    why: "Building materials can be made from Martian rock and regolith instead of being launched from Earth, where every kilogram costs thousands of dollars to send.",
  },
  lab: {
    name: "Science Lab", icon: "🔬", sprite: "lab",
    cost: { materials: 40, credits: 120 },
    work: 12,
    consumes: { power: 2 },
    produces: { credits: 3 },
    heat: 0.5,
    needsHabitat: true,
    priority: "low",
    why: "Science is why we go to Mars: studying rocks, ice and the atmosphere to learn whether Mars ever had life. Here, discoveries earn funding (credits) for expanding the outpost.",
  },
  shield: {
    name: "Radiation Shield", icon: "🛡️", sprite: "shield",
    cost: { materials: 50, credits: 80 },
    work: 9,
    consumes: { power: 0.5 },
    produces: {},
    radiation: 15,
    priority: "normal",
    why: "Mars has no global magnetic field and a thin atmosphere, so cosmic rays and solar particles reach the surface. Shielding (thick regolith walls, water or special materials) protects the crew's long-term health.",
  },
  weather: {
    name: "Weather Station", icon: "🌡️", sprite: "weather",
    cost: { materials: 15, credits: 40 },
    work: 6,
    consumes: { power: 0.3 },
    produces: {},
    forecast: true,             // warns of dust storms: js/weather.js
    priority: "low",
    why: "A weather station measures the air around it: pressure, temperature, wind and dust. NASA's Perseverance rover carries one, called MEDA. Watching from orbit matters as much: the Mars Reconnaissance Orbiter's colour camera maps the whole planet every day, and mission teams use those maps to watch for dust storms that could affect their landers and rovers. In 2022 one regional storm, mapped from orbit about 3,500 km from the InSight lander, still lofted enough dust to cut its solar power. Here, a station warns of storms heading for its site, and stations at nearby sites add to the warning.",
  },
  rover: {
    name: "Rover", icon: "🚙", sprite: "rover",
    cost: { materials: 60, credits: 150 },
    work: 15,
    consumes: {},
    produces: {},
    vehicle: true,              // becomes a vehicle when it's finished: js/vehicles.js
    why: "A pressurised rover is a small cabin on wheels. Inside it, the crew can drive out on long trips in ordinary clothes instead of spacesuits, and step outside through suitports when they need to. NASA's Space Exploration Vehicle concept carries a crew of two at about 10 km/h on batteries, and charges like an electric car. Apollo astronauts could only drive as far as they could walk back if their rover broke down.",
  },
  // Ships land on pads (js/flight.js). Only pads and Control Centers may
  // stand next to a pad (padNeighbourBlocker() in js/state.js), and ships
  // land at an outpost only while its Control Center works.
  control: {
    name: "Control Center", icon: "📡", sprite: "control",
    cost: { materials: 40, credits: 100 },
    work: 9,
    consumes: { power: 0.5 },
    produces: {},
    flight: true,               // only in missions with pads: buildingUnlocked()
    priority: "normal",
    why: "The Control Center runs the Landing Pads beside it: it talks each ship down, and it's where the crew take in the cargo. Without one working, no ship can land here. It's the one building, besides other pads, that may stand next to a Landing Pad.",
  },
  // Propellant (step 21). The plant's rates follow the net reaction
  // 2 H2O + CO2 -> CH4 + 2 O2 by mass (METHANE_PLANT, below the buildings);
  // a Propellant Tank keeps them cold (`propellant`: what it holds).
  methane: {
    name: "Methane Plant", icon: "🏭", sprite: "methane",
    cost: { materials: 60, credits: 200 },
    work: 15,
    consumes: { power: 12, water: 1.5 },
    produces: {},                 // set from METHANE_PLANT below
    flight: true,
    priority: "normal",
    why: "",                      // set below, with the ratio it states
  },
  tank: {
    name: "Propellant Tank", icon: "🛢️", sprite: "tank",
    cost: { materials: 40, credits: 80 },
    work: 9,
    consumes: { power: 0.5 },     // the cryocooler
    produces: {},
    propellant: { methane: 1000, lox: 3500 },
    flight: true,
    priority: "normal",
    why: "Methane and liquid oxygen stay liquid only when they're very cold: methane below about −162 °C, oxygen below −183 °C. A propellant tank is insulated, and a cryocooler pumps out the heat that leaks in. Without power, the propellant slowly warms and boils away. Hydrogen would be far harder: it has to be kept below −253 °C, and liquid hydrogen is so light that a tonne of it needs about six times the tank a tonne of methane does. That's why the plant makes methane rather than storing hydrogen.",
  },
  pad: {
    name: "Landing Pad", icon: "🛬", sprite: "pad",
    cost: { materials: 30, credits: 40 },
    work: 12,
    consumes: {},
    produces: {},
    flight: true,
    rovable: true,              // rovers may drive across it (js/paths.js)
    pad: true,
    why: "A rocket landing on bare ground blasts dust and stones outwards at high speed. In 1969 Apollo 12 set down less than 200 metres from the Surveyor 3 probe, and astronauts brought back parts of it pitted and sandblasted by the landing. So a pad is built on flat ground, clear of boulders and ground ice, and only other pads and their Control Center stand next to it. When Phoenix landed in 2008, its descent engines blew the soil off the ice beneath it.",
  },
};
// Rovers (js/vehicles.js, js/paths.js). A finished Rover is a vehicle, not a
// building: it drives tile to tile at `speed` tiles a game second, spending
// `energyPerTile` of its charge on each tile it enters. Parked next to an
// outpost's building it's docked there, and charges from the outpost's power
// at `chargeRate` (a consumer, with a shortage priority). Parked anywhere
// else it opens its own solar panels: `solarCharge` a second in full
// daylight, less in a dust storm. Balance values: charge is in the same
// units as power.
//
// Crew aboard: up to `seats`, each taking `seatHold` of the `hold` (seat, life
// support and its kit). They eat, drink and breathe from the cargo. A crewed
// rover reveals the ground within `reveal` tiles as it drives (D12), and its
// cabin gives `shielding` points of radiation protection. The cabin is heated
// from the battery, up to `heat` a second, whenever there's charge; it cools
// on its own time constant, `tau`, faster than a building's.
const ROVER = {
  battery: 80,          // the charge a full battery holds
  energyPerTile: 1,
  speed: 1.5,           // tiles a game second
  chargeRate: 2,        // power drawn while charging at an outpost, a second
  solarCharge: 0.4,     // charge a second from its own panels, in full daylight
  seats: 2,
  hold: 2000,           // game mass (MASS)
  seatHold: 150,        // game mass each crew member aboard takes
  reveal: 5,            // tiles
  shielding: 3,         // % exposure, like a Habitat's walls but less
  heat: 0.3,            // most charge a second the cabin heater draws
  tau: 120,             // game seconds: the cabin's thermal time constant
  minHealth: 30,        // crew below this health stay home
  minSupply: 20,        // game seconds of water, food and oxygen, for everyone aboard, before anyone may board
  robotic: { materials: 40, credits: 100 },   // the Robotic upgrade: drives, loads and unloads with nobody aboard
  mass: 800,            // game mass of the rover itself, as a ship's cargo (step 22)
};

// A crewed rover's radar survey (js/vehicles.js): parked, it takes `work`
// seconds of its crew's time and `energy` charge, and maps every discovered
// tile within `radius` (site.fog 2). Ice buried there shows as ice from then
// on. Balance values: real ground-penetrating radar profiles beneath a rover
// as it drives.
const SURVEY = { radius: 3, work: 8, energy: 6 };

// Ships (js/flight.js). One generic ship to start: a lander with a hold, a few
// seats, and methane and LOX tanks (filled from step 21). Masses are game
// mass (MASS, D1); the sizes are provisional balance values, to tune against
// the rocket equation in steps 21-23. A ship lands with its tanks nearly empty
// (ARRIVAL_PROPELLANT of each), the Mars Direct premise: it can afford to land
// only because the propellant to leave is made on Mars.
const SHIPS = {
  cargo: { name: "Cargo Lander", dry: 3000, hold: 6000, seats: 4, tankCap: { methane: 3000, lox: 10500 } },   // LOX 3.5 : 1, as NASA's ascent engine burns
};

// Flying (step 22). The rocket equation and the ballistic hop, in km and s.
// MARS_MU: Mars' gravitational parameter, GM = 0.042828 × 10^6 km³/s² (NASA
// Mars Fact Sheet, NSSDCA); MARS_RADIUS_KM is its volumetric mean radius.
// ENGINE: NASA's LOX/methane Mars ascent engine, Isp 360 s at an oxidiser-to-
// fuel ratio of 3.5 (Polsgrove et al., AIAA SPACE 2015). ASCENT_LOSSES: the
// powered ascent to a 64 × 200 km orbit takes 3.901 km/s (Polsgrove et al.,
// IEEE Aerospace 2017, Table 2), 0.35 more than the 3.555 km/s circular speed
// at the surface; that difference is the gravity and drag losses, with Mars'
// rotation ignored, as everywhere here. LANDING_DV: a heavy lander's engines
// take over at about 604 m/s, once the atmosphere has done the rest
// (Johnson, Braden and Sostaric, NASA, 2018); a hop's ship comes down at its
// launch speed, and the game assumes the air slows it to the same point.
// CREW_MASS: a crew member aboard, with their seat and kit, as in a rover.
const MARS_MU = 42828;
const G0_KM = 9.80665e-3;
const ENGINE = { isp: 360, of: 3.5 };
const ASCENT_LOSSES = 0.35;
const LANDING_DV = 0.6;
const CREW_MASS = 150;
// A real sol, 88 775.244 s (Allison and McEwen 2000): a flight's real time is
// compressed to game time by SOL_SECONDS / SOL_REAL_SECONDS.
const SOL_REAL_SECONDS = 88775.244;
const SHIP_SHIELDING = 5;   // % exposure a ship's hull blocks for crew aboard, as a Habitat's walls
// The station in low Mars orbit (step 23): a lander's round trip there, climb
// and descent included, takes STATION_TRIP game seconds. The climb is compressed
// with the rest; the stay is a game value.
const STATION_TRIP = 20;

// Orders from Earth (step 23): what can be bought, and what it costs. Each
// lands as a supply ship ORDER_TRANSIT game seconds after it's paid for. A
// kit is a building's parts, made on Earth: it goes into the outpost the ship
// lands at, and building that type there uses it instead of paying the cost.
// Prices are balance values.
const ORDERS = {
  crate:   { name: "Materials crate",       icon: "⛏️", credits: 150, cargo: { materials: 200 } },
  food:    { name: "Food",                  icon: "🥔", credits: 120, cargo: { food: 100 } },
  water:   { name: "Water",                 icon: "💧", credits: 120, cargo: { water: 100 } },
  oxygen:  { name: "Oxygen",                icon: "O₂", credits: 100, cargo: { oxygen: 200 } },
  crew:    { name: "Crew member",           icon: "👨‍🚀", credits: 300, crew: 1 },
  nuclear: { name: "Nuclear Generator kit", icon: "☢️", credits: 450, kit: "nuclear", mass: 300 },
  rover:   { name: "Rover kit",             icon: "🚙", credits: 250, kit: "rover", mass: 400 },
  relay:   { name: "Relay satellite",       icon: "📡", credits: 800, relay: true },   // to orbit, not a pad: js/flight.js
};
const ORDER_TRANSIT = 40;

// Samples (step 23). A crewed rover parked beside an outcrop takes `yield`
// samples from it in `work` seconds of its crew's time; each weighs `mass` in
// a hold. They're counted by the site they came from. A working Science Lab
// analyses LAB_SAMPLES a second of its outpost's samples for LAB_SAMPLE_CREDITS
// each. Sold at the station for Earth's labs, each is worth SAMPLE_VALUE, times
// 1 + VARIETY_BONUS for each site beyond the first in the shipment. Balance
// values.
const SAMPLE = { work: 10, yield: 10, mass: 2 };
const LAB_SAMPLES = 0.1;
const LAB_SAMPLE_CREDITS = 10;
const SAMPLE_VALUE = 40;
const VARIETY_BONUS = 0.5;   // a sample's station value grows by this for each further site in the shipment
const ARRIVAL_PROPELLANT = 0.05;   // share of each tank's capacity left on landing
// Deliveries by pad (a mission's deliveries: "pad"): a supply ship or a crew
// ship lands this many game seconds after it's announced, and one that finds
// no free pad holds in orbit for HOLD_SOLS sols, then goes home.
const SUPPLY_TRANSIT = 30;
const CREW_TRANSIT = 30;
const HOLD_SOLS = 1;
// A hop that comes down on its pad with no working Control Center there lands
// hard: the ship takes `repair` seconds of crew work before it can fly again,
// and loses `cargoLoss` of each store in its hold.
const HARD_LANDING = { repair: 30, cargoLoss: 0.25 };

// Mass per unit of what a rover can carry (D1). Cargo is counted in resource
// units and weighed in game mass. Water, food and oxygen weigh in proportion
// to what a crew member really uses in a day: 2.5 kg of drinking water,
// 1.51 kg of food and 0.816 kg of oxygen (NASA's Life Support Baseline Values
// and Assumptions Document, NASA/TP-2015-218570 Rev1, Table 3-33). With
// CREW_NEEDS (0.3, 0.25 and 0.5 units a second), oxygen at 1 gives water
// 5.1 and food 3.7. Materials have no real counterpart: 1.
// Methane and LOX are counted in game mass directly (1 a unit), at the
// propellant scale (D1, D8).
const MASS = { water: 5.1, food: 3.7, oxygen: 1, materials: 1, methane: 1, lox: 1 };

// Upgrade: pile regolith over an existing structure for extra shielding.
// Passive (no power needed), one per building.
const REINFORCE = {
  cost: { materials: 30 },
  work: 6,
  radiation: 5,
  why: "Martian soil (regolith) is free shielding. Piling a couple of metres of it over a structure blocks a large share of cosmic rays and solar particles. NASA studies for Mars habitats often propose exactly this, or 3D-printing walls from regolith.",
};

const BUILD_ORDER = ["habitat", "water", "greenhouse", "moxie", "solar", "nuclear", "battery", "mine", "lab", "shield", "weather", "rover", "control", "pad", "methane", "tank"];

for (const key of BUILD_ORDER) BUILDINGS[key].key = key;

// The Methane Plant's net reaction, 2 H2O + CO2 -> CH4 + 2 O2, by mass:
// 36 g of water and 44 g of carbon dioxide make 16 g of methane and 64 g of
// oxygen. Per unit mass of methane, 2.25 of water in and 4 of oxygen out; the
// carbon dioxide comes from the air, so it isn't a store. The plant's water is
// in water units (MASS.water a unit), its outputs in game mass.
const METHANE_PLANT = { waterPerMethane: 36 / 16, loxPerMethane: 64 / 16 };
{
  const b = BUILDINGS.methane;
  const methane = (b.consumes.water * MASS.water) / METHANE_PLANT.waterPerMethane;
  b.produces = { methane, lox: methane * METHANE_PLANT.loxPerMethane };
  b.why = "Inside the plant, an electrolyser splits water into hydrogen and oxygen, and a Sabatier reactor joins that hydrogen to carbon dioxide from the air, making methane and water, which goes back round. The net effect is 2 H₂O + CO₂ → CH₄ + 2 O₂: four tonnes of oxygen for every tonne of methane, a little more than a methane–oxygen rocket burns (NASA's design for a Mars ascent engine burns 3.5 to 1). The hydrogen never leaves the plant. Landing with empty tanks and making the propellant to fly home on Mars itself is the idea at the heart of Robert Zubrin's Mars Direct plan of 1991, which brought its hydrogen from Earth; this plant gets it from Martian water instead.";
}

// Propellant storage and pumping (step 21). A Propellant Tank without full
// power boils off BOILOFF_RATE of the outpost's propellant a second, scaled by
// the share of its capacity that's unpowered. What's made beyond the tanks
// fills docked rovers' holds, else it's lost. A pad's pump moves PUMP of each
// a second into a landed ship that's fuelling (from the outpost's tanks, then
// its docked rovers' and ships' holds, while its Control Center works),
// drawing PUMP_POWER. An Oxygen Plant switched to
// propellant makes LOX instead of breathing oxygen, mass for mass.
const BOILOFF_RATE = 0.005;
const PUMP = { methane: 10, lox: 35 };   // in the engines' 3.5 : 1
const PUMP_POWER = 1;
const MOXIE_LOX = 1;   // LOX mass per unit of oxygen an Oxygen Plant makes, in propellant mode: the same oxygen
const PROPELLANT = ["methane", "lox"];

// Solar output by time of day (0..1 of a sol)
function daylight(t) {
  if (t < 0.2 || t >= 0.85) return 0;      // night
  if (t < 0.35) return 0.4;                 // morning
  if (t < 0.65) return 1;                   // midday
  return 0.3;                               // evening
}
function dayPhase(t) {
  if (t < 0.2 || t >= 0.85) return "🌑 Night";
  if (t < 0.35) return "🌅 Morning";
  if (t < 0.65) return "☀️ Midday";
  return "🌇 Evening";
}

// Watney's tips: short hints at teachable moments, each shown at most once a
// mission. `when(s)` reads the state (never changes it) and returns false, true,
// or a tile to pulse on the map; `text` is a string, or a function of that
// tile. Checked by checkTips() in js/ui.js, in this order. Factual claims in
// these texts are covered by docs/PHYSICS.md § Claims.
const TIP_GRACE = 10;      // game seconds into a mission before the first tip
const TIP_GAP = 20;        // game seconds between tips
const TIP_PULSE_MS = 4000; // how long a tip's tile pulses on the map

// Tiles within `range` steps of an outpost that are free to build on.
function tilesNearOutpost(outpost, range) {
  const site = siteOf(outpost);
  let frontier = buildings(outpost), seen = new Set(frontier);
  for (let i = 0; i < range; i++) {
    const next = [];
    for (const t of frontier) for (const n of neighbors(site, t)) if (!seen.has(n)) { seen.add(n); next.push(n); }
    frontier = next;
  }
  return [...seen].filter((t) => !t.building && t.terrain !== "impassable" && isDiscovered(site, t));
}
// How much more an extractor pulls out of ice than regolith, in words: in
// this mission's buildings, so it stays true where a mission changes it.
function iceFactorText() {
  const bonus = spec("water").bonus || {};
  const n = (bonus.ice || 1) / (bonus.regolith || 1);
  return n === 2 ? "twice as much" : `${Math.round(n * 10) / 10} times as much`;
}

// Steps from a rover to the nearest building of any outpost on its site, as the crow flies.
function nearestOutpostSteps(v) {
  const here = vehicleTile(v);
  let best = Infinity;
  for (const o of liveOutposts()) if (o.site === v.site) for (const t of buildings(o)) best = Math.min(best, hexDistance(t, here));
  return best === Infinity ? 0 : best;
}
const builtOf = (outpost, type) => buildings(outpost).filter((t) => t.building.type === type && !(t.building.construct > 0));
const priorityHint = (s, advice) => (s.mission.priorities === false ? "" : ` ${advice}`);

// Each tip's when(state, outpost) reads the outpost in focus.
const TIPS = [
  {
    id: "nightPower",
    when: (s, o) => {
      const t = localSolTime(siteOf(o));
      if (t >= 0.2 && t < 0.65) return false;                             // only evening and night
      const untilMorning = ((0.2 - t + 1) % 1) * SOL_SECONDS;
      return (o.rates.power || 0) < -0.001 && timeLeft(o, "power") < untilMorning;
    },
    text: () => "At this rate the batteries die before sunrise. More Battery Banks bank more of the day." +
      priorityHint(state, "Or switch the Lab off until sunrise: at Low it's only cut once the batteries are already flat."),
  },
  {
    id: "iceNearby",
    when: (s, o) => {
      if (!buildingUnlocked("water") || builtOf(o, "water").some((t) => t.terrain === "ice")) return false;
      return tilesNearOutpost(o, 2).find((t) => t.terrain === "ice") || false;
    },
    text: () => `There's ice right there. A Water Extractor on ice pulls out ${iceFactorText()} as on regolith.`,
  },
  {
    id: "flareShield",
    when: (s, o) => hasEffect(siteOf(o), "flare") && o.radiation > 25 && buildingUnlocked("shield") && !builtOf(o, "shield").length,
    text: "Flares are no joke. A Radiation Shield, or regolith piled over any building, takes the edge off.",
  },
  {
    id: "stormForecast",
    when: (s, o) => forecast(siteOf(o)) !== null && o.resources.power < 0.9 * o.powerCapacity,
    text: "The weather station says a dust storm's coming. Top up the batteries while the Sun's still getting through: in the storm, solar won't make much.",
  },
  // Rovers (chapter 2). A tip's tile here is the rover's.
  {
    id: "roverLowCharge",
    // Out with crew, and charge for less than 1.5 times the straight line back to an outpost.
    when: (s) => {
      const v = s.vehicles.find((x) => crewIn(x).length && !dockOf(x) && x.charge < 1.5 * ROVER.energyPerTile * nearestOutpostSteps(x));
      return v ? vehicleTile(v) : false;
    },
    text: "The rover's charge won't get us back to an outpost by much. Parked away from one, it only charges in daylight: plan for the way home.",
  },
  {
    id: "packSupplies",
    when: (s) => {
      const v = s.vehicles.find((x) => {
        const n = crewIn(x).length;
        return n && ["water", "food", "oxygen"].some((k) => (x.cargo[k] || 0) < CREW_NEEDS[k] * n * DIFFICULTIES[s.difficulty].needs * 40);
      });
      return v ? vehicleTile(v) : false;
    },
    text: "We're short of supplies aboard. Out here we live on what's in the hold: load water, food and oxygen for the whole trip, with some to spare.",
  },
  {
    id: "roverBoxedIn",
    when: (s) => {
      const v = s.vehicles.find((x) => onMap(x) && !x.route && neighbors(vehicleSite(x), vehicleTile(x)).every((n) => !passable(vehicleSite(x), n, routeOpts(x))));
      return v ? vehicleTile(v) : false;
    },
    text: "The outpost has boxed the rover in: it can't drive over buildings or rock. Keep a lane open, or demolish something to let it out.",
  },
  {
    id: "crewHomeAboard",
    // Everyone's wanted home, the rest is done, and crew sit aboard a rover parked at home.
    when: (s) => {
      const wanted = s.mission.objectives || [];
      if (!wanted.some((o) => o.type === "crewHome") || !wanted.every((o) => o.type === "crewHome" || objectiveMet(o))) return false;
      const v = s.vehicles.find((x) => !x.route && crewIn(x).length && dockOf(x) === homeOutpost());
      return v ? vehicleTile(v) : false;
    },
    text: "We're parked at home, but still sitting in the rover. We only count as home once we're out: select the rover and press Leave.",
  },
  {
    id: "crewAboardDocked",
    // Crewed outposts are wanted and short, and crew sit aboard a rover parked at one nobody lives in.
    when: (s) => {
      const wanted = (s.mission.objectives || []).find((o) => o.type === "outposts" && o.crewed);
      if (!wanted || objectiveMet(wanted)) return false;
      const v = s.vehicles.find((x) => !x.route && crewIn(x).length && dockOf(x) && !crewAt(dockOf(x)).length);
      return v ? vehicleTile(v) : false;
    },
    text: "We're parked at the outpost, but nobody lives there while we sit in the rover. It only counts as crewed once someone steps out: select the rover and press Leave.",
  },
  {
    id: "propellantFull",
    when: (s) => {
      for (const o of liveOutposts()) {
        const maker = buildings(o).find((t) => (t.building.type === "methane" || t.building.output === "lox") && (t.building.level || 0) > 0);
        const roverRoom = dockedAt(o).some((v) => holdFree(v) > 1e-6);   // a docked rover takes the overflow
        if (maker && !roverRoom && PROPELLANT.some((k) => (o.rates[k] || 0) > 0 && o.resources[k] >= o.tankCapacity[k] - 1e-6)) return maker;
      }
      return false;
    },
    text: "The propellant's going to waste: there's nowhere to keep it. Build Propellant Tanks, dock a rover with room in its hold, or fuel a ship to make room.",
  },
  {
    id: "hopTime",
    when: (s) => {
      const ship = s.ships.find((sh) => sh.status === "landed" && sh.from !== null && sh.from !== undefined &&
        (s.tick - sh.landedAt) * SIM_STEP < 20 &&
        dayPhase(localSolTime(s.sites[sh.site])) !== dayPhase(localSolTime(s.sites[sh.from])));
      return ship ? s.sites[ship.site].tiles[ship.pad] : false;
    },
    text: (t) => {
      const ship = state.ships.find((sh) => sh.status === "landed" && sh.from !== null && state.sites[sh.site].tiles[sh.pad] === t);
      if (!ship) return "Each site keeps its own time: the further east, the later in the day.";
      const here = dayPhase(localSolTime(state.sites[ship.site])).split(" ").slice(1).join(" ").toLowerCase();
      const there = dayPhase(localSolTime(state.sites[ship.from])).split(" ").slice(1).join(" ").toLowerCase();
      return `It's ${here} here, and ${there} back at ${siteLabel(ship.from)}. Each site keeps its own time: 15° of longitude is about an hour of the day.`;
    },
  },
  {
    id: "boilOff",
    when: (s) => {
      for (const o of liveOutposts()) {
        if (!PROPELLANT.some((k) => o.resources[k] > 1)) continue;
        const warm = buildings(o).find((t) => t.building.type === "tank" && !(t.building.construct > 0) && (t.building.level || 0) < 0.99);
        if (warm) return warm;
      }
      return false;
    },
    text: "The Propellant Tanks are warming up. Without power for their coolers, methane and oxygen boil away. Keep them powered, at a higher priority if power's short.",
  },
  {
    id: "retiredWaiting",
    when: (s) => {
      const m = s.crewMembers.find((x) => x.retired && x.location.kind === "outpost");
      if (!m) return false;
      const ship = s.ships.find((sh) => sh.status === "landed");
      return ship ? s.sites[ship.site].tiles[ship.pad] : true;
    },
    text: "Someone who's hit the career dose limit is still eating our food and breathing our air. Fuel a ship, board them, and fly them up to the station: it'll get them home.",
  },
  {
    id: "padBlocked",
    when: (s) => s.ships.some((sh) => sh.status === "orbit"),
    text: "A ship is circling overhead with nowhere to land. Every pad is taken, or there's no working Control Center. Build another Landing Pad beside the Control Center, or check its power.",
  },
  {
    id: "dustyPanels",
    when: (s, o) => builtOf(o, "solar").find((t) => t.building.dust > 0.3 && !(t.building.cleaning > 0)) || false,
    text: "My panels are filthy. Cleaning one takes it offline for a few seconds, then it's back to full output.",
  },
  {
    id: "noBed",
    when: (s, o) => s.mission.crewArrivals !== false && crewAt(o).length >= o.crewCapacity &&
      s.nextArrivalSol - s.sol <= 1 && buildingUnlocked("habitat"),
    text: "No bed, no crewmate. NASA won't land anyone until there's room. Another Habitat sleeps two more.",
  },
  {
    id: "highDose",
    when: (s, o) => s.crewMembers.some((m) => m.dose > 0.5 * DOSE_LIMIT),
    text: "That radiation dose isn't going away. Shielding now is cheaper than a crewmate going home later.",
  },
  {
    id: "repairWaiting",
    when: (s, o) => buildings(o).find((t) => t.building.disabled > 0 && !beingWorked(t.building, "repair")) || false,
    text: (t) => `Nobody's free to fix the ${BUILDINGS[t.building.type].name}. Repairs come first, so it's next in line.`,
  },
  {
    id: "jobsPiling",
    when: (s, o) => (o.jobsWaiting || 0) >= 3,
    text: "More jobs than hands. Each of us does one thing at a time: repairs first, then building, cleaning and reinforcing. More crew means more hands.",
  },
  {
    id: "noMine",
    when: (s, o) => buildingUnlocked("mine") && !buildings(o).some((t) => t.building.type === "mine") && o.resources.materials < 30,
    text: "Running low on materials. A Mine makes them, and on rock or high-resource ground it makes more.",
  },
  {
    id: "greenhouseCold",
    when: (s, o) => builtOf(o, "greenhouse").find((t) => t.building.tempK < FROST_K + 8) || false,
    text: () => "The greenhouse is getting cold. Potatoes don't do frost." +
      priorityHint(state, "Give it power, or a higher priority."),
  },
  {
    id: "habitatCooling",
    when: (s, o) => builtOf(o, "habitat").find((t) => t.building.tempK < SETPOINT_K - 4 &&
      s.crewMembers.some((m) => sameTile(m.bed, tileId(siteOf(o), t)))) || false,
    text: "The Habitat's losing heat. It's critical for a reason: below about 10 °C, the people sleeping in it start to suffer.",
  },
];

// Watney's lines, keyed by trigger
const WATNEY_LINES = {
  start: "Okay. I'm alone on Mars. Let's science the heck out of this.",
  startCrew: "Okay. There are {n} of us on Mars now. Let's science the heck out of this.",
  lowPower: "We're going to need more power.",
  noPower: "Batteries are dead. We're living on whatever the generators make right now, critical stuff first. Not great.",
  lowWater: "Water reserves are getting low.",
  lowFood: "I'm running out of potatoes. That's a sentence I never wanted to say.",
  lowOxygen: "Oxygen is dropping. I kind of need that.",
  highRadiation: "My dosimeter is clicking a lot. More shielding would be nice.",
  lowHealth: "I don't feel so good...",
  frost: "The greenhouse is freezing. Potatoes don't do frost. It needs heat, now.",
  cold: "It's cold enough in the Habitat to see my breath. It needs heat.",
  sleepOut: "Not everyone here has a bed. Whoever doesn't spends the night outside in a suit, and it's wearing them down. Another Habitat sleeps two.",
  highDose: "Somebody's career radiation dose is getting up there. More shielding, please. It doesn't wash off.",
  night: "Sun's going down. Hope the batteries are charged.",
  roverLow: "We're running short of supplies out here in the rover. Time to head home.",
  roverCold: "The rover's battery is flat and the cabin's freezing. We need charge, or a way home.",
};
