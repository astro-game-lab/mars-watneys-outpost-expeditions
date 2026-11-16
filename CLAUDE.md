# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this is

**Mars: Watney's Outpost – Expeditions** — Explore and settle Mars. The sequel to [*Mars: Watney's Outpost*](https://github.com/astro-game-lab/mars-watneys-outpost): big fogged sites, rovers, outposts with their own stores, landing pads, methane propellant and rocket hops between sites.

An [astro-game-lab](https://github.com/astro-game-lab) game, and an unofficial fan work inspired by *The Martian*. Its science is life support on the Martian surface, and in later stages ISRU propellant and the rocket equation.

**Status: starting point.** This repo began as a copy of `mars-watneys-outpost` 0.1.0 (commit `56b58d9`), with a fresh history. Its eight-mission campaign now plays on real sites as chapter 1 (step 12): each mission in its starting area, with the fog around it, eleven buildings and six events. No build step. The simulation runs headless under Node, with tests and CI. `README.md` describes what exists and is kept honest. Trust it over assumptions.

**The plan.** *Expeditions* is built in stages from a plan kept outside the repo, in `files/projects/mars-watneys-outpost-expeditions/` in the workspace. Its decisions (D1–D13) are made. Read it before starting a stage, and don't re-open its decisions without asking. The original repo is finished: it gets fixes only, and a fix that applies to both is made in each separately.

## The documents

| Document | What it is | When it binds you |
| --- | --- | --- |
| [`docs/PHYSICS.md`](docs/PHYSICS.md) | What the model claims, every gameplay departure, the scientific claims in the building texts and their sources, and where the repo deviates from org conventions | **Any change to a rate, rule, event or `why` text updates it in the same commit.** A new departure gets a row. A new claim to the player gets a row with a source, and the source's link goes in § Sources. |
| [`docs/DESIGN.md`](docs/DESIGN.md) | What the game is, the loop, the campaign and scope | Game-design and UI work |
| [`ATTRIBUTIONS.md`](ATTRIBUTIONS.md) | Provenance of every third-party asset and the *Martian* material | Adding any asset, image or borrowed code |

## Architecture

Plain browser JavaScript. Classic `<script>` tags in `index.html` share **one global scope**, and **load order matters**: `data → missions → sites → rng → detmath → hexmap → fog → state → events → weather → simulation → commands → save → view → render → ui → screens → main`. A function defined in a later file can be called from an earlier one only at runtime, not at load time.

| File | Owns |
| --- | --- |
| `js/data.js` | Every balance number and shared content: terrain, buildings, `why` texts, event defaults, difficulty tiers, `SIM_STEP`, Watney's lines and tips (`TIPS`). **Tune here, nowhere else** (missions aside). |
| `js/missions.js` | The campaign and the intro story. Each mission overrides the defaults in `data.js`. Its header comment documents every field. Briefing text makes claims to the player, so it's bound by `docs/PHYSICS.md` like the `why` texts. |
| `js/sites.js` | `SITES`: the seven real sites, with sourced coordinates and MOLA elevations (`docs/PHYSICS.md` § Sites; a test checks each has a row), terrain weights, features, start, landing zone and background. `generateSite(key, missionSeed)` builds a site in layers from its own seed (`siteSeed()`): base terrain, feature clumps, then the start and landing zone cleared. `siteDistanceKm()` (haversine, with `detmath`). Each site's `climate` and `pressure_pa` come from the Mars Climate Database; `climateOf()` and `siteRadiation()` (Guo et al.'s dose-pressure fit, relative to Gale) read them. A mission lists its `sites`, and can shape its home site (`terrain`, `features`, a ridge's `dir`, `startArea`, and `climate` for another season); every campaign mission has one. Without `sites`, a mission plays on an 11 × 8 "home" map, which tests still use as a plain world. A tile is about 50 m (`SITE_TILE_M`, provisional). |
| `js/rng.js` | The seeded generator (mulberry32). `rand()` is the simulation's only source of randomness. |
| `js/detmath.js` | `detSin()` and `detCos()`: sine and cosine from + − × ÷ alone (fdlibm's reduction and polynomials), so every engine gives the same bits. The simulation uses these, never `Math.sin`, `Math.cos` or another transcendental. Add a function here when a step first needs one, with tests that pin its outputs. |
| `js/hexmap.js` | Odd-r offset hex grid on a site: terrain from a seed or a handmade map, `tileAt(site, …)`, `neighbors(site, t)`, connectivity within an outpost. Tile identity: `{ site, index }` (`tileId()`, `tileOf()`, `sameTile()`). |
| `js/fog.js` | Fog of war (D12): `site.fog`, one number per tile (0 fogged, 1 discovered; step 18 adds 2), a plain array a save stores as one digit a tile. `reveal()`, `revealStartArea()` (an irregular oval of 77–85 tiles, from its own generator so it never touches terrain), `revealLanding()` (step 22), `isDiscovered()`, `exploredShare()`. Only a start, a crewed rover or a landing lifts fog. `canPlaceOn()` needs discovered ground. The renderer draws fog as one cached mask per site, and never shows a fogged tile's terrain (panel, hover, minimap). |
| `js/state.js` | The single `state` object, built by `createState(mission, seed, difficulty)`. **Sites and outposts:** `state.sites[]` holds the maps (`{ id, cols, rows, tiles }`) and `state.outposts[]` the bases on them. An outpost has its own stores (`resources`), flows (`rates`, `powerCapacity`, `crewCapacity`, `efficiency`, `waterFactor`, `supply`) and `tiles`, the sorted indices of its buildings, kept in step by `build()`, `demolish()` and `cancel()`. Read buildings through `buildings(outpost)`, never by scanning a site. Credits are global: `state.credits`. `stock()`, `spend()` and `addStock()` handle both. `homeOutpost()` is the one supply drops, landings and the mission's stores are about. Actions and blockers take the site first: `build(site, type, t)`. Build, reinforce, demolish and shortage-priority rules, each paired with a `*Blocker()` function that returns the reason it's refused, or `null`. `emit()` and `emitLine()`, which queue messages on `state.outbox`. The crew list (`addCrewMember(outpost, name)`, `removeCrewMember()`, `maxHealth()`): `state.crew` is its length and changes only through those two. Each member has a `location` (`{ kind: "outpost", outpost: id }`), and `crewAt(outpost)` lists who's there: they take its jobs, eat from its stores, sleep in its Habitats, and count towards its Labs and beds. Jobs: `startJob()`, `offline()`, `cancel()`. |
| `js/events.js` | Random and scripted events, and timed effects, per site: each effect is tagged with its site, or none when planet-wide (`hasEffect(site, kind)`); each site with an outpost has its own timer (`site.nextEventIn`), the home site's drawing every kind and the others only local ones; dust storms spread to nearby sites (`state.spreading`). A timer draws its next event's kind when it's set (`scheduleEvent()`, `site.nextEvent`), so what's coming is known without drawing. |
| `js/weather.js` | Weather Stations: `forecastLead(site)` (game seconds: from a working station there, plus one for each station at a site within storm reach, capped) and `forecast(site)`, the seconds until the next dust storm reaches the site when that's within the lead, or `null`. It reads the scheduled events and draws nothing, so a forecast can't change the run (`tests/weather.test.mjs` checks this). The HUD shows it, and a tip uses it. |
| `js/simulation.js` | Per outpost: `computeFlows(outpost)` (shortage resolution by priority tier, through `allocate()`), `refreshFlows(outpost)`, building temperature (`outsideTempK()`, `heatingDemand()`, `updateTemperatures()`, `assignBeds()`), crew work (`pendingJobs()`, `updateWork()`), `crewNeed(outpost, k)`. **Time:** the clock is mean time at the prime meridian; `localSolTime(site)` runs ahead by the site's longitude, and everything about daylight and temperature reads it; `state.sol` counts at `homeSite()`. Radiation is per outpost (`outpost.radiation`). `updateGame()` (one fixed `SIM_STEP`): events, then each local phase over the outposts in index order (dust, work, flows, temperatures, stores), then the global ones (credits, radiation, then harm and beds per outpost, applied to each member where they are). Objectives, and `checkEnd()`, which sets `state.over` and `state.endCause` |
| `js/commands.js` | The command layer. **Every player action goes through `act(command)`**: plain data that names its tile by site and tile index (`{ kind: "build", site, tile, type }`). `act()` runs the action's blocker, applies it, recomputes that outpost's flows, and logs it in `state.log` with its tick, or returns the refusal reason and changes nothing. `COMMANDS` lists the kinds; a new player action gets a kind here, never a direct call from the UI. `tests/commands.test.mjs` checks that the UI files call no function that changes the simulation. Blockers get outside data from replay files, so they check names with `Object.hasOwn()`. **Replays:** `stateHash()` (FNV-1a over `canonicalJson()`, leaving out `outbox`, `log` and `checkpoints`) is recorded by `updateGame()` into `state.checkpoints` at the start, each sol and the end. `replayOf()`, `readReplay()`, and playback (`startPlayback()`, `stepPlayback()`, `seekPlayback()`), which compares checkpoints and stops on a mismatch; `act()` refuses the player's commands while one plays. |
| `js/save.js` | `serialize(state, ui)` and `restore(json)`: a mission in progress as a small JSON string, and back, exactly. What the mission sets (`missionConfig()`) is rebuilt, not saved; flows are saved as they are. A save in another `SAVE_FORMAT` is refused with a `SaveError`, never migrated, until release: **any change to the shape of `state` bumps `SAVE_FORMAT`**, and `tests/save.test.mjs` must still pass. |
| `js/view.js` | Map geometry for drawing, pure and tested (`tests/view.test.mjs`): `hexCenter()`, `hexAt()`, `mapSize()`, pan limits (`clampCamera()`: a map that fits is centred and can't pan), and which 16 × 16 chunks and tiles are in view. |
| `js/render.js` | Canvas 2-D at a fixed `HEX_SIZE` (no zoom), through a camera (`view.x`, `view.y`, `view.area`): `tileCenter()` is on screen, `tileMapCenter()` on the map. `panTo()`, `panBy()`, `recentre()`. The terrain, sprites and outlines are cached in 16 × 16-tile chunks, each with its own `chunkSignature()` (which includes each tile's expansion outline, since that depends on neighbours in other chunks); only chunks in view are drawn, and about twice that many are kept. The background is its own layer: a site's image runs `SITE_BAND_M` past the map's edge, under the same fog, so panning to the limit shows ground to the window's edge. The minimap shows when the map can pan. Construction sites are drawn faint, with a 🔨 status marker ringed by their progress. The crew figures are cosmetic, but walk to their member's job. |
| `js/ui.js` | The `ui` object: what the player is looking at and how fast time runs (`ui.selected`, `ui.hovered`, `ui.speed`, `ui.paused`). It sits outside `state` because none of it changes the simulation, and `newGame()` resets it. `focusSite()` and `focusOutpost()` name the site and outpost on screen; the renderer, HUD and tips read those. HUD and objectives, build panel, message log. `drainOutbox()` shows the simulation's queued messages. `checkTips()` shows Watney's tips: it only reads the state, so it can't affect determinism (`tests/tips.test.mjs` checks this). |
| `js/screens.js` | Intro, mission select and briefing, end screen and debrief, saved progress in `localStorage`. The saved game (`mwoe-save-v1`): written when a mission begins, at each sol (`autosave()`) and when the tab is hidden, cleared when it ends; the mission screen offers to continue it. Replays on screen (`watchReplay()`, the replay bar, `downloadReplay()`): a replay never touches progress or the saved game. The simulation doesn't run while one is open. |
| `js/main.js` | `newGame()` and `continueGame()`, `?replay=<url>`, `?debugsite=<site>[,<site>…]` (every mission at sites from `js/sites.js`, the first home; `big` means Acidalia), seeds, map input (a press that moves more than 5 px pans; otherwise it's a click), pan keys, the 30 fps frame loop with its fixed-step accumulator, input. Each frame it drains the outbox and shows the end screen once `state.over` is set. |
| `tests/` | Node tests of the simulation. `load-sim.mjs` runs the thirteen simulation files in an empty `node:vm` context. `load-ui.mjs` adds `js/ui.js` and `js/screens.js` over a stand-in DOM, for the UI's text and rules (debriefs, progress, unlocks, the saved game); its `run(code)` runs code in that page. `bot.mjs`'s `play()` can `resume` from a save. `replay.test.mjs` plays every mission back from its log. `bot.mjs` plays a mission from a build order, issuing commands through `act()` as the UI does. `strategies.mjs` holds each mission's winning and warned-against build orders. `helpers.mjs` has `home(sim)` (the home `{ site, outpost }`), `stores(sim)` (its stores plus credits, as a plain object), `buildNow()`, which skips construction for tests about a working building, and `addOutpost()` and `moveTo()`, which build a second outpost and move crew by hand for tests about several outposts. |

The `*Blocker()` pattern is how the UI explains a refusal. Keep it: any new action that can be refused gets a blocker that returns a player-facing reason.

## Where this departs from the org conventions

The org's rules assume a deterministic, SI-unit physics core. `docs/PHYSICS.md` § Conventions lists where this repo stands. In short:

- **Deterministic.** All simulation randomness goes through `rand()` / `state.rng`, and `updateGame()` advances a fixed `SIM_STEP`. Keep it that way: never call `Math.random` or read the clock in simulation code, and never pass a frame delta into it. Transcendentals (`Math.sin`, `Math.cos`, `Math.exp`, `Math.pow`, `**` and the rest) round differently between engines, so simulation code calls `js/detmath.js` instead; the purity test enforces it. Cosmetic randomness gets its own generator, like `crewRng` in `js/render.js`.
- **Separated.** The simulation files (`data` through `simulation` in load order) have no DOM access and make no UI calls. Messages go through `emit()`/`emitLine()` onto `state.outbox`, and a mission ends by setting `state.over`. `tests/purity.test.mjs` enforces this, and the test loader fails if a simulation file touches anything outside its context.
- **Abstract units.** Resources are balance units, not SI.

Don't add to these gaps. If a task touches these areas, ask whether to fix the underlying issue first rather than building on it.

## The honesty rule

The numbers are a game economy. The **relationships** are claims about Mars. When asked to make something "feel better", change a balance value in `js/data.js` (or a mission in `js/missions.js`) and update the departures table. Never make a `why` text or briefing claim something that isn't true. If a mechanic contradicts reality, say so in `docs/PHYSICS.md`.

## Running and checking

```bash
python3 -m http.server 8000    # then open http://localhost:8000/
```

```bash
npm test                       # Node 22 or later; nothing to install
```

The suite takes about a minute, most of it the balance tests, which play every mission at every difficulty. For a quick run, pick files: `node --test tests/shortages.test.mjs`. CI runs the full suite on every pull request and push to `main`, and `deploy.yml` runs it before publishing, so a failing test blocks a deploy. There's no lint.

Tests don't cover drawing, input or the frame loop, so also verify changes by playing through in a browser. The Playwright MCP server works well for this. Check the browser console for errors, because a broken global or a script-order mistake fails silently until it's called. `python3 -m http.server` lets the browser cache scripts, so after editing JS, hard-reload or use a no-cache server, or you'll test stale code.

**Behaviour is guarded** by the determinism, save and replay tests: the same seed and commands give the same state hashes in any page, a save restores exactly, and every mission's winning run plays back from its log to the same checkpoints. (A trace test, which pinned every mission's states to hashes recorded on the starting code, guarded the refactors of steps 1–11; it was retired when the missions moved to their sites, which changes every trace on purpose.)

Balance is checked by `tests/balance.test.mjs`. Every mission must be winnable at every difficulty, and the strategy its briefing warns against must lose. The build orders in `tests/strategies.mjs` are that contract: a change to a rate, rule or mission keeps them passing, or updates them in the same change and says why. A known gap is marked with `knownGap`, which makes its check a `todo` rather than a failure.

**Deploys are off** until *Expeditions* is ready to publish. `.github/workflows/deploy.yml` has no `push` trigger, only `workflow_dispatch`, and GitHub Pages is switched off for the repo. So a push to `main` runs CI and nothing else. Don't start the workflow by hand or re-enable Pages unless asked. When it's turned on, pushes to `main` will deploy to <https://astro-game-lab.github.io/mars-watneys-outpost-expeditions/>, and the workflow publishes only `index.html`, `favicon.ico`, `style.css`, `js/`, `sprites/`, `assets/`, and `media/` if it exists. **A new top-level file the game loads must be added to that workflow's staging step**, or the deployed game won't find it. There's no `media/` yet: the demo video, its GIF and the link-preview image show the original game, so they weren't copied. The README and `og:image` link to the original's until *Expeditions* records its own. The original's recording scripts are in `files/design/mars-watneys-outpost/demo-video/`.

## Conventions

- Commit messages in the imperative mood, subject under 72 characters.
- Keep the diff minimal and focused.
- Third-party assets go in `ATTRIBUTIONS.md` in the same commit that adds them.
- Large binaries: `assets/mars3.png` (2.8 MB) is committed raw. **Site backgrounds don't use Git LFS** (decided in step 9): each is a WebP under 1 MB (`tests/sites.test.mjs` checks). A new demo video is still to come (step 26): decide on LFS for `media/` before adding it.

## Attribution — DO NOT ADD

**Never add Claude attribution to any commit message, PR title, PR description, or issue/PR comment.** No `Co-Authored-By: Claude` trailers, no "Generated with Claude Code" footers, no `Claude-Session:` lines, no mention of Claude, Anthropic, an AI assistant, or an LLM as author or generator.

Commits and PRs should read as if authored entirely by the human user. No exceptions — if the user wants attribution, they will add it themselves.
