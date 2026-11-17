# Mars: Watney's Outpost – Expeditions

Explore and settle Mars. A browser game about keeping outposts alive across the Red Planet: power, water, air and radiation, rovers sent out into the unknown, and rockets fuelled with methane made on Mars.

*Expeditions* is the sequel to [*Mars: Watney's Outpost*](https://github.com/astro-game-lab/mars-watneys-outpost), and starts from its code. **It's in early development.** Today it plays the same as *Mars: Watney's Outpost* 0.1.0. The sections below describe that game, and change as *Expeditions* is built.

## Play

*Expeditions* isn't published yet. It goes live once it's ready to play. Until then, play the original at **<https://astro-game-lab.github.io/mars-watneys-outpost/>**, or run this repo locally.

[▶ Watch the original game's 30-second demo](https://astro-game-lab.github.io/mars-watneys-outpost/media/demo.mp4). *Expeditions* will get its own once there's something new to show.

To run it locally, see [Development](#development) below.

## What's coming

- **Sites much bigger than the screen**, panned like a web map and hidden under fog until a crewed rover explores them
- **Rovers** that survey for ice and minerals, found new outposts, and haul supplies between them
- **Landing pads and ships**: deliveries from Earth, rocket hops between sites across Mars, and flights home
- **Methane propellant** made from Martian ice and air, as real Mars mission plans propose
- **An orbital relay** for running uncrewed outposts from a distance

The eight existing missions move to real sites across Mars, keeping what each teaches.

## Status

**Chapters 1 and 2 are playable: the *Mars: Watney's Outpost* 0.1.0 campaign moved to real places on Mars, and four missions of exploring by rover.** Eight missions, each on a real site and played inside its starting area with the fog of war all around, with eleven buildings, crew arrivals, a day/night cycle and six kinds of event. Each mission teaches one piece of Mars science. Difficulty tiers unlock once you finish it.

| | |
| --- | --- |
| **The campaign** | Chapter 1, *Surviving*: *First Night* at Acidalia Planitia (storage), *Ice Line* at Acidalia (water from the ground, with an ice field behind a ridge), *Thin Air* at Oxia Planum (oxygen from the atmosphere), *Dust Season* at Chryse Planitia, Viking 1's site (nuclear power), *Long Night* at Utopia Planitia, Viking 2's, in late winter (heating), *Flare Watch* at Ares Vallis, Pathfinder's (radiation shielding and dose), *Crew Rotation* back at Acidalia (life support for a growing crew), and *The Outpost*, which combines them all on a fresh patch of Acidalia each run. Chapter 2, *Exploring*: *Field Trip* at Acidalia (pack for the way back), *Ice Run* at Acidalia (found an outpost on the ice and haul water home), *Outpost Two* at Ares Vallis (an outpost needs its own life support) and *Supply Line* at Oxia Planum (a robotic rover runs the route). Chapter 3, *Flying*: *Pad* (a Landing Pad and an order from Earth), *Fill It Up* (making a ship's propellant), *First Hop* (a pioneer landing at Ares Vallis), *Going Home* (flying a retired crew member up to the station) and *Sample Return* (samples from two sites, sold at the station). Then *Mars Base*, the sandbox: Acidalia and three to five other sites chosen by the seed, one of them far, everything unlocked, and evacuation as a way out. Each site keeps its own local time, climate and radiation. The mission screen and the HUD name the site. Each mission opens with a briefing in Watney's voice and ends with a debrief. A loss names its cause and suggests what to try. The intro screen tells the story and explains the loop. Progress is saved in the browser, and so is the mission in progress: it's saved as each sol starts and when you leave the tab, and the mission screen offers to continue it. Any finished mission can be watched again as a replay from the end screen, saved as a small file, and loaded from the mission screen or a `?replay=<url>` link. |
| **Difficulty** | *Normal*, *Hard* and *Martian*, unlocked chapter by chapter: chapter 1's once *The Outpost* is won, chapter 2's once *Supply Line* is, chapter 3's once *Sample Return* is, and the sandbox's once it's won. They raise crew consumption, cut starting water, food and oxygen, and bring events more often. |
| **The outpost** | Most missions start with two Habitats, a Science Lab and a Solar Array, at their site's start, on terrain generated from the mission's seed. Only discovered ground can be built on: in chapter 1 that's the starting area, about 10 tiles across (larger in *Crew Rotation* and *The Outpost*). Build outward from it onto regolith, rock, ice and high-resource tiles; impassable tiles block you. Every building has to connect to the outpost, Science Labs have to touch a Habitat, and you can't demolish a building if that would split the outpost in two or leave the crew without beds. You can bury any building under regolith for passive shielding. Every building takes crew time to build, shown as a faint sprite with a 🔨 marker ringed by its progress, and you can cancel one for a full refund until it's done. The crew also repair micrometeorite damage, clean Solar Arrays and reinforce buildings, one job each at a time. The HUD shows who's busy and how many jobs are waiting. |
| **Resources** | Water, food, oxygen, power, materials and credits, and with ships, methane and LOX. Each building produces and consumes them at fixed per-second rates. When power or water runs short, buildings are served by priority: *critical* first, then *normal*, then *low*. Life support is critical and science is low by default, and you can change any building's priority or switch it off (except Habitats). Power is capped by battery capacity. |
| **The crew** | They drink, eat and breathe. NASA lands one more astronaut every two sols, but only if there's a free bed and supplies are healthy. Each extra crew member adds 25% to Science Lab output. Each has their own health, shown in the HUD's crew roster, and their own radiation dose, which never heals: it lowers their maximum health (the hatched end of their bar), and at the career limit they go home. |
| **The environment** | A 120-second sol with night, morning, midday and evening. Solar output follows it, less whatever dust has settled on each array: dust builds up every sol, faster in storms, until you clean the array or a dust devil does. Habitats, Greenhouses and Labs have a temperature. Their heaters work hardest in the cold before dawn, and anything that loses power cools toward the outside air: a frozen Greenhouse loses its crop for a while, a cold Lab stops working, and crew sleeping in a cold Habitat get hurt. Background radiation sits at 35% and shielding brings it down. Crew health falls when water, food or oxygen runs out or radiation tops 50%, and recovers otherwise. |
| **Events** | By default every 40–70 seconds: a dust storm (solar −70%), a solar flare (radiation +40%), a micrometeorite (one building out until a crew member repairs it), a pump failure (water −50%), a dust devil (sweeps dust off some Solar Arrays), or a NASA supply drop. Missions change the mix, and some script events for a set time. A Weather Station warns of a dust storm heading for its site a little before it hits, and stations at nearby sites add to the warning. |
| **Rovers** | A Rover is built like any building, then drives tile to tile on a battery along the shortest path, avoiding rock, buildings and other rovers. It charges from the outpost's power when parked beside it, and from its own solar panels anywhere else. Two crew can board it at the outpost, once there's enough water, food and oxygen aboard for everyone; each seat takes room in the hold. With crew aboard it explores: it heads into the fog, the ground within 5 tiles opens up as it drives, and it finds a way round whatever turns up. Out there the crew live off the supplies aboard, and a flat battery leaves the cabin to freeze; if the supplies run out at an outpost, they step out into it. Loading and unloading are instant, at an outpost the rover is parked beside, with someone aboard or at the outpost. A docked rover's hold counts as part of the outpost's stores, so the outpost draws on it once its own run out. Crew can move between two rovers parked side by side. A rover needs crew to drive until it gets the *Robotic* upgrade, bought at an outpost: then it drives, loads and unloads by itself, over explored ground only. Out there, a building beside a crewed rover founds a new outpost, paid for from the rover's cargo, with stores of its own; a building that touches two outposts joins them. Building at an outpost with nobody in it steps a crew member out of a rover beside it to do the work. Selecting a building brings its outpost's stores into the HUD, and its panel can rename it. Exploring reports what it finds (ice fields, mineral deposits, and the Pathfinder and Viking landers, which pay science credits when a crewed rover reaches them). The sites panel (`Tab`) lists every site the mission knows, with a thumbnail, its local time, crew, share explored, its outposts and what's wrong; click one to look at it. Anywhere, you can look, but you can act only where crew are. A parked crewed rover can run a radar survey that finds ice buried under the regolith nearby, which a Water Extractor then pulls out at the ice rate; at Arcadia, ice mapped from orbit glows faintly through the fog. A crewed rover parked beside an outcrop (🪨), or crew at an outpost beside it, takes samples (and nothing but a Mine is built over an unsampled outcrop), which a Science Lab with *Analyse samples* on analyses for credits (the outpost's and its docked rovers'), or a ship flies up to the station in orbit for more. Chapter 2's missions use rovers; try one in any mission, at any site, with `?debugsite=acidalia`. |
| **Pads and ships** | A Control Center runs the Landing Pads beside it. A pad goes next to a Control Center or another pad, so pads chain into fields of any shape, and only pads and Control Centers may stand next to a pad: a landing's plume sandblasts whatever is near. Pads need flat ground, not rock or ice. A supply ship or a crew ship reserves a free pad at an outpost with a working Control Center, comes down on it, and stays: its hold counts as the outpost's stores, and its cargo can be unloaded and loaded from the pad's panel. A ship that finds no free pad holds in orbit for a sol, then goes home. A Methane Plant makes methane and liquid oxygen from water and the air, Propellant Tanks keep them cold (without power they slowly boil off), a docked rover's hold takes what the tanks can't, an Oxygen Plant can be switched to feed the LOX tanks, and a pad's pump fills a landed ship's tanks, from the outpost's tanks and then from docked rovers and ships. A fuelled ship hops to another site with crew, cargo and rovers aboard, at the Δv a ballistic hop really takes and the propellant the rocket equation gives for it. The first ship to a new site lands on bare ground at its landing zone; the crew build a Control Center beside it and a Landing Pad under it before it can fly again. No mission has pads yet: chapter 3 brings them. Try them with `?debugsite=acidalia`, and have supply drops and crew come by ship with `?debugpads`. |
| **Winning** | Each mission has its own objectives: reach a sol, earn credits, grow the crew, store water, or bring radiation down. Every mission is lost if any crew member dies or Watney reaches the career dose limit, and some also end on a blackout or a deadline. |

What isn't here yet: settings beyond turning Watney's tips on and off, sound, keyboard-only play, or touch input. Beyond the intro, the briefings and each building's explanation, Watney's tips are the only tutorial: hints at teachable moments, each shown once a mission. The code is plain browser JavaScript with no build step. The simulation, and the UI's text and campaign rules, have automated tests, which run in CI.

The simulation is deterministic. A seeded generator drives all randomness, the simulation runs on a fixed timestep, and its one trigonometric function is computed from basic arithmetic so every browser rounds it the same way. So the same seed plus the same moves replays the same mission, in any browser. Every player action is a logged command, and a replay is just the seed and that log, with a hash of the state each sol to catch a playback that comes out differently. The seed is shown on the end screen, and `?seed=N` in the URL replays a map in *The Outpost*. The simulation is separate from the UI and runs headless under Node, but its units are abstract. See [`docs/PHYSICS.md`](docs/PHYSICS.md#conventions).

## The science

This isn't an orbital-mechanics game. It's about the other half of living in space: a closed loop of power, water, air and food, with a sun that sets and a sky that doesn't stop radiation. Solar power stops at night and in dust storms. Water comes out of the ground, not from Earth. Radiation needs walls. Every building's info panel explains the real reason it exists.

The numbers are a game economy, not a life-support model. [`docs/PHYSICS.md`](docs/PHYSICS.md) says what the game claims about Mars and what it deliberately makes up. If a claim is wrong, please [report it](https://github.com/astro-game-lab/mars-watneys-outpost-expeditions/issues/new/choose) using the physics discrepancy template.

## Controls

| Input | Action |
| --- | --- |
| Click a dashed tile | Open the build menu for it |
| Click a building | Info, shortage priority, reinforce, clean, demolish; cancel a construction site |
| Right-click / `Esc` | Close the panel, or go back to the outpost from an overlay |
| `Space` | Pause |
| `1` / `2` / `3` | Speed 1× / 2× / 4× (and `4`: 16×, while watching a replay) |
| Drag the map, arrow keys or `W` `A` `S` `D` | Pan a map bigger than the screen; the minimap in the corner shows where you are, and a click on it jumps there |
| `Home` | Back to the outpost |
| 📦 **Order** (missions with ships) | Order supplies, crew or building kits from Earth: one ship, paid in credits. Or a relay satellite: then outposts with nobody there can be switched from anywhere |
| `G` | The world map: Mars, the mission's sites, the night side, and ships in flight. From a ship's panel, *Pick on the map* chooses where to fly |
| `Tab` | The sites panel: every site and outpost, and a click to look at it. A message about a place, or a crew member in the roster, can be clicked to go there too |
| Click a rover, then **Drive…** | Plan a drive: the map previews the path to the tile under the pointer, a click picks it, and **Drive here** sets off. `Esc` leaves drive mode. **Follow** keeps the rover in view |
| Rover panel: **Board** / **Leave**, **To Rover N** / **Bring aboard**, **+50** / **−50**, **Upgrade** | Crew in and out at the dock, or across to a rover parked alongside; load and unload supplies or materials; buy the *Robotic* upgrade. A drive the supplies aboard won't cover asks for a second click |
| Click a Landing Pad with a ship on it | The ship's tanks and hold; **+50** / **−50** load and unload its cargo; **Fuel** / **Stop** run the pump; **Board** / **Leave** crew, **Load** / **Unload** rovers beside the pad; **Fly** to another site |
| Oxygen Plant panel: **Air** / **Propellant** | Where its oxygen goes: the air, or the LOX tanks (in missions with pads) |
| `H` | How to play |
| `M` | Missions |

## Development

### Requirements

A browser, and any static file server. There is no build step and nothing to install. Running the tests needs Node 22 or later.

### Setup

```bash
git clone https://github.com/astro-game-lab/mars-watneys-outpost-expeditions.git
cd mars-watneys-outpost-expeditions
python3 -m http.server 8000     # or: npx serve
```

Then open <http://localhost:8000/>. Opening `index.html` straight from disk mostly works, but browsers restrict `file://` pages, so serve it.
### Common tasks

| Task | Command |
| --- | --- |
| Run locally | `python3 -m http.server 8000` |
| Test | `npm test` |
| Lint | _none yet_ |
| Build | _none — the repository is the site_ |

### Layout

```
index.html        page shell, HUD markup, script order
style.css         HUD and panel styling
favicon.ico       browser-tab icon (16, 32, 48 px)
js/data.js        every balance number, terrain, buildings, events, difficulty, Watney's lines
js/missions.js    the campaign: sites, objectives, briefings, and the intro story
js/sites.js       the real sites: where they are, their terrain, their backgrounds
js/rng.js         the seeded random number generator
js/detmath.js     sine and cosine from basic arithmetic, the same in every browser
js/hexmap.js      odd-r hex grid, neighbours, connectivity
js/fog.js         fog of war: what's been discovered, and the starting area
js/state.js       game state, build / reinforce / demolish rules
js/paths.js       pathfinding for rovers (A* over the hex grid)
js/vehicles.js    rovers: driving, docking and charging
js/events.js      random events and timed effects
js/weather.js     Weather Stations and dust-storm forecasts
js/simulation.js  resource flows, shortages, day/night, radiation, health, win/lose
js/commands.js    act(): every player action, checked, applied and logged; replays and their checkpoints
js/save.js        saving and restoring a mission in progress
js/view.js        map geometry: tile positions, picking, pan limits, chunks
js/render.js      canvas drawing through a panning camera, chunked static layer, minimap, night overlay, crew
js/ui.js          HUD, objectives, build panel, messages
js/panels.js      the sites panel, and switching the view between sites and outposts
js/screens.js     intro, mission select and briefing, end screen and debrief, saved progress and saved game
js/main.js        entry point, fixed-step frame loop, input, seeds
sprites/          building sprites (SVG)
assets/           map backgrounds: assets/sites/ has each site's image, and full-size tiles for some
tests/            Node tests of the simulation and the UI's logic, run headless, and the balance build orders
```

The scripts are classic `<script>` tags that share one global scope. **The order in `index.html` matters.** Tune the game in `js/data.js` and the missions in `js/missions.js`. The rest of the code shouldn't contain balance numbers.

The simulation (`js/data.js` through `js/save.js`) never touches the page. It queues messages for the UI and records the end of a mission in its state, so the tests can run it under Node without a browser.

### Deployment

Deploys are **off** for now. [`.github/workflows/deploy.yml`](.github/workflows/deploy.yml) runs only when started by hand, and GitHub Pages is switched off. When *Expeditions* is ready, it will deploy to <https://astro-game-lab.github.io/mars-watneys-outpost-expeditions/> on every push to `main`. The workflow publishes only the files the game loads, and `media/` once there is one, not the docs.

## Documentation

- [`docs/PHYSICS.md`](docs/PHYSICS.md) — what the simulation claims, and where it's a game.
- [`docs/DESIGN.md`](docs/DESIGN.md) — what the game is and who it's for.
- [`CHANGELOG.md`](CHANGELOG.md) — notable changes, including changes to the model.
- [`CLAUDE.md`](CLAUDE.md) — conventions, for humans and for Claude Code.

## Contributing

Contributions are welcome. Code, playtest feedback, art, balance and bug reports all count. See the org [contributing guide](https://github.com/astro-game-lab/.github/blob/main/CONTRIBUTING.md).

## Fan work notice

*Mars: Watney's Outpost – Expeditions* is an unofficial, non-commercial fan work inspired by *The Martian* by Andy Weir. It isn't affiliated with, endorsed by or sponsored by Andy Weir, his publishers, or the makers of the film. Mark Watney and *The Martian* belong to their respective owners. The licences below cover only the code and art made for this project.

## Licence

Code is [MIT](LICENSE). Game assets are [CC BY 4.0](LICENSE-ASSETS.md). Third-party material and its terms are listed in [`ATTRIBUTIONS.md`](ATTRIBUTIONS.md).
