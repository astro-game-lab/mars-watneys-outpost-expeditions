# Changelog

All notable changes to Mars: Watney's Outpost – Expeditions are documented here.

The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this
project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

Changes to the simulation model get their own note under **Physics**, with a pointer to
the `docs/PHYSICS.md` revision. Players and contributors need to know when a number
they relied on has moved.

## [Unreleased]

## [0.2.0] - 2026-12-01

### Added

- Awards: every mission ends with a score, and a win earns a Bronze, Silver or Gold medal on
  the mission's own patch. The mission screen shows the best award for each mission.
- Sharing a win: X, Facebook, Bluesky and Reddit share links, the device's share menu with
  an image of the award, *Copy text* and *Save image*. A shared link's preview shows the
  mission's patch and medal (`share/`).

### Fixed

- With the game open in two tabs, a win saved in one is no longer erased when the other
  saves; the mission screen picks up the other tab's wins and medals as they happen.

## [0.1.0] - 2026-11-29

### Added

- A 60-second demo video of real play at 1×, across six missions and four sites, with a
  GIF of its hop for the README and a new link-preview image (`media/`).
- Chapter 3, *Flying*: five missions about ships. *Pad* (a Landing Pad, an order from
  Earth, unloading), *Fill It Up* (making a ship's propellant on Mars), *First Hop* (a
  pioneer landing at Ares Vallis), *Going Home* (flying a retired crew member up to the
  station) and *Sample Return* (samples from three sites, sold at the station). Then *Mars
  Base*, the sandbox: Acidalia and three to five other sites chosen by the seed, one of
  them far, everything unlocked, and evacuation as a way out. Watney has tips for tanks
  boiling off and a retired crew member waiting for a ride, and the debrief names a ship
  stranded on bare ground.
- The communications relay: a relay satellite, ordered from Earth and set up in orbit by
  the station. Once it's there, outposts with nobody at them can be switched from
  anywhere: priorities, an Oxygen Plant's output, a Lab's analysis, the pumps, a ship's
  cargo and its launch. Building, repairs and other crew jobs still need people. It also
  gives every site a short storm warning. Saves from before can't be continued.
- Outcrops and samples. Every site has outcrops (⛰️) to find, most at Mawrth Vallis and
  Oxia Planum. A crewed rover parked beside one takes samples from it, once, and so do
  crew walking out from an outpost beside it (*Take samples* in its panel). Nothing but a
  Mine can be built over an outcrop until it's sampled. Samples
  remember the site they came from; rovers, ships and outposts carry them (*+all* /
  *−all*). A Science Lab with *Analyse samples* switched on (it starts off) analyses its
  outpost's samples and its docked rovers' for credits, and the station buys them for
  Earth's labs, paying more for samples from several sites, rovers in the hold included.
- Orders from Earth (📦 *Order*, in missions with ships): materials, food, water, oxygen, a
  crew member, and kits for a Nuclear Generator or a Rover, paid in credits and sent down
  together in one ship to a free pad. A kit goes into the outpost it lands at, and
  builds its building there without the cost.
- The station in low Mars orbit. A landed ship can fly up to it, paying for the 3.9 km/s
  climb from propellant made on Mars; the station refuels it for the descent, and it
  lands back on its own pad. With ships, a crew member who reaches the career dose limit
  retires, stops work, and goes home only by flying up to the station. In a mission that
  allows it, lifting the whole crew to the station ends the run as an evacuation. Saves
  from before can't be continued.
- Hops between sites. A landed ship takes crew aboard from its pad's outpost (a seat each,
  and supplies in its hold, as a rover) and rovers parked beside its pad, and flies to
  another site's free pad: its *Fly to…* list gives each site's distance, Δv and the
  methane and LOX it takes for the ship and everything aboard, by the rocket equation.
  The first ship to a site with no outpost makes a pioneer landing on its landing zone,
  which reveals the ground round it; its crew found the outpost with a Control Center
  beside the ship, paid from its cargo, and must build a Landing Pad under it before it
  can fly again. A tip notes the change of local time. Saves from before can't be
  continued.
