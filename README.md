# Mars: Watney's Outpost – Expeditions

Explore and settle Mars. A browser game about keeping outposts alive across the Red Planet: power, water, air and radiation, rovers sent out into the fog, and rockets fuelled with methane made on Mars.

*Expeditions* is the sequel to [*Mars: Watney's Outpost*](https://github.com/astro-game-lab/mars-watneys-outpost), and grew out of its code. The original's eight missions are its first chapter, moved onto real places on Mars. Three more chapters add rovers, outposts, landing pads, ships and hops between sites, and a sandbox ties all of it together.

[![Real play at 1×: a ship at Ares Vallis hops to Mawrth Vallis and makes the first landing there, on bare ground.](media/demo.gif)](https://astro-game-lab.github.io/mars-watneys-outpost-expeditions/media/demo.mp4)

## Play

**Play it at <https://astro-game-lab.github.io/mars-watneys-outpost-expeditions/>**, in a desktop browser with a mouse. It's free, and there's nothing to install. The original game is still at <https://astro-game-lab.github.io/mars-watneys-outpost/>.

[▶ Watch the 60-second demo](https://astro-game-lab.github.io/mars-watneys-outpost-expeditions/media/demo.mp4): real play at 1× in six missions across four sites, and the world map. A building goes up at Acidalia, a Nuclear Generator in a Chryse dust storm, a rover drives out into the fog, a crew samples an outcrop at Ares Vallis, a ship hops to Mawrth Vallis and lands on bare ground, and an order from Earth comes down on its pad and wins *Pad*.

## The game

Each mission is set on a real site on Mars: Acidalia Planitia, where *The Martian*'s Ares 3 landed; Ares Vallis, Pathfinder's flood channel; the clays of Oxia Planum and Mawrth Vallis; Chryse and Utopia Planitia, where the Vikings landed; and the buried ice of Arcadia Planitia. A site is a 60 × 40 hex map, several screens across, that you pan around. Only the starting area is known. The rest lies under fog until a crewed rover drives out and looks.

Each site keeps its own local time and sol count, set by its longitude, so two sites can be in day and night at once, or even on different sols. The mission's own sols count at its home site. Each has its own climate, from the Mars Climate Database, and its own radiation, from the air above it.

### The outpost

- **Buildings.** Sixteen of them: Habitats, Water Extractors, Greenhouses, Oxygen Plants, Solar Arrays, Nuclear Generators, Battery Banks, Mines, Science Labs, Radiation Shields and Weather Stations, and later Rovers, Control Centers, Landing Pads, Methane Plants and Propellant Tanks. Each one's panel explains the real reason it exists, behind a *Why?* button.
- **Ground.** Build only on explored ground, onto regolith, rock, ice and high-resource tiles. Impassable tiles block you. Every building connects to its outpost, and nothing may split an outpost in two. Any building can be buried under regolith for shielding.
- **Resources.** Water, food, oxygen, power, materials and credits, and later methane, liquid oxygen (LOX) and samples. They're produced and used at fixed rates. When power or water runs short, buildings are served by priority: *critical*, then *normal*, then *low*. You can change any building's priority, or switch it off.
- **The crew** drink, eat and breathe, and each has their own health and radiation dose. They build, repair micrometeorite damage, clean dust off Solar Arrays and reinforce buildings, one job each at a time. Dose never heals. At the career limit a crew member goes home at once, or, in missions with ships, retires and waits on Mars for a ship to fly them up to the station.
- **The environment.** A sol lasts 120 seconds, with night, morning, midday and evening. Solar output follows the sun and the dust. Habitats, Greenhouses and Labs have a temperature, and their heaters work hardest before dawn. Events come every 40–70 seconds: dust storms (which spread to nearby sites), solar flares, micrometeorites, pump failures, dust devils and supply drops. A Weather Station gives warning of a storm before it hits.

### Rovers and outposts

- **Driving.** A Rover is built like a building, then drives tile to tile on its battery along the shortest path. It charges from an outpost's power when parked beside it, and from its own solar panels anywhere else.
- **Exploring.** Two crew can board it, with enough water, food and oxygen aboard for everyone. With crew aboard it explores: the fog opens within 5 tiles as it drives, and it finds a way round whatever turns up. Out there the crew live off the supplies aboard.
- **Cargo.** Loading and unloading are instant. A docked rover's hold counts as part of its outpost's stores.
- **The *Robotic* upgrade** lets a rover drive, load and unload with nobody aboard, over explored ground only.
- **Founding.** A building beside a crewed rover founds a new outpost, with stores of its own, paid for from the rover's cargo. A building that touches two outposts joins them.
- **Finding things.** Exploring reports ice fields, mineral deposits and points of interest: the Pathfinder and Viking landers pay science credits when a crewed rover reaches them. A parked crewed rover can run a radar survey for ice buried under the regolith. Crew can take samples from outcrops (⛰️), which a Science Lab analyses for credits.
- **Where you can act.** You can look at any site or outpost, but you can act only where crew are, unless a relay satellite is in orbit: then you can switch things at an outpost with nobody there, but not build or repair. Retired crew count the same way: where they're the only ones, you can switch things, but not build or repair. They can still board, leave and drive the rover they're in, over explored ground, so one who retires out on a trip can come home.

### Pads, ships and propellant

- **Pads.** A Control Center guides ships down onto the Landing Pads chained beside it. Only pads and Control Centers may stand next to a pad, because a landing's plume sandblasts whatever is near.
- **Deliveries.** Supply ships, new crew and orders from Earth land on a free pad and stay there. A landed ship's hold counts as its outpost's stores. With no free pad and working Control Center, a delivery holds in orbit for a sol, then goes home.
- **Propellant.** A Methane Plant makes methane and LOX from water and the carbon dioxide in the air. Propellant Tanks keep them cold, and without power they slowly boil off. A pad's pump fills the ship on it.
- **Flights.** A fuelled ship can hop to another site, with crew, cargo and rovers aboard, at the Δv a ballistic hop really takes and the propellant the rocket equation gives for it. A hop that arrives with no working Control Center at its pad lands hard: it loses a quarter of its cargo and needs repairs before it flies again, so a Control Center can't be switched off while a ship is on its way. Or a ship can climb to a station in low Mars orbit, which takes retired crew and samples on to Earth and sends the ship back down to its pad, refuelled.
- **Pioneer landings.** The first ship to a new site lands on bare ground. Its crew build a Control Center beside it and a pad under it before it can fly again.

### The campaign

| Chapter | Missions |
| --- | --- |
| 1, *Surviving* | *First Night* at Acidalia (store power for the night), *Ice Line* at Acidalia (water from the ground), *Thin Air* at Oxia Planum (oxygen from the air), *Dust Season* at Chryse Planitia (nuclear power through the storms), *Long Night* at Utopia Planitia in late winter (heating), *Flare Watch* at Ares Vallis (shielding and dose), *Crew Rotation* at Acidalia (life support for a growing crew), and *The Outpost*, all of it at once on a fresh patch of Acidalia each run |
| 2, *Exploring* | *Field Trip* at Acidalia (take a rover out and come home), *Ice Run* at Acidalia (found an outpost on the ice and haul water home), *Outpost Two* at Ares Vallis (an outpost needs its own life support) and *Supply Line* at Oxia Planum (a robotic rover runs the route) |
| 3, *Flying* | *Pad* at Acidalia (a Landing Pad and an order from Earth), *Fill It Up* at Acidalia (make a ship's propellant), *First Hop* from Acidalia (a pioneer landing at Ares Vallis, and a crew who stay there), *Going Home* at Acidalia (fly a retired crew member up to the station) and *Sample Return* at Ares Vallis, Oxia Planum and Mawrth Vallis (samples from three sites, one reached by a pioneer landing, sold at the station) |
| *Mars Base* | The sandbox: Acidalia and three to five other sites chosen by the seed, one of them far away, with everything unlocked. Keep everyone alive to Sol 8 and earn 4,000 credits, or evacuate everyone to the station |

Each mission opens with a briefing in Watney's voice and ends with a debrief. A loss names its cause and suggests what to try. Watney's tips point things out at the right moment, once a mission, and can be turned off. *Normal*, *Hard* and *Martian* difficulty unlock chapter by chapter, once each chapter's last mission is won.

**Awards.** Every mission ends with a score. A win also earns a medal, Bronze, Silver or Gold, shown on the mission's patch. The score has no upper limit and is bigger on harder missions and harder difficulties; the medal says how well the mission was played, the same on every difficulty, and Gold is reachable on every one. The mission screen shows your best award for each mission and what it scores best for. Awards are kept in the browser, like progress.

**Sharing.** A win's end screen has a share row: X, Facebook, Bluesky and Reddit open that network's own share window with the post written (Facebook takes no text, so the game copies it for you to paste), *Share award…* opens your device's share menu with an image of the award where the browser can share files, and *Copy text* and *Save image* cover everywhere else. You always press *Post* yourself. The game loads nothing from any network, and the link goes to a small page per mission and medal (`share/`) whose preview shows the patch and medal.

### Saving and replays

- **Saving.** Progress is saved in the browser, and so is the mission in progress: when it begins, at the start of each sol, and when you leave the tab. There's one saved mission at a time, cleared when it ends; the mission screen offers to continue it. A save from another version of the game can't be continued, but your progress through the campaign is kept.
- **Replays.** Any finished mission can be watched again from the end screen, at up to 16×, with a timeline to scrub. *Save replay* downloads it as a small file. Load one from the mission screen, or share a link with `?replay=<url>`.
- **Seeds.** The end screen shows the seed. In *The Outpost* and *Mars Base*, `?seed=N` plays the same map again.

## The science

The game is about living on Mars: a closed loop of power, water, air and food, under a sun that sets and a sky that doesn't stop radiation, at real places with real climates. It's also about getting around: rovers limited by their batteries and the supplies aboard, and rockets limited by the propellant they can make.

The numbers are a game economy. A sol lasts two minutes, ships are small and plants work fast. The relationships are claims about Mars:

- solar power stops at night and in dust storms
- water comes out of the ground, and ice yields more than regolith
- radiation needs mass between you and the sky
- the Methane Plant's 4 : 1 ratio of oxygen to methane is the real chemistry
- a hop's Δv and the rocket equation are computed, not invented

Every claim the game makes has a sourced row in [`docs/PHYSICS.md`](docs/PHYSICS.md), next to every place it deliberately departs from reality. If a claim is wrong, please [report it](https://github.com/astro-game-lab/mars-watneys-outpost-expeditions/issues/new/choose) using the physics discrepancy template.

The simulation is deterministic:

- A seeded generator drives all randomness, and the simulation runs on a fixed timestep.
- Its trigonometry and exponentials are computed from basic arithmetic (`js/detmath.js`), so every browser gets the same bits.
- Every player action is a logged command. A replay is the seed and that log, with a hash of the state each sol to catch a playback that comes out differently.

## Controls

| Input | Action |
| --- | --- |
| Click a dashed tile | Open the build menu for it |
| Click a building | Info, shortage priority, reinforce, clean, demolish, rename its outpost; cancel a construction site |
| Right-click / `Esc` | Close the panel, or leave drive mode. `Esc` also closes the order screen and the world map |
| `Space` | Pause |
| `1` / `2` / `3` | Speed 1× / 2× / 4× (and `4`: 16×, while watching a replay) |
| Drag the map, arrow keys or `W` `A` `S` `D` | Pan. The minimap in the corner shows where you are, and a click on it jumps there |
| `Home` | Back to the outpost |
| `Tab` | The sites panel: every site and outpost, with its time, crew and troubles. Click one to look at it. Messages about a place, and crew in the roster, can be clicked to go there |
| `G` | The world map: the mission's sites, the night side, and ships in flight |
| Click a rover, then **Drive…** | Plan a drive: the path to the tile under the pointer is previewed, a click picks it, and **Drive here** sets off. **Follow** keeps the rover in view |
| Rover panel | **Board** / **Leave** crew at a dock, or move them **To Rover N** alongside; **+50** / **−50** cargo; **Survey**; **Sample** an outcrop beside it; **Upgrade** to *Robotic* |
| Click a Landing Pad with a ship on it, or a ship landed on bare ground | The ship's tanks and hold: **+50** / **−50** cargo, **Fuel** / **Stop** the pump, **Board** / **Leave** crew, **Load** / **Unload** a rover beside the pad, and **Fly to…** another site or the station (or **Pick on the map**). A hop to another site switches the view there, to watch it land |
| Oxygen Plant: **Air** / **Propellant** | Send its oxygen to the air or to the LOX tanks |
| Science Lab: **Analyse samples** | Turn sample analysis on or off |
| 📦 **Order** (missions with ships) | Order supplies, crew, building kits or a relay satellite from Earth, paid in credits |
| `H` | Help |
| `M` | Missions |

There's no sound, touch input or keyboard-only play yet. Resource status is shown mainly by colour, and the map has no text alternative.

## Development

### Requirements

A browser and any static file server. There's no build step and nothing to install. Running the tests needs Node 22 or later.

### Setup

```bash
git clone https://github.com/astro-game-lab/mars-watneys-outpost-expeditions.git
cd mars-watneys-outpost-expeditions
python3 -m http.server 8000     # or: npx serve
```

Then open <http://localhost:8000/>. Opening `index.html` straight from disk mostly works, but browsers restrict `file://` pages, so serve it. The Python server lets the browser cache scripts, so hard-reload after editing them.

### Common tasks

| Task | Command |
| --- | --- |
| Run locally | `python3 -m http.server 8000` |
| Test everything | `npm test` (a few minutes, most of it the balance tests) |
| Test one file | `node --test tests/flight.test.mjs` |
| Browser checks (opt-in) | `npm install --no-save playwright-core`, then `CHROME_PATH=/path/to/chrome npm run test:browser`: stale panels and lost clicks, in a real browser |
| Lint | _none yet_ |
| Build | _none: the repository is the site_ |

**Debug flags**, in the URL:

- `?debugsite=<site>` plays any mission at that site, or at several (`?debugsite=acidalia,ares-vallis`), with rovers and pads allowed. A mission with a camp at another site keeps that site too.
- `?debugpads` sends supply drops and crew by ship.
- `?seed=N` sets the seed.

### Layout

```
index.html        page shell, HUD markup, script order
style.css         HUD and panel styling
favicon.ico       browser-tab icon (16, 32, 48 px)
js/data.js        every balance number, terrain, buildings, events, ships, orders, difficulty, Watney's lines
js/missions.js    the campaign: sites, objectives, briefings, and the intro story
js/sites.js       the real sites: where they are, their terrain, climate, radiation and backgrounds
js/rng.js         the seeded random number generator
js/detmath.js     sine, cosine, arcsine and exp from basic arithmetic, the same in every browser
js/hexmap.js      odd-r hex grid, neighbours, connectivity
js/fog.js         fog of war, the starting area, buried ice, discoveries
js/state.js       game state, sites and outposts, the build / reinforce / demolish rules
js/paths.js       pathfinding for rovers (A* over the hex grid)
js/vehicles.js    rovers: driving, crew, cargo, docking, charging, surveys and samples
js/flight.js      ships: pads, deliveries, propellant, hops, pioneer landings, the station, orders, the relay
js/events.js      random events and timed effects, per site
js/weather.js     Weather Stations and dust-storm forecasts
js/simulation.js  resource flows, shortages, local time, heating, radiation, health, win/lose
js/commands.js    act(): every player action, checked, applied and logged; replays and their checkpoints
js/save.js        saving and restoring a mission in progress
js/score.js       a mission's score and medal, from a tracker that watches the simulation
js/view.js        map geometry: tile positions, picking, pan limits, chunks
js/render.js      canvas drawing through a panning camera, chunked map, fog, minimap, ships, crew
js/ui.js          HUD, objectives, build, rover and ship panels, messages, the order screen
js/panels.js      the sites panel, and switching the view between sites and outposts
js/worldmap.js    the world map and picking where to fly
js/awards.js      keeping score in play, the best awards, patches, and the end screen's and mission screen's awards
js/share.js       the end screen's share row: share text, network links, the award image
js/screens.js     intro, mission select and briefing, end screen and debrief, saved progress, replays
js/main.js        entry point, fixed-step frame loop, input, seeds, debug flags
sprites/          building sprites (SVG)
assets/           each site's background and its full-resolution tiles, the world map, and the mission patches
media/            the demo video, its GIF, and the link-preview screenshot
share/            a preview page and image per mission and medal, for shared links
tests/            Node tests of the simulation and the UI's logic, run headless, and the balance build orders
```

The scripts are classic `<script>` tags that share one global scope. **The order in `index.html` matters.** Tune the game in `js/data.js` and the missions in `js/missions.js`. The rest of the code shouldn't contain balance numbers.

The simulation (`js/data.js` through `js/score.js`) never touches the page. It queues messages for the UI and records the end of a mission in its state, so the tests run it under Node without a browser. The balance tests play every mission at every difficulty with a scripted bot: the winning strategy must win, and the strategy the briefing warns against must lose.

### Deployment

Every push to `main` deploys to GitHub Pages through [`.github/workflows/deploy.yml`](.github/workflows/deploy.yml), once the full test suite passes. The workflow publishes only the files the game loads and the `media/` files, not the docs.

## Documentation

- [`docs/PHYSICS.md`](docs/PHYSICS.md): what the simulation claims, and where it's a game.
- [`docs/DESIGN.md`](docs/DESIGN.md): what the game is, how it plays, and the decisions behind it.
- [`CHANGELOG.md`](CHANGELOG.md): notable changes, including changes to the model.
- [`CLAUDE.md`](CLAUDE.md): conventions, for humans and for Claude Code.

## Contributing

Contributions are welcome: code, playtest feedback, art, balance and bug reports. See the org [contributing guide](https://github.com/astro-game-lab/.github/blob/main/CONTRIBUTING.md). A replay file makes a bug report exact.

## Fan work notice

*Mars: Watney's Outpost – Expeditions* is an unofficial, non-commercial fan work inspired by *The Martian* by Andy Weir. It isn't affiliated with, endorsed by or sponsored by Andy Weir, his publishers, or the makers of the film. Mark Watney and *The Martian* belong to their respective owners. The licences below cover only the code and art made for this project.

## Licence

Code is [MIT](LICENSE). Game assets are [CC BY 4.0](LICENSE-ASSETS.md). Third-party material and its terms are listed in [`ATTRIBUTIONS.md`](ATTRIBUTIONS.md).
