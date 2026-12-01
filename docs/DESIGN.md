# Design — Mars: Watney's Outpost – Expeditions

*Expeditions* grows *Mars: Watney's Outpost* from one outpost on one small map into outposts across Mars. It keeps the original's game, a short, readable base-builder about power, water, air and radiation, as its first chapter, and adds what it takes to get around: rovers that explore, outposts with their own stores, landing pads, propellant made on Mars, and rocket hops between real sites. This document describes the game as built in 0.2.0. The plan it was built from, with its reasoning, lives outside the repo in the workspace's `files/projects/mars-watneys-outpost-expeditions/`.

## Pitch

Keep outposts alive across Mars long enough to make the trip worth it. Every building exists for a real reason, every site is a real place, and every rocket burns the propellant the rocket equation says it must. The planet keeps trying to take your power, your water and your crew's health.

## The fantasy

You're the stranded engineer turned colony founder: improvising, rationing, and doing the arithmetic on whether the batteries will last the night, whether the rover's supplies will last the drive home, and whether the ship has the methane to make the hop. The game is in the voice of Mark Watney from *The Martian*, and it's an unofficial fan work. See the [README](../README.md#fan-work-notice).

## Three pillars

1. **Sites, fog and rovers.** Each site is one real place on Mars: a 60 × 40 hex map, several screens across, panned like a web map with no zoom. Only discovered ground shows its tiles and can be built on. A crewed rover reveals a circle of radius 5 round itself as it drives. Outposts on the same site keep separate stores, and rovers haul between them.
2. **Pads, ships and propellant.** Nothing arrives from Earth without a Landing Pad. Ships stay on their pad until you fly them: to another site, or up to a station in orbit and back. They burn methane and LOX made on Mars by a Methane Plant from water and air. The first ship to a new site makes a pioneer landing on bare ground.
3. **Knowing more.** Rovers survey for buried ice. Weather Stations warn of dust storms. A relay satellite lets you run uncrewed outposts from a distance. Any run can be replayed exactly from its inputs.

## Decisions

Made on 2026-11-15, before building started, and revised where noted.

| # | Decision |
| --- | --- |
| D1 | Resources that move get a game mass. Ratios are real: the rocket equation, 4 : 1 oxygen to methane, Δv in km/s. Absolute sizes are compressed, and documented as such. |
| D2 | Sites are linked only by rocket hops. Rovers stay on their site, and ships can carry them. |
| D3 | Outposts without crew keep running. You can look at them but not act there, until the relay. |
| D4 | Plain JavaScript, classic scripts, no build step |
| D5 | The eight missions are reworked onto real sites as chapter 1, keeping their lessons |
| D6 | Crew cost hold space, and only crewed rovers explore. *Revised after chapter 2's playtest:* cargo moves instantly, a docked rover's hold counts as its outpost's stores, and a rover needs the *Robotic* upgrade to drive, load and unload with nobody there. |
| D7 | The first ship to a site makes a pioneer landing, and can't leave until a pad is built under it |
| D8 | Propellant LOX and breathing oxygen are separate stores |
| D9 | Each site's time of day follows its longitude |
| D10 | A separate repo with a clean history, starting from the original's files |
| D11 | Each outpost, meaning each connected group of buildings, has its own stores and power. Credits are global. |
| D12 | Only crewed rovers lift fog (radius 5). So do the starting area (about 10 tiles across) and a pioneer landing. |
| D13 | Crewed rovers can drive into fog, re-planning as the ground is revealed |

*Revised at step 23:* there are no flights to Earth or launch windows. Every off-planet flight goes to a station in low Mars orbit, which sends retired crew home, sells samples to Earth's labs, and refuels the ship for its descent.

## What the player actually does