- The world map (`G`, or 🌍 in the sites panel): Mars from MOLA topography, with the
  mission's sites, the night side, and ships flying between sites along their arcs. A
  ship's *Pick on the map* chooses a destination there and shows the hop's cost.
- Propellant. The Methane Plant turns water and power, with carbon dioxide from the air,
  into methane and liquid oxygen at the real reaction's 1 : 4 by mass. Propellant Tanks
  keep them, and boil them off slowly without power; what the tanks can't hold fills the
  holds of rovers docked there, and only then is it lost. An Oxygen Plant can send its
  oxygen to the LOX tanks instead of the air (*Air* / *Propellant*). A landed ship's pad
  pumps propellant into it while *Fuel* is on and the Control Center works, from the tanks
  and then from docked rovers and ships. Methane and LOX show in the HUD once an outpost has any, and
  rovers and ships can carry them. Saves from before can't be continued.
- The Control Center and the Landing Pad, the first part of chapter 3's ships. A pad
  goes next to a Control Center or another pad, so pads chain into fields of any shape;
  only pads and Control Centers may stand next to a pad, because a landing's plume
  sandblasts whatever is near. Pads need flat ground: not rocky, not ice. Rovers can drive
  across a pad. No mission has them yet: try them at any site with `?debugsite=acidalia`.
- Ships and deliveries by pad. With `?debugpads`, NASA's supply drops and new crew come by
  ship: a ship reserves a free pad at an outpost with a working Control Center, and
  lands on it with a plume of dust; one that finds no free pad holds in orbit for a sol,
  then goes home. A landed ship stays on its pad. Its hold counts as the outpost's stores,
  like a docked rover's, and its cargo can be unloaded and loaded from the pad's panel.
  The HUD and the sites panel show ships on their way. The landing zone is marked only on
  sites with no outpost yet. Saves from before can't be continued.
- Chapter 2, *Exploring*: four missions about rovers. *Field Trip* (Acidalia): find an ice
  field out in the fog and bring everyone home. *Ice Run* (a dry corner of Acidalia):
  found an outpost on the ice and haul water home. *Outpost Two* (Ares Vallis): a second
  crewed outpost with its own life support. *Supply Line* (Oxia Planum): a robotic rover
  keeps a mining camp supplied. Each has its own lesson, a warned-against strategy that
  loses, and Watney's tips for rovers. Difficulty tiers now unlock chapter by chapter.
  The mission list is grouped by chapter.
- Surveying for buried ice. Some regolith hides ice: round every ice field, and across
  Arcadia's plains, where radar from orbit has mapped it and it glows faintly through the
  fog. A parked rover with crew aboard can run a radar survey, which finds the ice within
  3 tiles; a Water Extractor on it then works at the ice rate. Saves from before can't be
  continued.
- The sites panel (`Tab`): every site the mission knows, with a thumbnail of what's been
  explored, its local time, crew, share explored, its outposts and what's wrong at each.
  Click a site or an outpost to look at it; each site remembers where you left the view.
  Messages about a place name it once there's more than one, and take you there when
  clicked; so does a crew member in the roster.
- Discoveries: a crewed rover reports the first ice of each ice field and the first rich
  ground of each mineral deposit, with their direction, and finds the Mars Pathfinder,
  Viking 1 and Viking 2 landers out in the fog at their sites. Reaching one pays its
  science credits, once.
- View only: you can look at any site or outpost, but act only where crew are (in the
  outpost, or aboard a rover docked there). The panel says so, and greys out what can't
  be done. Renaming and stopping a rover are always allowed. Saves from before can't be
  continued.
- Outposts out in the field. A building beside a rover with crew aboard founds a new
  outpost there, paid for from the rover's cargo, with stores of its own that start empty,
  so the rover unloads what it needs. It's named after the nearest feature (an *Ice Field
  Outpost*), or numbered, and can be renamed from any of its buildings' panels. A building
  that touches two outposts joins them into one, with their stores added up. Selecting a
  building shows its outpost's stores in the HUD. Saves from before can't be continued.
- Exploring. Up to two crew can board a rover at the outpost, and with crew aboard it
  drives into the fog: the ground within 5 tiles opens up around every tile it enters,
  and when that shows its way blocked it finds another, or gets as close as it can and
  says so. The path preview is dashed over fog and marked as an estimate. Supplies and
  materials are loaded and unloaded at the outpost, a crew job that takes longer the
  heavier the load; cargo is weighed in proportion to what a crew member really uses in a
  day (NASA's Life Support Baseline Values). Out there, the crew live off what's aboard,
  shielded a little by the cabin, which the battery keeps warm. The panel warns when a
  drive's supplies won't stretch, and a flat battery leaves the crew in the cold. Saves
  from before can't be continued.
- Rovers. A Rover is built like any building and, once finished, drives: select it, choose
  *Drive…*, and the map previews the shortest path to wherever the pointer is, with its
  tiles, time and charge. Click to pick a destination, then *Drive here*. It goes round
  rock, buildings and other rovers, spends charge on every tile, and recharges from the
  outpost's power when parked beside it (with a shortage priority, like a building) or
  from its own solar panels anywhere else. *Follow* keeps it in view, and the minimap
  shows it. No mission has one yet: chapter 2 brings them, and `?debugsite=acidalia`
  lets you try one. Saves from before can't be continued.
- The Weather Station, a cheap building that warns of dust storms. A working one shows a
  forecast in the HUD shortly before a storm reaches its site, and stations at other sites
  within storm reach add to the warning. Watney suggests topping up the batteries. The
  forecast reads only what's already scheduled, so it never changes what happens.
- The starting point: the code, tests, docs and art of
  [Mars: Watney's Outpost](https://github.com/astro-game-lab/mars-watneys-outpost) 0.1.0
  (commit `56b58d9`), with a fresh history. Its changelog records how that game was built.
- Hard landings. A hop that arrives with no working Control Center at its pad still lands,
  but hard: it loses a quarter of each store in its hold, and needs 30 s of repairs, done
  by crew at the outpost after any buildings' repairs, before it can fly again. While a
  ship is on its way to an outpost's pad, that outpost's only working Control Center
  can't be switched off or demolished.

### Changed

- Ships and rovers are drawn over the outlines of the selected and hovered tiles, so a
  ship, taller than a tile, is no longer crossed by the outline of the tile behind it.
  They're still shaded for night and dust as before.
- A hop to another site switches the view to where the ship is going as it lifts off, so
  its pad (or the landing zone) blinks while it's in the air and it comes down on screen.
  A flight to the station leaves the view where it is.
- Chapter 3's three quick missions ask for more. *Pad*: 600 materials and a new crew
  member, more than the starting credits buy. *First Hop*: the crew stay at Ares Vallis,
  living off the ship's hold until Sol 3. *Sample Return*: samples from three sites,
  Mawrth Vallis by a pioneer landing, before Sol 6.
- The HUD names the outpost or rover it's showing on a line of its own, under the site.
- The intro's controls list rovers, ships, panning, the sites panel and the world map.
- Dashed build outlines and tile edges have a dark underlay, so they show on busy ground.
- Closing a replay of the mission just won opens the next one on the mission screen.
- The order screen warns when there's no Landing Pad ready for the ship to land on.
- The README describes *Expeditions* as it is: the sites, rovers, outposts, ships and
  propellant, the four chapters, saving and replays, every control, and the debug flags.
- `docs/PHYSICS.md` is swept for release. Status and Conventions cover the game mass unit,
  the real quantities, Mars Coordinated Time, the deterministic maths and every
  simulation file. *What is modelled* covers pads, deliveries, propellant, ships, hops,
  pioneer landings, the station, orders, the relay and samples. New departures cover a
  free descent from orbit and other flight shortcuts. The Validation table names every
  test file. The claims table drops its step numbers and an orphaned relay row, and marks
  game texts that still need a source as **To source**.
- The HUD's *How to play* button is now *Help*, and its buttons (Help, Missions, Sites
  and Order) sit in two columns of equal width.
- Tiles and buildings are drawn at the original game's size again: the size *Mars:
  Watney's Outpost* fits its 11 × 8 map to the window (about 69 px a hex at 1920 × 1080,
  where it had been a fixed 34). A site keeps all its tiles, so there's more to pan. Building
  sprites are sharp: they're rasterised from their SVGs at the size they're shown, and the
  map is placed on whole screen pixels, so nothing is scaled or blurred on the way.