1. **Read the outpost.** The HUD shows each resource with its net rate and time to empty, plus crew, exposure, health and the clock, for one outpost at a time.
2. **Expand.** Click a dashed tile next to the outpost to build. Terrain matters: Water Extractors do double on ice, and Mines do 1.5× on rock and 2× on high-resource tiles. Buildings take crew time to put up, and the same crew repairs damage, cleans panels and piles on regolith, one job each at a time. So a growing crew means more hands as well as more mouths.
3. **Balance the loop.** Power runs everything, water feeds the Habitats and Greenhouses, Habitats make oxygen and house crew, Oxygen Plants pull oxygen out of the air with power alone, and Labs earn the credits that pay for more. When power or water runs short, each building's priority decides who goes without: life support first, science last by default. Switching a building off saves its share for the night.
4. **Survive the sol.** Night kills solar. Events hit at random. Shortages throttle whatever depends on them.
5. **Explore.** Build a Rover, pack it with water, food and oxygen for the way there and back, and drive out into the fog. The crew find ice, deposits, outcrops and the old landers. Where the water is, found a second outpost, then let a robotic rover run the supply route.
6. **Fly.** Build a Control Center and pads, order from Earth, make propellant, and fuel a ship. Hop it to another site with crew, cargo and a rover aboard, or climb to the station to send retired crew home and sell samples. A hop that comes down with no working Control Center to guide it lands hard.
7. **Grow.** New crew land every two sols if there's a bed and supplies are healthy. More crew means more science and more mouths. Crew ordered from Earth land whatever the beds and sleep aboard their ship; once it leaves, anyone without a bed in a Habitat, or a seat in a docked rover, spends the nights outside and loses health.
8. **Win** the mission's objectives before the outposts fail. The campaign builds up one idea at a time, over three chapters, and ends with *Mars Base*, the sandbox.

## The science

The concept isn't orbital mechanics. It's a closed life-support economy on a planet that isn't trying to help, and the cost of moving anything across it.

- **Concept:** on Mars, power is the resource every other resource depends on, and the Sun is an unreliable supplier. Getting around costs supplies, battery and propellant, and the propellant has to be made there.
- **How the mechanics make you feel it:** the first night after an all-solar build drains the batteries, power-hungry buildings throttle, water stops, and oxygen starts falling. A rover packed only for the way out strands its crew. A ship without a Methane Plant behind it never leaves the pad.
- **What the player should be able to do afterwards:** explain why a Mars base needs storage or nuclear power, why water is mined rather than shipped, why habitats get buried, and why a Mars return depends on making propellant there.

## Fidelity boundary