- Every site has a full-resolution background: 6800 × 4478 px of ground in its own
  character (Acidalia's calm plain of pitted mounds, Ares Vallis's boulder-strewn flood
  plain, the clays of Oxia Planum and Mawrth Vallis, Utopia's rocky polygons, Arcadia's
  smooth icy plain, and the original game's ground for Chryse), as sharp as the original
  game's background, loaded in tiles as you pan. They're textures, not the real sites'
  layouts.
- The fog over unexplored ground is a light veil instead of a dark shade: a dark grey at
  10% opacity, so the orbital image shows through almost as it is.
- Loading and unloading a rover are instant. The loading queue and *Cancel loading* are
  gone, and so is the tip about cargo waiting for crew.
- A rover starts crew-operated: it drives only with crew aboard, and loads and unloads only
  with someone aboard or at the outpost. Its *Robotic upgrade* (40 materials, 100 credits,
  in its panel at a dock) lets it drive, load and unload with nobody there. *Supply Line*'s
  tips say so.
- Everything a docked rover carries counts as its outpost's, materials included:
  buildings, reinforcing and the crew draw on the hold once the outpost's own stores run
  out. Drive out with materials, park, and build an outpost straight out of the hold.
- A rover docked at an outpost shares its water, food and oxygen with it: once the
  outpost's own run out, its crew and buildings draw on the rover's cargo. The HUD shows
  what's aboard beside the outpost's stock. So a crew member who steps out to found an
  outpost breathes, drinks and eats from the rover until the stores are unloaded.
- Building where nobody is outside, beside a rover with crew aboard, steps one of them
  out to build it; they stay at the outpost afterwards.
- While choosing where to drive, explored tiles the rover can't drive onto (rock,
  impassable ground, buildings, other rovers) are tinted red.
- A rover's hold is twice as big, 2 000 instead of 1 000, and the rover panel loads and
  unloads 50 at a time instead of 25.
- A selected building's or rover's science note is hidden behind a *Why?* button, as in
  the build list, instead of always showing at the foot of its panel.
- Crew can move between two rovers parked side by side, anywhere on a site: *To Rover N*
  in the rover panel, or *Bring aboard* from the other rover's. The rover they move to
  needs a free seat, room for it in the hold, and 20 s of supplies for everyone then
  aboard, as boarding does. With more than one rover, each panel is titled *Rover N*.
- Crew can't board a rover until it carries at least 20 s of water, food and oxygen for
  everyone who'd be aboard; the refusal says what to load. When a parked rover's water,
  food or oxygen runs out beside an outpost, the crew aboard step out onto the outpost's
  stores. Out on their own, they still can't.
- The rover panel says how long the supplies aboard last one crew member, in minutes and
  seconds, and which runs out first, and each water, food and oxygen row shows its own
  time. The *Board*, *Leave* and *+25*/*−25* buttons are right-aligned, with 2 px between
  rows and 1 px between *+25* and *−25*. The cargo rows show only what's in the hold, no longer
  the outpost's stock beside it.
- The Missions dialog no longer scrolls as a whole: the list of missions scrolls on its
  own, with the difficulty settings and the buttons below it kept in place at the bottom
  left, and the briefing scrolls beside it with *Begin mission* kept in sight at its foot.
  A briefing opens at its top. On a narrow screen, the dialog scrolls as one, as before.
- Each random event's kind is now decided when its time is set, not when it arrives,
  so a weather forecast can see what's coming without changing it. This reorders the
  generator's draws, so every mission's events come out differently from before. Three
  missions were retuned to keep their contracts: *Long Night* starts with one supply
  drop's worth more (50 materials and 100 credits), since its Nuclear Generator had
  waited on a lucky early drop; *Ice Line* and *Crew Rotation* have new seeds (2238 and
  5502). Saves from before can't be continued.
- Each site is 60 × 40 tiles, about 3.0 × 1.75 km (was 96 × 64): still several screens to
  pan, without being a slog to cross.
- Acidalia, Ares Vallis and Arcadia have new backgrounds: AI-generated artwork in the style of
  the original map's, laid out after each site's real terrain, in place of blurred orbital
  imagery. The other sites follow.
- Each site's background now runs on past the edge of the map, under the fog, so panning
  to the edge shows ground right up to the window's edge instead of a plain margin.
- Chapter 1: the eight missions moved to real places on Mars, each played inside its
  starting area with the fog all around. *First Night*, *Ice Line*, *Crew Rotation* and
  *The Outpost* are at Acidalia Planitia, *Thin Air* at Oxia Planum, *Dust Season* at
  Chryse Planitia, *Long Night* at Utopia Planitia in late winter, and *Flare Watch* at
  Ares Vallis. The mission screen and the HUD name the site, and the briefings name
  the place. Some missions were retuned for their new ground: *Ice Line* banks 2,150
  water from 200 (was 2,000 from 260), *Thin Air* starts with 50 more materials and 100
  more credits, and *Flare Watch* has a new seed.
- Selection, hover, game speed and pause belong to the interface now, not to the
  simulation's state. Nothing changes for the player.
- The map is now a site, and the base on it an outpost with its own stores, flows
  and list of buildings. Credits are one purse, shared by every outpost. Each mission
  still has one site and one outpost, and played exactly as before: a trace test,
  since retired, proved it. This is the groundwork for bigger maps and more than one outpost.
- Fog of war at the sites: only discovered ground shows and can be built on. A mission
  starts with an irregular patch discovered round its outpost, about 10 tiles across, and
  the rest of the site, and every other site, under fog. A site's landing zone is marked
  through it. Today's missions, on their own maps, have no fog.
- Each site keeps its own time, by its longitude, its own climate and its own radiation, from
  the Mars Climate Database and a published model of how the air above a site shields it.
  Events happen at a site: a dust storm can blow on to nearby sites, while solar flares and
  a rare global dust storm cover the planet. Today's missions play as before.
- Seven real places on Mars, ready for the missions to move to: Acidalia Planitia (where Ares
  3 landed in *The Martian*), Ares Vallis, Oxia Planum, Mawrth Vallis, Chryse Planitia,
  Utopia Planitia and Arcadia Planitia. Each sits at its real coordinates and elevation, with
  sources, and has a background cut from orbital imagery (the Murray Lab's CTX mosaic). Its
  terrain is generated from the mission's seed. Try one with `?debugsite=chryse` and the
  like.
- The map is drawn at a fixed tile size, with no zoom, and a map bigger than the screen
  pans: drag it, or use the arrow keys or WASD, and `Home` comes back to the outpost. A
  minimap shows the whole site. Today's missions still fit the screen, so nothing pans
  yet, but their tiles are now the same size on every screen: smaller than before on a
  large one. `?debugsite=big` tries it at Acidalia, a 96 × 64 site.
- Replays: watch a finished mission again from the end screen, at up to 16× speed, with a
  timeline to jump around. Save it as a small file, and load it in any browser from the
  mission screen, or from a `?replay=<url>` link. A replay that comes out differently,
  say from another version of the game, says so.
- A mission in progress is saved in the browser: when it begins, as each sol starts, and
  when you leave the tab. The mission screen offers to continue it, exactly where it was.
  Winning or losing clears the save. A save from an older version says so, and starting
  a mission replaces it.
- Every player action is now a command, checked, applied and logged in one place
  (`js/commands.js`), from the panel and the test bot alike. That log is what saves and
  replays will be built on. Nothing changes for the player, except that a refused action
  now says why in the message log.
- The outside-temperature curve uses a cosine built from basic arithmetic
  (`js/detmath.js`), so a seed plays out bit for bit the same in every browser.
  JavaScript's own `Math.cos` may round differently from one engine to another.
  Temperatures move by at most 3e-15 K, and no mission's outcome changes.
- Each crew member now lives at an outpost. They work, eat, drink, breathe and sleep
  there, and an empty store harms only the crew who draw on it. With one outpost,
  nothing changes. The crew roster names each member's outpost once there's more than one.
- The title is *Mars: Watney's Outpost – Expeditions*. Its site will be
  <https://astro-game-lab.github.io/mars-watneys-outpost-expeditions/>, but deploys are
  off until the game is ready to publish: the deploy workflow runs only by hand.
- Campaign progress is saved under a new browser-storage key, so this game and the
  original keep separate progress in the same browser.
- Each site shows its own sol, counted from its own local midnight, on the clock and in
  the sites panel: a site west of home can still be on the sol before. The mission's
  sols, deadlines and arrivals still count at home.
- The crew roster gives each member's site after their outpost: "Home (Ares Vallis)".
- When every flight a ship could make is refused for the same reason, the ship panel says
  it once, under the list.

### Fixed

- A crewed rover setting off from the edge of the explored ground could stop at once with
  "Something's in the rover's way": setting off lifts the fog around it, and when that
  showed boulders on its very first step, it gave up instead of going round. It now plans
  again before moving, as it does after every reveal on the way.
- The crew figures walked about on whatever site was in view: switching to a site with
  no outpost of its own showed the last outpost's crew there. Each figure now knows its
  crew member's site and outpost, and only crew at an outpost on the site in view are
  drawn, all of that site's outposts included.
- `?debugsite` crashed on load when the last mission played had a camp at a site the
  list left out (*Sample Return*'s at Oxia Planum), and the game never started. The
  flag now keeps the camp's site.
- A micrometeorite striking a site whose only outpost had nothing finished yet (a
  Control Center going up after a pioneer landing) crashed the game. It now misses.
- A starting outpost or camp listing more than seven buildings silently lost the rest:
  *Sample Return*'s Science Lab and second Propellant Tank never appeared, and *Going
  Home*'s list named three buildings it never had. Every listed building is placed now,
  on a second ring round the first; *Going Home* lists the seven it has always had.
- The sites panel called a site with a ship and its crew on the ground "Not yet reached"
  after a pioneer landing, and counted none of its crew.
- The intro opened scrolled down, hiding its title, on a window shorter than the screen.
- Pressing Space (pause) as a mission ended restarted it at once: the end screen focused
  *Retry*. The dialog takes focus now, and Tab reaches its buttons.
- Messages about a place said "Show me" but couldn't be clicked: the click went through
  to the map. They take the click now, and go to the place.
- A ship holding in orbit said "no free pad" even when a pad was free and its Control
  Center had no power. The HUD gives the real reason: no Landing Pad, no free pad, or no
  working Control Center.
- Clicking the setting already chosen on a Lab's *Analyse samples* or an Oxygen Plant's
  *Air / Propellant* got a red "Already off" from Watney. It does nothing now.
- On the world map, a site's label could cover another site's marker.
- Watney opened every mission with "I'm alone on Mars", even with a crew; *Field Trip*'s
  tip still called loading a crew job; and the order screen and *Pad*'s tip said a ship
  lands "about a minute" after an order.
- *Going Home*'s briefing and tips named Okafor, but the crew member who starts retired
  is Lindqvist. They now name Lindqvist.
- The crew roster kept a retired crew member until their ship reached the station. It
  now drops them as soon as the ship lifts off.
- The mission screen listed buildings a mission doesn't offer: the Rover in chapter 1, and
  the Control Center, Landing Pad, Methane Plant and Propellant Tank everywhere. It now
  lists what the build menu offers in play.
- The HUD stayed on the outpost a selected rover had left, through the drive and after it
  docked somewhere else, until a building was clicked. While the selected rover is docked
  nowhere, the HUD now shows its own stores, charge, crew aboard and exposure; once it
  docks, the outpost it docked at, with its cargo.
- Clicks on the rover panel's *Board*, *Leave*, transfer and *+25*/*−25* buttons were
  sometimes lost: the panel's live parts were rebuilt many times a second, replacing the
  button between the press and the release. They're now updated in place.