Each departure here also appears in [`PHYSICS.md`](PHYSICS.md#gameplay-departures).

| The game is honest about | The game deliberately simplifies |
| --- | --- |
| Solar depends on daylight and dust, dust builds up on the panels until something cleans it, and storage and nuclear power are the answers | Every quantity: rates are balance values, not hardware figures |
| Water and materials come from the ground | A 120 s sol, crew every 2 sols, random resupply |
| Shielding and regolith reduce exposure, and dose adds up over a career; thinner air above a site means more radiation | Exposure is a 0–100 score, acute harm heals, and dose lowers maximum health as a stand-in for long-term risk |
| Habitats make oxygen from water and power, an Oxygen Plant makes it from the CO₂ in the air, and buildings must be heated against Mars' cold nights or they freeze | Heat loss is one compressed time constant per building, with no insulation. Frost and cold are simplified. No recycling, no seasons beyond a mission's own. |
| Real sites, with their coordinates, elevation, climate and local time | The maps are generated, not the sites' real layouts, and a tile is about 50 m |
| A hop's Δv is its minimum-energy ballistic trajectory, a climb to orbit costs 3.9 km/s, and propellant follows the rocket equation with real Isp and mixture ratio | Masses are compressed, the station is a concept, Earth legs are instant, and loading and unloading are instant |

## Difficulty and onboarding

- **First visit:** an intro screen in Watney's voice tells the story, explains the power → water → air and food → credits loop in four cards, and lists the controls. It reopens with `H`.
- **The campaign is the tutorial.** Each mission isolates one lesson, with a briefing that gives the science, the objectives, how you can lose, the buildings available, and three first moves.
  Each mission plays at a real site, inside its starting area, with the fog of war around it. Chapter 1, *Surviving*:
  1. *First Night*, Acidalia Planitia: storage. Survive two nights without a blackout, using Solar, Battery, Water and Greenhouse only. Shortage priorities are off here, so storage can't be dodged by switching the Lab off.
  2. *Ice Line*, Acidalia: water from the ground. Bank 2 150 water before Sol 4, with an ice field east of the outpost behind a ridge. Regolith alone falls short.
  3. *Thin Air*, Oxia Planum, with no ice to mine: oxygen from the atmosphere. The Habitats' oxygen generators were wrecked in the landing, so Oxygen Plants have to supply the air. Grow the crew to three before Sol 6. Greenhouses alone fall short.
  4. *Dust Season*, Chryse Planitia, where Viking 1 ran on radioisotope power for six years: nuclear power. Earn 3 000 credits before Sol 6 through near-constant 90 s storms. Solar alone falls short.
  5. *Long Night*, Utopia Planitia: heating. Late northern winter at Viking 2's site, down to −114 °C, with weak sun. Reach Sol 5 with 400 food stored, before Sol 6. Solar alone can't keep the outpost warm.
  6. *Flare Watch*, Ares Vallis: shielding, and dose that adds up. Reach Sol 5 with exposure at 10% or less, through frequent flares and one scripted flare, and lose if anyone's dose passes 70% of the career limit. Shielding late is too late: on *Hard* and *Martian*, a shield alone isn't enough.
  7. *Crew Rotation*, Acidalia, with a larger starting area: life support for a growing crew. A lander arrives every sol. Reach a crew of six before Sol 9.
  8. *The Outpost*: everything at once, on a fresh patch of Acidalia each run, with a larger starting area and the fog beyond it.
- **Assumed knowledge:** none. Every building explains why it exists, and Watney comments on each warning as it fires.
- **Watney's tips:** short hints at teachable moments, each shown at most once a mission and at most one every 20 game seconds. Examples: ice within reach of the outpost, batteries that won't last the night, a Greenhouse heading for frost, jobs piling up. A tip about a place pulses that tile on the map. They can be turned off in mission select. They're for players who skip the briefings.
- **Assists:** live objective progress in the HUD, time-to-empty on every resource, warn and crit colouring, and a reason given whenever a build, demolish or crew arrival is blocked.
- **Failure:** a crew member dies, Watney reaches the career dose limit, or the mission's own condition (a blackout or a deadline) is met. The debrief names the cause, such as who died, the need that did the most harm and when it first ran out, who had to go home, or the objectives still missing, and gives a hint.
- **Difficulty:** *Hard* and *Martian* unlock chapter by chapter, once a chapter's last mission is won. They scale crew consumption, starting water, food and oxygen, and how often events come. Every mission stays winnable at every tier.

## Presentation

- **Visual approach:** each site has its own AI-generated surface, at full resolution under a translucent hex grid, with SVG building, rover and ship sprites, small crew figures walking to their jobs, a fog veil over unexplored ground, a night overlay, and a world map of the real sites.
- **Audio:** none yet.
- **Accessibility:** **not yet addressed.** Resource status is shown mainly by colour. Play needs a mouse. The canvas has no text alternative.

### The rover panel

Selecting a rover replaces the building panel with the rover's. Its states:

- **Parked or driving.** Status (driving and the tiles to go, or parked and how it's charging: from the outpost, in the sun, waiting for sunlight, switched off, or full), the charge as a bar and in tiles, its charging priority, *Drive…*, *Stop* (only while driving) and *Follow*.
- **Drive mode** (after *Drive…*, only while parked). The cursor is a crosshair. The map draws the path to the tile under the pointer in green, or rings the tile in red if it can't go there, and the panel says why or gives the tiles, time and charge. Explored tiles the rover can't drive onto (rock, impassable ground, buildings, other rovers) are tinted red; fog isn't.
- **A destination picked** (a click on the map in drive mode). The path stays drawn to that tile, and *Drive here* sets off. Another click picks another tile. *Cancel* or `Esc` leaves drive mode with the rover still selected.
- **On the move.** The remaining route is drawn dashed. *Follow* keeps the view on the rover until the player pans.
- **Survey** (beside *Stop*): a parked rover with crew aboard maps the ice buried within 3 tiles; the status shows its progress. Discovered regolith's panel says whether it's been surveyed. At Arcadia, fogged ground in an ice zone glows faintly blue, and its panel says why.
- **Crew and cargo**, below the driving controls in every state. The crew aboard, each with *Leave*, and at a dock the crew there, each with *Board*, right-aligned; how long the supplies aboard last one crew member, in minutes and seconds, and the crew aboard if there are two, with the store that runs out first. *Board* is refused until there are 20 s of each supply aboard for everyone who'd be aboard, and says what's missing. Each water, food and oxygen row shows how long it lasts one crew member. Beside another parked rover, each crew member aboard gets *To Rover N*, and the other rover's crew get *Bring aboard*, refused for the same reasons as boarding. With more than one rover, the panel's title names it. The HUD shows what docked rovers carry beside the outpost's stock (*+120🚙*): the outpost draws on it, materials included, once its own runs out. The hold as a bar, each cargo with *+50* and *−50*, which move at once while someone's aboard or at the outpost, and move less when that's all the hold, or the outpost's propellant tanks, have room for, or all there is. Below, the *Robotic upgrade*: its cost and *Upgrade*, or once bought, that it drives, loads and unloads itself. Every refused button is greyed, with the reason as its tooltip.
- **Short of supplies.** When the supplies aboard won't cover a planned drive, the plan says how much is needed, and the first *Drive here* turns into *Drive anyway*. Over fog the plan is marked as an estimate, and the path is drawn dashed where it crosses fog.
- **A crewed rover** carries a badge with the number aboard. The fog fades as it lifts.

### Outposts

Each outpost has its own stores, so the HUD shows one at a time: the outpost of the building last selected or built, or the dock of the rover selected, and the title names it once there's more than one, with its site when that isn't the one on screen. The HUD follows a selected rover: while it's docked nowhere, driving or parked, it shows the rover's own stores, charge, crew aboard and exposure, titled with the rover's name, and when it docks, that outpost's, with its cargo. A building's panel names its outpost, with ✏️ to rename it. The build menu says when a building would found a new outpost (beside a crewed rover, paid for from its cargo) or join two into one. The crew roster says where each member is once there's more than one place to be: their outpost with its site in brackets, such as "Home (Ares Vallis)", or the rover or ship they're aboard.

A click on a rover selects it, in or out of drive mode; a click elsewhere outside drive mode selects that tile, as before.

### The ship panel

A click on a pad with a ship on it, or on a ship landed on bare ground, shows the ship: its tanks, the pump (*Fuel* / *Stop*), the hold with *+50* and *−50* for each store, its seats with *Board* and *Leave*, the rovers in its hold with *Load* and *Unload*, and *Fly to…*: the station and every other site, each with its Δv and propellant, or *Pick on the map*. A refused flight says why under it, or once under the list when every flight is refused for the same reason, such as repairs after a hard landing. A pad with a ship on its way says which ship and when it lands.

### Chapter 2: Exploring

Four missions teach the rover, one idea each, and each has a warned-against strategy that loses (`tests/strategies.mjs`):

| Mission | Site | Teaches | Win | Warned against |
| --- | --- | --- | --- | --- |
| *Field Trip* | Acidalia | Rovers and the fog; packing for the way back | Find the ice field out to the south-east, and bring everyone home before Sol 4 | Setting out with nothing packed |
| *Ice Run* | Acidalia, a dry start | Founding an outpost where the water is, and hauling | Two outposts, at least 80 water at home, until Sol 5 | Staying home and building extractors on dry ground |
| *Outpost Two* | Ares Vallis | A second outpost needs its own life support | Two crewed outposts on Sol 5 | A second outpost without a Habitat |
| *Supply Line* | Oxia Planum, with a mining camp | Robotic rovers run a route the crew have explored | Both outposts crewed until Sol 5, with 300 units delivered by robotic rovers | A crewed rover only |

### Chapter 3: Flying, and Mars Base

Five missions teach ships, then the sandbox puts it all together (`tests/strategies.mjs`; their balance is `tests/balance-flying.test.mjs`):

| Mission | Site | Teaches | Win | Warned against |
| --- | --- | --- | --- | --- |
| *Pad* | Acidalia | A Control Center and a pad; ordering from Earth; unloading | 600 units unloaded from a ship, and a crew member landed, before Sol 3 | Ordering with no pad to land on |
| *Fill It Up* | Acidalia, a ship on a pad | The Methane Plant, its water and power, the pump | The ship fuelled for the climb to the station before Sol 6 | A plant with no water of its own: it drinks the crew's |
| *First Hop* | Acidalia, then Ares Vallis | A pioneer landing, and the pad under it | A pad at Ares Vallis, and crewed outposts there and at home, still going at Sol 3 (deadline Sol 4) | A hop without the pad's materials: stranded |
| *Going Home* | Acidalia, one crew member retired | Crew rotation through the station | The retired member flown up before Sol 6 | No Methane Plant: not enough propellant for the climb |
| *Sample Return* | Ares Vallis, a camp at Oxia Planum, Mawrth Vallis | Samples, hops, a pioneer landing, the station | 30 samples from three sites sold before Sol 6 | Samples from one site only |
| *Mars Base* | Acidalia and 3–5 sites by seed | Everything | Sol 8 and 4 000 credits; evacuation ends it early | Power and science, but no water or food |

*Going Home* and *Sample Return* changed from the plan when launch windows and Earth flights gave way to the station (step 23), and *Fill It Up*'s warned-against strategy changed because a pump running while the plant works fills the ship with no Propellant Tank at all, which is honest: Mars Direct's plant filled its ship directly.

A chapter's difficulty tiers unlock when its last mission is won. The mission list groups the missions by chapter.

### Sites, focus and view-only

- **The sites panel** (`Tab`, or 🛰️ in the HUD) lists every site the mission knows: a thumbnail of what's explored there (buildings white, rovers orange, the landing zone ringed), its name and badges (🌪️ a storm, 📡🌪️ one forecast, 🚙 a rover driving), its local time, crew and share explored, or *Not yet reached*; then each of its outposts with its crew, its worst store, and 🔧 if something's waiting for repair. A click on a site shows it, where the player last left the view, or its outpost, or its landing zone; a click on an outpost also brings its stores into the HUD.
- **Messages** about a place carry it: once there's more than one site or outpost, they're prefixed with it ("Chryse Planitia, Home:"), and a click goes there. Discoveries pulse their tile. A crew member in the roster can be clicked to go to where they are.
- **View only.** Where nobody's there to act, the side panel says so in a banner and greys every action, with the reason as its tooltip. Looking, *Why?*, renaming and *Stop* stay open.

## Scope

- **In 0.1.0:** seventeen missions in three chapters and the *Mars Base* sandbox, three difficulty tiers, seven real sites, sixteen buildings, rovers, ships, hops and the station, orders from Earth, samples, the relay, six events and dust-storm forecasts, saving a mission in progress, replays, and progress saved in the browser.
- **Added in 0.2.0:** a score for every mission and a Bronze, Silver or Gold medal for a win, on each mission's own patch, with the best award on the mission screen; and sharing a win from the end screen. The design is in the workspace's `scoring-model.md`, `awards-ui.md` and `social-sharing.md`. No leaderboard: awards stay in the player's browser.
- **Explicitly out of scope:** orbital mechanics beyond the hop and the climb, and flights to Earth. That's the roadmap's *Mars Colony Logistics*.
- **Deferred:** sound, touch, full keyboard play and other accessibility work, settings beyond the tips toggle, and carrying saves across versions (a save from another version can't be continued).