- A rover's panel stayed view-only, with its buttons greyed, after the rover came back to
  crew: the banner is now cleared as soon as someone's there to act.
- The rover panel's *Follow* box now shows whether the view is following, including after
  panning by hand ends it.
- *Supply Line*'s home outpost ran out of power every evening before the player did
  anything. It now starts with one Habitat (beds for its two crew), one Water Extractor,
  three Solar Arrays and two Battery Banks, and stays lit through the night.
- On systems whose default font draws ⚡ in one colour, Linux with DejaVu among them, a
  building short of power showed an empty red circle. Emoji on the map now come from a
  colour emoji font.
- *Supply Line*'s delivery count went up every time a robotic rover carried the same
  cargo back and forth between two outposts. Taking delivered cargo away again now takes
  it off the count, so it counts once.
- From playtesting every mission, at every difficulty: two rovers sent to the same tile
  could end up parked on it together; a rover with only retired crew aboard could start
  a survey or sampling that never progressed; an outpost's sampling was lost when it
  merged into another; `Home` on a site with no outpost moved the view to the wrong map;
  *+50* couldn't load the last of a hold or of an outpost's stock, and *−50* couldn't fill
  the last of the propellant tanks; shortcuts stopped working while the replay timeline
  had focus; resizing the window moved each site's view and lost the crew figures; and
  the message log could cover the bottom of the building and sites panels. Messages
  about fog, pads, ships on bare ground, drives and surveys now say what's really in the
  way.

### Physics

- Every claim the game makes to the player now has a source in `docs/PHYSICS.md`. Three
  texts changed to say only what their sources support: regolith reinforcement brings
  the dose down to safe levels under one to two metres (it said a couple of metres "blocks
  a large share"); liquid hydrogen is kept below *about* −253 °C; and *Long Night*'s
  lesson no longer says heating is "a big share of an outpost's power".
- *Long Night*'s temperatures come from the Mars Climate Database for Utopia Planitia in
  late northern winter (Ls 330°): 159.1 K before dawn and 182.8 K mid-afternoon. They
  replace 160–205 K, whose daytime high was a balance value (`docs/PHYSICS.md` § Sites).
  Every other mission now plays in its site's own climate.

### Removed

- The trace test. It pinned every mission's states to hashes recorded on the starting
  code, and guarded the refactors until the missions moved to their sites, which
  changed every trace on purpose. The determinism, save and replay tests carry on.
- The original game's demo video, GIF and link-preview image, which showed version 1.
  *Expeditions* has its own (see Added).

[Unreleased]: https://github.com/astro-game-lab/mars-watneys-outpost-expeditions/compare/v0.2.0...HEAD
[0.2.0]: https://github.com/astro-game-lab/mars-watneys-outpost-expeditions/compare/v0.1.0...v0.2.0
[0.1.0]: https://github.com/astro-game-lab/mars-watneys-outpost-expeditions/releases/tag/v0.1.0
