# Physics model — Mars: Watney's Outpost – Expeditions

This document says what the simulation claims and how far to trust it. Update it in the same change as any edit to the model: a rate, a rule, an event, or a building's explanatory text.

## Status

| | |
| --- | --- |
| **Model** | A discrete-time resource economy on a hex grid. Fixed production and consumption rates, gated by power and water shortages, with a stepped day/night solar curve, an additive radiation budget and a crew-health integrator. |
| **Fidelity claim** | **Qualitative only.** The game claims that the *relationships* it shows are real: solar stops at night and in dust storms, water and building materials come from local resources, shielding reduces dose, crew need water, food and oxygen. It claims **no** real quantities. Every number in `js/data.js` is a balance value in made-up units. |
| **Last validated** | 2026-11-12, by a read-through of the building, story and mission-briefing texts against the references below. Since 2026-11-14 the model is checked by the automated tests in `tests/` on every pull request and before every deploy. See [Validation](#validation). |

## Conventions

The org defaults assume a physics core in SI units with a deterministic, fixed-step integrator. This repository meets the determinism rules but not the others, and says so here rather than leaving it to be discovered.

| | Org default | This repository |
| --- | --- | --- |
| **Units** | SI throughout the core | **Deviation.** Resources are abstract "units". Rates are units per game second. Radiation is a 0–100 "% exposure" score, not a dose. Health is 0–100. None of these map to physical quantities. |
| **Time** | Scalar offset from a defined epoch, in a stated scale | **Deviation.** `state.time` is game seconds since the start of Sol 1. Each step moves it on to the next whole multiple of `SIM_STEP`, so it never accumulates rounding, and `state.tick` counts the mission's steps. One sol is `SOL_SECONDS` = 120 game seconds. There is no calendar or epoch. |
| **Timestep** | Fixed, with an accumulator, decoupled from rendering | **Compliant.** `updateGame()` always advances exactly `SIM_STEP` = 0.05 game seconds. `js/main.js` banks each frame's wall-clock delta (capped at 0.1 s, times the 1×/2×/4× speed) and runs as many whole steps as it has banked. Frame rate changes how many steps run per frame, never what a step does. |
| **Randomness** | One explicitly seeded generator | **Compliant.** All simulation randomness comes from `state.rng`, a mulberry32 generator (`js/rng.js`) seeded per mission: terrain, event timing and choice, the micrometeorite target, and which Solar Arrays a dust devil cleans. Campaign missions have fixed seeds. *The Outpost* takes a fresh seed per run, from `crypto.getRandomValues` at the UI boundary, or `?seed=N` from the URL. The seed is shown on the end screen. The cosmetic crew walk has its own generator, so it can't shift the simulation's draws. There is no `Math.random` anywhere. |
| **Platform determinism** | Same seed and inputs give the same trajectory on every platform | **Compliant.** JavaScript guarantees + − × ÷ and `Math.sqrt` to IEEE 754 on every engine, but not `Math.sin`, `Math.cos` and the other transcendentals. The simulation's one such call, the cosine in the outside-temperature curve, uses `detCos` from `js/detmath.js`: fdlibm's argument reduction and polynomials, written with + − × ÷ only, so every browser computes the same bits. `tests/purity.test.mjs` bans the `Math` transcendentals and `**` in simulation files. `tests/detmath.test.mjs` checks `detSin` and `detCos` against `Math` (within 1e-15) and pins their outputs. |
| **Separation** | The core has no DOM and no UI calls | **Compliant.** The simulation files (`data`, `missions`, `rng`, `detmath`, `hexmap`, `state`, `events`, `simulation`, `commands`, `save`) touch no DOM and call no UI. They queue messages on `state.outbox`, which the UI drains each frame, and they end a mission by setting `state.over` and `state.endCause`, which the frame loop turns into the end screen. The tests load these files into an empty JavaScript context and run them headless. All the scripts still share one global scope, as classic `<script>` tags do, so the boundary is enforced by tests (`tests/purity.test.mjs`), not by modules. |
| **Precision** | Float64 for state | Float64 (JavaScript numbers). Resources are clamped to `≥ 0`, and power to `≤` battery capacity, after each step. |

The remaining deviations, abstract units and an epoch-free clock, are deliberate for a game of this scale.

## Constants

There are no physical constants in the code. These are the real values the game's design compresses. They're listed so the departures below have something concrete to depart from.

| Quantity | Real value | Source | In the game |
| --- | --- | --- | --- |
| Mean solar day (sol) | 88 775.244 s (24 h 39 m 35 s) | Allison & McEwen, *Planet. Space Sci.* 48 (2000) 215–235 | 120 game seconds |
| Solar irradiance at Mars' mean distance, top of atmosphere | ≈ 586 W/m², about 43% of Earth's 1361 W/m² | Earth value: Kopp & Lean, *Geophys. Res. Lett.* 38 (2011) L01706. Scaled by 1/1.524² for Mars' semi-major axis. | Not modelled. A Solar Array makes 6 units/s at midday. |
| Surface radiation dose equivalent, Gale Crater | ≈ 0.64 mSv/day | Hassler et al., *Science* 343 (2014) 1244797, Curiosity RAD | A 35% baseline "exposure" score |
| Earth–Mars launch window period | ≈ 780 days (the synodic period) | Standard. Follows from the two orbital periods. | A crew member every 2 sols, and supply drops at random |
| Mars volumetric mean radius | 3 389.5 km | NASA Mars Fact Sheet (NSSDCA) | `MARS_RADIUS_KM`: distances between sites (`siteDistanceKm()`, the haversine formula) |

## Sites

The sites in `js/sites.js` are real places. Coordinates are planetocentric, longitude east-positive. Where a lander set down or a landing site was studied, the site is that spot; otherwise it's the feature's centre in the USGS Gazetteer of Planetary Nomenclature. Elevations are MOLA heights above the areoid, read by this repository from the MOLA MEGDR 16 pixel/degree grid (Smith et al.; PDS, DOI 10.17189/1519460) at the nearest bin to each site's coordinates. As a check, the same reading gives the three landers −3 681 m (Pathfinder), −3 643 m (Viking 1) and −4 500 m (Viking 2), each within 20 m of their published MOLA heights. Each site's map is generated (see [Gameplay departures](#gameplay-departures)); only where it is, and how high, is real. `tests/sites.test.mjs` checks every site has a row here.

| Site | Where, exactly | Coordinates | Elevation (MOLA) | Source of the coordinates |
| --- | --- | --- | --- | --- |
| Acidalia Planitia | The Ares 3 landing site of *The Martian* | 31.3° N, 331.3° E | −4 124 m | NASA/JPL photojournal PIA19913: "31.3 degrees north latitude, 331.3 degrees east longitude" |
| Ares Vallis | Mars Pathfinder's landing site (1997) | 19.095° N, 326.747° E | −3 681 m | PDS Orbital Data Explorer, *Existing and Proposed Landing Sites* |
| Oxia Planum | The plain's centre (Rosalind Franklin's target lies within it; no single published centre for it was found) | 17.28° N, 334.29° E | −2 970 m | USGS Gazetteer, Oxia Planum (feature 15821) |
| Mawrth Vallis | A candidate landing site for Curiosity (Golombek et al., 2011) | 23.9883° N, 341.0399° E | −2 286 m | PDS Orbital Data Explorer, as above |
| Chryse Planitia | Viking 1's landing site (1976) | 22.269° N, 312.049° E | −3 643 m | PDS Orbital Data Explorer, as above |
| Utopia Planitia | Viking 2's landing site (1976) | 47.668° N, 134.280° E | −4 500 m | PDS Orbital Data Explorer, as above |
| Arcadia Planitia | The plain's centre | 46.66° N, 192.00° E | −4 010 m | USGS Gazetteer, Arcadia Planitia (feature 348), the first listed control network |

Each site's climate and air come from the Mars Climate Database (MCD v6.2, LMD/OU/IAA/ESA/CNES), queried through its web interface at the site's coordinates, at northern spring equinox (Ls 0°), with the average climatology scenario: air temperature 2 m above the ground, hour by hour, and surface pressure averaged over the sol. The game has no seasons, so one season stands for the year. The raw results are kept in `files/research/mcd-site-climate/` in the workspace. As a check, the Chryse values (192–237 K) lie within the 184–242 K daily range NASA gives for the Viking 1 site.

| Site | Coldest (local time) | Warmest (local time) | Mean surface pressure | Radiation baseline |
| --- | --- | --- | --- | --- |
| Acidalia Planitia | 187.5 K (06:00) | 229.9 K (16:00) | 840.2 Pa | 35.1% |
| Ares Vallis | 195.9 K (06:00) | 240.6 K (15:00) | 793.6 Pa | 35.3% |
| Oxia Planum | 193.4 K (06:00) | 242.9 K (14:00) | 742.4 Pa | 35.5% |
| Mawrth Vallis | 190.1 K (05:00) | 239.2 K (15:00) | 698.7 Pa | 35.8% |
| Chryse Planitia | 192.4 K (05:00) | 237.4 K (15:00) | 797.9 Pa | 35.3% |
| Utopia Planitia | 172.0 K (05:00) | 207.1 K (15:00) | 876.2 Pa | 34.9% |
| Arcadia Planitia | 171.5 K (05:00) | 212.0 K (15:00) | 836.8 Pa | 35.1% |
| *Gale Crater, for reference* | | | 853.0 Pa | 35% |

**Radiation and the air above a site.** The 35% baseline stands for the dose Curiosity's RAD measured at Gale Crater (Hassler et al., 2014). More air overhead shields more: RAD's dose rate falls as pressure rises (Rafkin et al., 2014). The game scales the baseline by Guo et al.'s (2017) model fit of total surface dose rate in water against surface pressure, D = 217.82 − 0.027 P µGy/day (their Fig. 2b, solar modulation 500 MV, fitted over 700–950 Pa), relative to Gale's pressure in the same MCD season. The differences come out small, under one point of exposure, which is the honest answer for these sites, all low northern plains within a few hundred pascals of Gale. Two caveats. Mawrth Vallis (699 Pa) sits at the edge of the fit's range. And the paper's measured diurnal slope (−0.12 to −0.17 µGy/day/Pa) is several times its model's, for instrumental reasons it discusses; with the measured slope the spread would be a few points rather than under one. The slope also shrinks with solar activity, and vanishes near solar maximum: the game uses one value.

**Flares, day and night.** A flare's X-rays and extreme ultraviolet are absorbed high in the dayside atmosphere and never reach the ground. The surface dose comes from energetic particles, which also reach the night side, so the game raises exposure at every site during a flare, whatever its local time. The game makes no claim to the player about the night side.

Distances between them follow from these coordinates and Mars's mean radius: for example 762 km from Acidalia to Ares Vallis, and 5 551 km from Acidalia to Arcadia.

## What is modelled

- **Production and consumption.** Each building has fixed per-second rates (`BUILDINGS` in `js/data.js`), scaled by a terrain bonus and, for Solar Arrays, by daylight. Crew consume water, food and oxygen at a fixed rate each (`CREW_NEEDS`).
- **Shortages.** These are resolved in order: power first, then water. If stored power is empty and demand exceeds supply, supply is shared out by priority (`allocate()` in `js/simulation.js`). *Critical* buildings are served first, then *normal*, then *low*, and buildings in the same tier run at the same fraction of their demand. A building switched *off* draws nothing and makes nothing, and that includes its shielding, though regolith reinforcement still works. Water works the same way, after power has been applied to the extractors, except that the crew drinks first: water consumers share only what production leaves after the crew's needs, by the same priorities. A building's operating level is its tier's share of power times its tier's share of water. The water share is a fraction of its power-limited demand, so the two together never draw more than there is. The defaults (`priority` in `BUILDINGS`) are: Habitats, Water Extractors and Oxygen Plants *critical*, Greenhouses and Radiation Shields *normal*, Mines and Science Labs *low*. Habitats can't be switched off. Food and oxygen can run out, but they don't throttle anything. They only damage health.
- **Storage.** Power is capped at 200 plus 150 per Battery Bank. Other resources have no cap.
- **Crew work.** Building, repairing micrometeorite damage, cleaning Solar Arrays and reinforcing with regolith are jobs (`updateWork()`). Each crew member does one job at a time at 1 unit of work per second, and each job gets at most one worker. Jobs are taken in a fixed order: repairs, then construction, then cleaning, then reinforcing, oldest first within each kind. A building costs its resources up front and takes its `work` (6 to 18 s) to build. Until it's finished it draws, makes and shelters nothing, but it counts as part of the outpost for placement. Cancelling construction refunds the cost in full. Damage, cleaning and reinforcement wait until someone does the work. A Solar Array is offline only while it's actually being cleaned.
- **Day/night.** Solar output follows a step function over the sol: 0 at night, 0.4 in the morning, 1.0 at midday, 0.3 in the evening.
- **Dust on Solar Arrays.** Each array carries `dust`, the share of its output lost, from 0 up to `DUST_MAX` = 0.6. Dust settles at `DUST_PER_SOL` = 4% a sol, five times faster during a dust storm. Cleaning by hand takes the array offline for `CLEAN_SECONDS` = 10 s, then clears it. A dust devil event cleans each array with a 60% chance, leaving a fifth of its dust behind (`DEVIL`).
- **Heating and temperature.** Habitats, Greenhouses and Science Labs each have a temperature, `tempK`, held at `SETPOINT_K` = 293 K (20 °C) while their heater keeps up. The outside temperature follows a smooth daily curve between the Viking 1 extremes, 184 K and 242 K (`outsideTempK()`), lowest just before dawn and highest in the early afternoon. Each building loses heat in proportion to the difference from outside. Its heater can deliver up to `heat` (1, 1 and 0.5), which is 25% more than the loss on the coldest default night (184 K). Heat loss belongs to the building, not the climate, so on *Long Night*'s 160 K nights the same heater has only about 2% to spare, and a building that has cooled rewarms very slowly. The thermostat asks for whatever holds the setpoint against the current loss, plus enough to climb back to it, up to the maximum (`heatingDemand()`). Heating is part of the building's power demand, so shortage priorities share it out. The heater gets the building's power share even when a water shortage has slowed the rest of the building. The temperature changes as `dT/dt = (heat delivered ÷ loss − (T − T_outside)) ÷ THERMAL_TAU`, with `THERMAL_TAU` = 600 s, so an unpowered building at night reaches frost in about two minutes. A switched-off or damaged building gets no heat and cools. Below `FROST_K` = 273 K, a Greenhouse's crop dies back at 2% a second, cutting its food and oxygen. It regrows over a sol while it's above frost. Below `COLD_K` = 283 K, a Science Lab stops working, and every crew member sleeping in that Habitat loses 0.1 health a second per kelvin below it. Crew sleep two to a working Habitat, warmest first.
- **Radiation.** Exposure is worked out per outpost: its site's baseline + 40 during a flare − the outpost's shielding, clamped to 0–100. Shielding is 5 per working Habitat, 15 per working Radiation Shield (scaled by its power level), and 5 per reinforced building, which works even while the building is damaged. A crew member's dose builds from the exposure where they are. The baseline is 35 on a mission's own map. At a site, it's 35 scaled by how its surface dose compares with Gale Crater's, from the site's mean surface pressure (see [Sites](#sites)). A flare raises exposure at every site, day or night.
- **Local time.** The clock is mean solar time at the prime meridian. A site's local time runs ahead of it by its longitude, one hour for every 15° east (NASA GISS Mars24, after Allison & McEwen 2000), rounded to a whole simulation step. Daylight, the outside temperature and the day's phases follow local time; the mission's sol counts at the home site. A mission's own map has no longitude, and keeps the clock.
- **Health.** Each crew member has their own health (`state.crewMembers`). It falls by 2 per second for each of water or food, and by 4 per second for oxygen, when its stock is at zero and current production doesn't cover the crew's needs. It also falls by 0.08 per point of exposure above 50. These harm every member alike, because they share the air and the stores. Otherwise health regenerates at 0.5 per second, up to the member's maximum. If any member's health reaches zero, the mission is lost.
- **Radiation dose.** Every member builds up dose at exposure ÷ 100 per second, and it never heals. A member's maximum health falls linearly with dose, from 100 to `MIN_MAX_HEALTH` = 50 at `DOSE_LIMIT` = 240. Then they go home at once and the crew shrinks by one. If it's Watney, the mission is lost. At the 35% baseline, the limit takes about 686 s, so an unshielded crew starts reaching it around Sol 7 of *The Outpost*.
- **Events.** Weighted random draws from the seeded generator, every 40–70 game seconds by default, plus scripted events at fixed times. Each mission can change the weights, gaps and durations, or turn events off. Each site with an outpost has its own timer: the home site's draws every kind, the others only local ones (dust storms, pump failures, micrometeorites, dust devils). Flares, and a rare planet-wide dust storm a mission may turn on, cover every site. A regional dust storm reaches other sites within 1 500 km, about a sol later per 1 700 km. See `EVENT_DEFAULTS` and the storm values in `js/data.js`, the missions in `js/missions.js`, and `js/events.js`.
- **Missions and difficulty.** These belong to the game layer, not the model. A mission sets the map, starting supplies, unlocked buildings, event settings, objectives and any extra ways to lose. A difficulty tier scales crew consumption, starting water, food and oxygen, and the gap between random events (`DIFFICULTIES` in `js/data.js`).

## What is neglected

- **Real units and quantities.** None of the rates are derived from real hardware. A Habitat doesn't consume a real mass of water, and a Solar Array doesn't make a real number of kilowatts.
- **Thermal detail.** Heat loss is one number per building type, proportional to the temperature difference. Building size, insulation (including regolith over a building), radiative loss, latitude and season make no difference, and heaters are the only heat source. Dust storms are left out too: they cool the days and warm the nights, narrowing the daily temperature swing.
- **Seasons, latitude and atmospheric attenuation.** All of these change how much solar energy reaches the ground. The daylight curve is the same every sol.
- **Battery losses, efficiency and depth of discharge.** Storage is lossless.
- **Recycling.** Real life support recovers most of its water and oxygen. Here, crew consumption is a pure sink.
- **What dose does to the body.** Real radiation risk is mainly a raised lifetime risk of cancer, plus acute effects at high doses. The game's shrinking maximum health stands in for that cost. It isn't a model of it.
- **Logistics.** Supplies, crew and materials arrive without transfer windows, landing mass or cost.

## Domain of validity

The game's qualitative claims hold for the whole game. Its numbers are valid nowhere outside it. Don't use them to reason about a real outpost.

## Gameplay departures

**Every place the game knowingly departs from reality goes here.** Simplifying is allowed. Hiding it isn't. These all live in `js/data.js`, `js/missions.js`, `js/simulation.js` and `js/events.js`. The simulation is now separate from the UI, but the game rules and the model still share those files.

| Departure | Where it lives | Why | Player-visible? |
| --- | --- | --- | --- |
| Fog of war: a site's ground is unknown until a crewed rover drives near it, a pioneer lands, or it's in a mission's starting area. In reality orbital imagery (CTX, HiRISE) shows these places in detail, including the image under the fog. What the fog stands for is ground the crew haven't checked for themselves: a hazard, a deposit, ice under the surface. | `js/fog.js` | Exploring with rovers is the heart of *Expeditions* (D12). | Yes, at sites |
| Each site's climate is one season's (northern spring equinox), every sol. Mars's seasons, and the equation of time (local true solar time runs up to about 50 minutes off mean time), aren't modelled. | `SITES[…].climate` in `js/sites.js`; `localSolTime()` in `js/simulation.js` | The game has no seasons, and one representative curve per site keeps heating legible. | Only at sites, from step 12 |
| Event timing is a game model: each site's timer, the 40–70 s gaps, and how a regional dust storm spreads (`STORM_REACH_KM` = 1 500 km, `STORM_SPREAD_S_PER_KM` = 0.07 game s/km) are balance values. Real dust storms vary from local to global, and their spread depends on season and winds. | `js/events.js`, `js/data.js` | Storms should matter between nearby sites without being predictable. | Yes, once missions have several sites |
| A site's terrain is generated: a weighted mix of the five terrains, with clumps of ice, boulders, mineral deposits and ridges laid over it, loosely after each site's character (icy plains, flood-scoured channels, clay-rich ground). It isn't a map of the real ground, and the orbital image under a site doesn't match its tiles. | `js/sites.js` (`generateSite()`) | Real terrain maps at this scale don't exist for most of these places, and the game needs buildable, varied ground. Only a site's location and elevation are real. | Yes, from step 12, when missions move to sites |
| A tile is about 50 m across, so a 96 × 64 site is about 4.8 × 2.8 km. Provisional: nothing in the simulation uses it yet, but the background images are cropped to it, and rover speeds and ranges (step 14) will. | `SITE_TILE_M` in `js/sites.js` | A site should be a few kilometres across, a day's drive or less. | Only through the background images |
| A sol lasts 120 s, about 740× faster than reality | `SOL_SECONDS` | A mission fits in a quarter of an hour or less at 1× | Yes, on the clock |
| Daylight is four flat steps, not a smooth curve | `daylight()` | Readable phases. The HUD names each one. | Yes |
| The outside temperature follows the same smooth curve every sol | `outsideTempK()`, `OUTSIDE_K` | Readable, and right in shape: lowest just before dawn, highest in the early afternoon. The range is the Viking 1 site's (184–242 K). Real sols vary with weather, season and place. | Yes, in the clock box |
| Buildings cool and rewarm on one compressed time constant, with linear heat loss | `THERMAL_TAU`, `heatLoss()`, `HEATER_HEADROOM` | Chosen so an unpowered building at night reaches frost in about two minutes: fast enough to matter in a 120 s sol, slow enough that a short power cut is survivable. | Yes, in each building's panel |
| Frost damage is a single crop number that regrows over a sol | `crop`, `CROP_FROST_RATE`, `CROP_REGROW_SOLS` | Real frost damages foliage and the plant regrows from the tuber over days or weeks. The game compresses that. | Yes, in the Greenhouse's panel |
| A cold Habitat lowers its sleepers' health, and a cold Lab simply stops | `COLD_K`, `COLD_HARM` | A stand-in for hypothermia risk and for instruments that need a warm room. Neither is modelled physiologically. | Yes, in the roster, on the map and in the panel |
| Crew arrive every 2 sols, with no transfer windows | `CREW_ARRIVAL_SOLS` | Growth pressure inside one session | Yes |
| Dust storms last 30 s (90 s in *Dust Season*) and cut solar by 70% | `EVENT_DEFAULTS`, `dust-season` | Real storms last weeks to months. A short one teaches the lesson without ending the run. In *Dust Season* they overlap into a near-continuous storm season, which is closer to reality. | Yes |
| Solar flares add a flat +40% exposure for 20 s | `FLARE_RADIATION`, `EVENT_DEFAULTS` | Makes shielding matter in a short session | Yes |
| Micrometeorite strikes disable a random building every few minutes, and it stays out until a crew member repairs it | `EVENTS`, `updateWork()` | Far more often than reality. It's there for variety, and to compete for the crew's time. | Yes |
| Dust settles on Solar Arrays at 4% a sol, about 20 times the real rate | `DUST_PER_SOL` | A real rate of about 0.2% a sol would barely show in an eight-sol mission. Lorenz et al., "Lander and rover histories of dust accumulation on and removal from solar arrays on Mars", *Planetary and Space Science* (2021), give about 0.2% a sol as typical, with a range of about 0.05–2%. | Yes, in the array's panel and as a film on its sprite |
| Dust devils clean arrays as an occasional random event, and cleaning by hand takes 10 s | `devil` in `EVENTS`, `DEVIL`, `CLEAN_SECONDS` | Real cleaning events were irregular and partial, and no rover could brush its own panels. A crewed outpost could. | Yes |
| NASA supply drops of materials and credits arrive at random | `EVENT_DEFAULTS` | Catch-up mechanic. Real resupply follows launch windows. | Yes |
| Some missions make one kind of event far more frequent: storms every 30–45 s in *Dust Season*, mostly flares in *Flare Watch* | `MISSIONS` | Each mission isolates one hazard so its lesson is unmistakable | Yes, in the briefing |
| In *Crew Rotation*, a crew member lands every sol | `crew-rotation` | Growth pressure in a short mission. The briefing says outright that real crews wait about 26 months for a launch window. | Yes, in the briefing |
| Water Extractors on ice yield exactly twice what they do on regolith | `bonus` on `water` in `BUILDINGS` | A readable reward for reaching ice. Real ice-rich ground holds far more water than typical regolith, which carries only a few percent, so the real advantage is larger. | Yes |
| In *First Night*, a flat battery ends the mission, and shortage priorities are turned off | `failures` and `priorities: false` on `first-night` | Makes the lesson about storage unmissable. A real outpost would have emergency reserves and would shed load. The other missions let the player shed load, but switching the Lab off would get *First Night* through with no storage at all. | Yes, in the briefing and HUD. The panel shows no priority control. |
| Loads are shed in three priority tiers, and buildings in a tier share alike | `PRIORITIES`, `allocate()` | Readable, and close in spirit to real load shedding, which switches individual loads off in a planned order. Real systems also limit current, keep reserve margins and can't run a load at a fraction of its power. | Yes, in each building's panel and the HUD's shortage note |
| Harder difficulty tiers make the crew consume 1.2× or 1.4× as much | `DIFFICULTIES` | A difficulty knob, not a claim that people need more on Mars | Yes, in mission select |
| A building goes up in 6 to 18 seconds of one crew member's work, and demolition refunds 50% | `work` in `BUILDINGS`, `build()`, `demolish()` | Compressed so building competes with repairs and cleaning for the crew's time within a sol. Real surface construction would take crews weeks to months, with machines doing much of the work. | Yes, in the build menu and each site's panel |
| One worker per job, at a constant rate, and every crew member works equally | `updateWork()` | Readable and deterministic. Real crews split time with rest, maintenance and science, and some jobs go faster with more hands. | Yes, in the roster and the HUD |
| Science is paid for with credits, and Labs scale with crew | `lab` in `BUILDINGS` | Gives the economy a currency | Yes |
| Health regenerates whenever nothing is harming it, up to each member's maximum | `updateGame()` | Forgiving for shortages and acute radiation. Dose, the lasting cost, doesn't heal: it lowers the maximum. | Yes. Each bar recovers up to its hatched end. |
| The career dose limit is reached in minutes, and dose is in made-up units | `DOSE_LIMIT` | NASA's career limit is 600 mSv. At the 0.64 mSv a day Curiosity measured at Gale Crater, surface exposure alone would take about 940 days to reach it. The game compresses that so shielding matters within a mission. | Yes, in the crew roster's tooltips |
| Dose lowers maximum health linearly | `maxHealth()` | A readable stand-in for a lifetime cancer risk, which the game can't show in a quarter-hour mission | Yes, as the hatched end of each health bar |
| A crew member who reaches the limit leaves at once | `updateCareerLimits()` | No ascent vehicle, launch window or replacement. Watney leaving ends the mission, because Watney is the narrator and the player's stand-in. | Yes |
| *Thin Air*'s Habitats make no oxygen | `overrides` on `thin-air` | The mission's premise, so the Oxygen Plant is needed: per unit of power it's worse than a Habitat, and a Habitat would otherwise always win. | Yes, in the briefing and the Habitat's panel |
| *Long Night*'s daytime high (205 K) and its sunlight at 60% of normal are balance values | `climate` and `sunlight` on `long-night` | Only the night-time low is sourced. Winter at that latitude does bring a lower Sun and shorter days, but the game makes no claim about how much. | Yes, in the clock box and Solar Array output |
| *Flare Watch* ends if anyone's dose passes 70% of the career limit | `failures` on `flare-watch` | A mission rule that makes dose the lesson: it rewards shielding early, because dose never comes down. Real agencies manage dose against career limits in the same spirit, but no mission is called off at a fixed share. | Yes, in the briefing and the HUD |
| Habitats make oxygen by electrolysis from water and power | `habitat` in `BUILDINGS` | Real, but folded into one building, with no separate life-support system | Yes, in the building's info |
| An Oxygen Plant makes oxygen at outpost scale | `moxie` in `BUILDINGS` | MOXIE was a small technology demonstration. A plant big enough to supply a crew hasn't been built, so the rates are balance values, set so a Habitat is the better buy when water is plentiful. The plant needs no heating, which matches MOXIE's hot electrolysis but is a simplification. | Yes, in the building's info |

## Claims the game makes to the player

Each building's `why` text in `js/data.js` makes a factual claim, and so do the story and mission briefings in `js/missions.js`. These are the game's scientific content, so each one is listed here with its basis.

| Building | Claim | Basis | Status |
| --- | --- | --- | --- |
| Solar Array | Mars gets less than half of Earth's sunlight, and dust storms can block the Sun for days | ≈ 43% of Earth's irradiance (see [Constants](#constants)). The 2018 global dust storm lasted months and ended the Opportunity rover's mission. | Agrees |
| Solar Array | Dust settling on the panels ended NASA's InSight lander in 2022 | NASA declared InSight's mission over on 21 December 2022, after dust on its solar panels had cut its power. NASA/JPL, "NASA Retires InSight Mars Lander Mission After Years of Science", December 2022. | Agrees |
| Solar Array | A gust or a dust devil can sweep panels clean, as happened to Spirit more than once | NASA/JPL, "Spirit Gets Energy Boost From Cleaner Solar Panels", February 2009. An earlier cleaning in March 2005 (sol 420) was attributed to a dust devil. | Agrees |
| Water Extractor | Mars has water ice in the ground that heating can release | Subsurface ice mapped by Mars Odyssey and SHARAD, and dug up by Phoenix in 2008 | Agrees |
| Nuclear Generator | Fission power works day and night, like NASA's Kilopower | NASA/DOE KRUSTY ground test, 2018, for 1–10 kWe designs | Agrees |
| Battery Bank | Solar outposts need storage for night and for dust storms | Follows from the two claims above | Agrees |
| Mine | Building materials can come from local rock and regolith | In-situ resource utilisation, a NASA research area | Agrees, as research rather than a demonstrated practice |
| Habitat | Electrolysis turns water and power into oxygen | Standard. The ISS Oxygen Generation System works this way. | Agrees |
| Habitat | Habitats are kept near room temperature (the game's setpoint is 20 °C) | Crewed spacecraft cabins are held around room temperature. SpaceX Crew Dragon's environmental control requirement for nominal operation is 18.3–26.7 °C (ICES-2020-333). | Agrees |
| Habitat | Habitats need heating, hardest at night, because the thin air holds little of the day's warmth and nights are far colder than days | Diurnal temperature range at the Viking 1 landing site: 184 K to 242 K (−89 °C to −31 °C). NASA Mars Fact Sheet (NSSDCA). The thin, dry atmosphere stores and re-radiates little heat. | Agrees |
| Greenhouse | Photosynthesis adds a little oxygen | Standard | Agrees |
| Greenhouse | Frost damages potato plants, and they take time to grow back | Light frost, about −2 to 0 °C, damages potato foliage, and plants send up new growth from the tuber, often in 10 to 14 days (Michigan State, NC State and Iowa State university extension services). Harder or longer freezes kill the top growth. | Agrees |
| Outside temperature | Mars is coldest just before dawn and warmest in the early afternoon | Curiosity's weather station measured about −70 °C just before dawn and highs near 0 to 6 °C in the afternoon. Encyclopaedia Britannica gives about 186 K before dawn and 253 K in the afternoon for the surface. | Agrees |
| Oxygen Plant | Mars' air is about 95% carbon dioxide | 95.1% CO₂ by volume. NASA Mars Fact Sheet (NSSDCA). | Agrees |
| Oxygen Plant | Splitting carbon dioxide yields oxygen and carbon monoxide, with power and no water. NASA's MOXIE did this on Perseverance, making 122 g of oxygen in 16 runs before it finished in 2023 | NASA, "NASA's Oxygen-Generating Experiment MOXIE Completes Mars Mission", 6 September 2023: 122 g in total, 16 runs, oxygen removed from each CO₂ molecule by an electrochemical process. | Agrees |
| Radiation Shield, regolith reinforcement | No global magnetic field and a thin atmosphere let radiation reach the surface, and a couple of metres of regolith blocks a large share | Hassler et al. (2014) for surface dose | **Partly.** Regolith blocks solar particle events very well. Against galactic cosmic rays the reduction is real but modest, because secondary particles build up. "A large share" overstates it for cosmic rays. |
| Story | The nearest hardware store is somewhere between 55 and 400 million kilometres away, depending on where Earth and Mars are in their orbits | NASA Mars Fact Sheet (NSSDCA): distance from Earth 54.6 to 401.4 million km. Until 2026-11-14 the story said "about 225 million kilometres", a widely quoted average that is really the midpoint of that range: averaged over time, the two planets are about 253 million km apart (1.69 AU, computed from the semi-major axes). | Agrees |
| *First Night* | Mars gets well under half the sunlight Earth does, and none of it at night | ≈ 43% of Earth's irradiance (see [Constants](#constants)) | Agrees |
| *Ice Line* | Shipping water from Earth costs thousands of dollars a kilogram | Launch to low Earth orbit averaged $3,868 per kg in 2025, from a 2026 *PNAS Nexus* study reported by the University of Cambridge. Delivery to the Martian surface costs far more. The Mine's text makes the same claim. | Agrees. It understates the cost to Mars. |
| *Ice Line* | Orbiters have mapped water ice in the ground, and Phoenix dug some up in 2008 | Mars Odyssey neutron spectrometer and MRO SHARAD mapping. Phoenix exposed subsurface ice in its trench in 2008. | Agrees |
| *Dust Season* | A storm can grow until it wraps the whole planet, and the 2018 one blotted out the Sun for months and ended Opportunity | The 2018 planet-encircling dust storm. Opportunity went silent in June 2018 and its mission was declared over in February 2019. | Agrees |
| *Dust Season* | Nuclear power runs day and night, storm or no storm | NASA/DOE Kilopower and KRUSTY, as for the Nuclear Generator | Agrees |
| *Dust Season* | Viking 1 landed at Chryse Planitia in 1976 on radioisotope power, and kept working for six years, through several planet-wide dust storms | NASA Science, Viking 1: the lander set down on Chryse Planitia on 20 July 1976, carried two SNAP-19 radioisotope thermoelectric generators, and "operated until Nov. 11, 1982". Paton, Harri and Savijärvi (EPSC-DPS 2019): Viking Lander 1 "experienced several global storms and a number of local storms", two major ones in its first Martian year (1977) and another in 1982. | Agrees |
| *Flare Watch* | Curiosity measured a steady background dose at the surface, with spikes when the Sun flares up | Hassler et al. (2014). RAD measured the galactic cosmic ray background and recorded a solar particle event. | Agrees |
| *Flare Watch* | NASA caps how much radiation an astronaut may take over a whole career | NASA-STD-3001, Volume 1, Rev C: a career effective dose from spaceflight radiation below 600 mSv, the same for every age and sex. | Agrees |
| *Thin Air* | Mars' air is about 95% carbon dioxide, and MOXIE made oxygen from it on Perseverance | As for the Oxygen Plant: NSSDCA Mars Fact Sheet (95.1% CO₂), and NASA, 6 September 2023. The wrecked Habitat oxygen generators are the mission's fiction, not a claim about Mars. | Agrees |
| *Long Night* | At a northern site like Viking 2's, the Sun stays low in winter and nights get far colder: about −113 °C before dawn in late winter | NASA/JPL photojournal PIA00530, "Frost on Utopia Planitia": minimum night-time temperatures of about 160 K at the Viking 2 site in late winter (Viking 2 landed at about 48° N). | Agrees |
| *Crew Rotation* | Launch windows come round about every 26 months | The 780-day synodic period, ≈ 25.6 months (see [Constants](#constants)) | Agrees |
| Site blurb (shown from step 17) | Acidalia Planitia is where Ares 3 landed in *The Martian* | NASA/JPL photojournal PIA19913 places the Ares 3 site of the novel and film in Acidalia Planitia | Agrees |
| Site blurb | Mars Pathfinder landed at Ares Vallis in 1997 | NASA NSSDCA, Mars Pathfinder: it "impacted the surface on July 4 at 16:57 UT" (1997), "in the Ares Vallis region"; coordinates from the PDS ODE | Agrees |
| Site blurb | Oxia Planum was chosen as the landing site of ESA's Rosalind Franklin rover | Fawdon et al., "The high-resolution map of Oxia Planum, Mars; the landing site of the ExoMars Rosalind Franklin rover mission", *Journal of Maps* 20(1), 2302361 (2024) | Agrees |
| Site blurb | Mawrth Vallis was a candidate landing site for NASA's Curiosity rover | Golombek et al. (2011), Mawrth among the MSL candidate sites, as listed by the PDS Orbital Data Explorer | Agrees |
| Site blurb | Viking 1 landed in Chryse Planitia, and Viking 2 in Utopia Planitia, in 1976 | NASA NSSDCA, Viking: the Viking 1 lander "touched down at Chryse Planitia" on 20 July 1976, and Viking 2's "at Utopia Planitia" on 3 September 1976; coordinates from the PDS ODE | Agrees |
| Site blurb | Arcadia Planitia is about 2 200 km across | USGS Gazetteer, Arcadia Planitia (feature 348): diameter 2 200 km | Agrees |
| *The Outpost* | Mars' surface pressure is about 0.6% of Earth's | Mean surface pressure ≈ 610 Pa against Earth's 101 325 Pa. NASA Mars Fact Sheet (NSSDCA). | Agrees. It varies with altitude and season. |

## Validation

The tests in `tests/` run with `npm test` (Node's built-in runner, nothing to install), in CI on every pull request, and before every deploy. They load the simulation into an empty context, with no DOM, and play it with a scripted bot (`tests/bot.mjs`).

| Property | Method | Test |
| --- | --- | --- |
| Determinism | Same seed and same inputs give an identical state after N steps | `tests/determinism.test.mjs`: every mission run twice from the same seed and moves for 3 000 steps on *Martian*, with events on, gives an identical full state. A different seed gives a different state. A second mission in the same context replays the first exactly, so nothing leaks between missions. `tests/tips.test.mjs`: Watney's tips only read the state, so turning them on or off can't change a run. |
| Resource bookkeeping | Each step, the change in every resource is `rates × dt`, then clamped | `tests/bookkeeping.test.mjs`: every step of every mission, with events off. Exact, not within a tolerance. |
| Shortage resolution | Throttled consumers never draw more than is supplied, and the power-before-water ordering holds | `tests/shortages.test.mjs`: power draw equals generation, extractors run no faster than power allows, the crew drinks first, and buildings never draw more water than is left after the crew, including when power and water are both short. |
| Rules and mechanics | Each rule does what this document says it does | `tests/missions.test.mjs`: mission building overrides, a colder climate and weaker sunlight apply only where a mission sets them. `tests/crew.test.mjs`: the crew count matches the crew list, health never exceeds a member's maximum, the maximum falls with dose, dose builds at its rate, members leave exactly at the limit, Watney leaving ends the mission, one death loses it, and the most-dosed member dies first. `tests/dust.test.mjs`: dust settles at its rate, faster in storms, up to its cap, cuts output by exactly its share, and is cleared by hand or by a dust devil. `tests/temperature.test.mjs`: the outside curve, a powered building holding its setpoint all sol, demand peaking before dawn, cooling toward the outside and growing with the shortfall, rewarming that stops at the setpoint, frost and regrowth, cold hurting only a Habitat's sleepers, cold Labs, and switched-off or damaged buildings getting no heat. `tests/priorities.test.mjs`: tiers are served in order, each building runs at its tier's share, off buildings draw and make nothing, and the rules on who can be switched off hold. `tests/construction.test.mjs`: a site draws, makes and shelters nothing until it's finished, one worker finishes a building in exactly its work time, jobs run in order, damage waits for a repair, cancelling refunds in full, and reinforcing takes effect only when it's done. `tests/oxygen-plant.test.mjs`: the plant makes oxygen from power alone, a Habitat makes more per unit of power, and it's critical by default. `tests/events.test.mjs`: each event's effect, storms extending rather than stacking, when random events fire at each difficulty, missions getting only the events they weight, and *Flare Watch*'s scripted flare. `tests/rules.test.mjs`: crew landings and why they wait, placement and cost rules, reinforcing, winning, deadlines, blackouts, a death outranking a win, what a difficulty scales, storage capacity, resource status, the Lab's crew bonus and terrain bonuses. `tests/demolish.test.mjs`: refunds, and Habitats the crew needs, damaged or not. |
| Connectivity | Demolition never splits the outpost | `tests/connectivity.test.mjs`: 400 seeded random builds and demolitions on each of five maps, checked by an independent flood fill, plus a direct case. |
| Step-size independence | Mission outcome doesn't depend on frame rate | Holds by construction: the simulation only advances in fixed `SIM_STEP` steps |
| Mission balance | Every mission is winnable at every difficulty, and the strategy it warns against loses | `tests/balance.test.mjs`, with the build orders in `tests/strategies.mjs`: every mission at every difficulty, and *The Outpost* on eight seeds. Margins as of 2026-11-14: *Dust Season*'s solar-only build can't keep its crew fed and warm through the storms, and loses them before Sol 5 having earned a few hundred credits; its nuclear build, at Chryse, wins around Sol 3.5 against a Sol 6 deadline. *Ice Line*'s regolith-only build falls about 10% short on *Normal*. Since construction takes crew time, and Watney builds alone there, its ice build, chained round the ridge at Acidalia, wins around Sol 3.7 on *Normal* and Sol 3.85 on *Martian* against a Sol 4 deadline. *The Outpost*'s winning build earns 5 000–7 000 credits by Sol 8 against its 4 000 target. The tests check only win or lose, so recheck margins by hand after a balance change. |

## Numerical notes

- **Integrator:** explicit Euler on a fixed step.
- **Timestep:** `SIM_STEP` = 0.05 game seconds. The frame loop is capped at 30 fps, so it runs about 0.7 steps per frame at 1× and about 2.7 at 4×. A slow frame is capped at 0.1 s of wall time, so at most 8 steps run in one frame.
- **Known drift:** shortages are detected only once a stock reaches about zero (`≤ 0.01`), so one step of over-draw is clamped away. With the fixed step this is the same at every speed.
- **Rounding:** the clock counts whole steps (`STEPS_PER_SOL` = 2 400), so the time of day and the sol come from an integer, not from summed floats. Countdowns (events, effects, jobs) end when less than half a step is left (`TIME_EPS`), and costs are affordable within a relative 1e-9 (`canAffordCost()`), because a stock or timer built from many float steps can land a hair short of a value it should meet exactly.
- **Known drift:** power is shared out before water. If a building is also starved of water, the power it was allotted goes unused for that step. Stored power then rises above zero, and the next step has no power shortage. The effect lasts one step at a time.

## Sources

Links for the sources cited above, grouped by what they support. Each was checked when it was added: the claim rows quote what the page says. If a link breaks, the citation in the row (title, author, date) is enough to find it again.

**Mars, from NASA**
- NASA Mars Fact Sheet (NSSDCA): 95.1% carbon dioxide, the Viking 1 site's daily temperature range of 184–242 K, the surface pressure, and the distance from Earth (54.6 to 401.4 million km). <https://nssdc.gsfc.nasa.gov/planetary/factsheet/marsfact.html>
- NASA/JPL photojournal PIA00530, "Frost on Utopia Planitia": night-time lows of about 160 K at the Viking 2 site in late winter (*Long Night*). <https://www.jpl.nasa.gov/images/pia00530-frost-on-utopia-planitia/>

**Sites**
- NASA/JPL photojournal PIA19913, "The Ares 3 Landing Site: The Martian Revisited" (HiRISE): the Ares 3 site at 31.3° N, 331.3° E. <https://photojournal.jpl.nasa.gov/catalog/PIA19913>
- PDS Geosciences Node, Orbital Data Explorer, *Existing and Proposed Landing Sites*: Pathfinder, Viking 1 and 2, and the MSL candidate sites (Golombek et al., 2009 and 2011), including Mawrth. <https://ode.rsl.wustl.edu/mars/pagehelp/Content/Missions_Instruments/Landing_Sites.htm>
- USGS Gazetteer of Planetary Nomenclature: Oxia Planum <https://planetarynames.wr.usgs.gov/Feature/15821> and Arcadia Planitia <https://planetarynames.wr.usgs.gov/Feature/348>.
- MOLA Mission Experiment Gridded Data Record, topography at 16 pixels/degree, `megt90n000eb.img` (Smith et al.; PDS DOI 10.17189/1519460). <https://pds-geosciences.wustl.edu/mgs/mgs-m-mola-5-megdr-l3-v1/mgsl_300x/meg016/>
- Fawdon et al., *Journal of Maps* 20(1), 2302361 (2024), Oxia Planum as Rosalind Franklin's landing site. <https://oro.open.ac.uk/97016>
- NASA NSSDCA, Viking <https://nssdc.gsfc.nasa.gov/planetary/viking.html> and Mars Pathfinder <https://nssdc.gsfc.nasa.gov/planetary/mesur.html>: where and when they landed.
- NASA Mars Fact Sheet (NSSDCA), above: Mars's volumetric mean radius, 3 389.5 km.

**Local time, climate and radiation at the sites**
- NASA GISS, Mars24 Sunclock, *Algorithm and Worked Examples*: local mean solar time is mean solar time at the prime meridian offset by longitude, 1 h per 15°; based on Allison and McEwen (2000). <https://www.giss.nasa.gov/tools/mars24/help/algorithm.html>
- Mars Climate Database v6.2 web interface (LMD/OU/IAA/ESA/CNES), queried on 2026-11-16: air temperature at 2 m and surface pressure at each site, Ls 0°, climatology average scenario. <https://www-mars.lmd.jussieu.fr/mcd_python/>
- Guo et al., "Dependence of the Martian radiation environment on atmospheric depth: Modeling and measurement", *JGR Planets* 122 (2017) 329–341, doi:10.1002/2016JE005206: the dose-pressure fits (Fig. 2) and measured diurnal slopes (§ 3.2). <https://elib.dlr.de/111514/>
- Rafkin et al., *JGR Planets* 119 (2014): the anticorrelation of RAD's dose rate with surface pressure, as cited by Guo et al.

**Oxygen from the atmosphere**
- NASA, "NASA's Oxygen-Generating Experiment MOXIE Completes Mars Mission", 6 September 2023: 122 g of oxygen in 16 runs (Oxygen Plant, *Thin Air*). <https://www.nasa.gov/missions/mars-2020-perseverance/perseverance-rover/nasas-oxygen-generating-experiment-moxie-completes-mars-mission/>

**Dust on solar panels**
- NASA/JPL, "NASA Retires InSight Mars Lander Mission After Years of Science", 21 December 2022: InSight ran out of energy as dust built up on its panels. <https://www.jpl.nasa.gov/news/nasa-retires-insight-mars-lander-mission-after-years-of-science>
- NASA/JPL, "Spirit Gets Energy Boost From Cleaner Solar Panels", February 2009. <https://www.jpl.nasa.gov/news/spirit-gets-energy-boost-from-cleaner-solar-panels/>
- *Astronomy*, "Mars dust devil whisks Spirit clean": the March 2005 (sol 420) cleaning credited to a dust devil. <https://www.astronomy.com/space-exploration/mars-dust-devil-whisks-spirit-clean/>
- Lorenz et al., "Lander and rover histories of dust accumulation on and removal from solar arrays on Mars", *Planetary and Space Science* (2021): about 0.2% a sol as typical. Open-access copy: <https://hal.sorbonne-universite.fr/hal-03369920>

**Radiation**
- Hassler et al., *Science* 343 (2014) 1244797, Curiosity RAD: about 0.64 mSv a day at Gale Crater, and a solar particle event. <https://doi.org/10.1126/science.1244797>
- NASA Office of the Chief Health and Medical Officer, radiation protection technical brief: NASA-STD-3001 Vol. 1 Rev C's career limit below 600 mSv. <https://www.nasa.gov/wp-content/uploads/2023/03/radiation-protection-technical-brief-ochmo.pdf>

**Temperature and heating**
- SpaceX Crew Dragon environmental control and life support paper, ICES-2020-333: a cabin requirement of 18.3–26.7 °C. This copy is hosted on an MIT course page, not by NASA or SpaceX. <https://web.mit.edu/2.70/Reading%20Materials/SpaceX%20Dragon%20capsule%20ICES-2020-333.pdf>
- *Encyclopaedia Britannica*, "Mars: atmospheric structure": surface temperatures of about 186 K before dawn and 253 K in the afternoon. <https://www.britannica.com/place/Mars-planet/Atmospheric-structure>

**Frost on potatoes**
- Michigan State University Extension, on freeze damage in vegetables: light frost at −2 to 0 °C. <https://www.canr.msu.edu/news/identifying_and_preventing_freeze_damage_in_fall_vegetables_part_2>
- NC State Extension, "Frost and Freeze Protection for Vegetable Crops". <https://vegetables.ces.ncsu.edu/2020/05/frost-and-freeze-protection-for-vegetable-crops/>
- Iowa State University Extension, "Freezing temps damaged my potato plants. Should I replant?": regrowth from the tuber. <https://yardandgarden.extension.iastate.edu/faq/freezing-temps-damaged-my-potato-plants-should-i-replant>

**Constants**
- Allison and McEwen, *Planetary and Space Science* 48 (2000) 215–235: the length of a sol. <https://doi.org/10.1016/S0032-0633(99)00092-6>
- Kopp and Lean, *Geophysical Research Letters* 38 (2011) L01706: total solar irradiance at Earth. <https://doi.org/10.1029/2010GL045777>

**Missions and hardware**
- NASA, "NASA's Record-Setting Opportunity Rover Mission on Mars Comes to End", 13 February 2019: Opportunity went silent when a Mars-wide dust storm covered its site in June 2018 (Solar Array, *Dust Season*). <https://www.nasa.gov/news-release/nasas-record-setting-opportunity-rover-mission-on-mars-comes-to-end/>
- NASA/JPL, "Odyssey Finds Water Ice in Abundance Under Mars' Surface", 28 May 2002 (Water Extractor, *Ice Line*). <https://www.jpl.nasa.gov/news/odyssey-finds-water-ice-in-abundance-under-mars-surface/>
- NASA/JPL, "Mars Ice Deposit Holds as Much Water as Lake Superior", 22 November 2016: the SHARAD radar maps buried ice in Utopia Planitia (Water Extractor, *Ice Line*). <https://www.jpl.nasa.gov/news/mars-ice-deposit-holds-as-much-water-as-lake-superior/>
- NASA/JPL, "Bright Chunks at Phoenix Lander's Mars Site Must Have Been Ice", 19 June 2008 (Water Extractor, *Ice Line*). <https://www.jpl.nasa.gov/news/bright-chunks-at-phoenix-landers-mars-site-must-have-been-ice/>
- NASA Science, "Viking 1": the lander's two SNAP-19 radioisotope generators, its landing on Chryse Planitia on 20 July 1976, and its operation until 11 November 1982 (*Dust Season*). <https://science.nasa.gov/mission/viking-1/>
- M. Paton, A.-M. Harri and H. Savijärvi, "The vertical distribution of atmospheric dust during the Viking lander 1 dust storms", EPSC-DPS Joint Meeting 2019, EPSC-DPS2019-1638-1: Viking Lander 1, 1977–1982, "experienced several global storms and a number of local storms" (*Dust Season*). <https://meetingorganizer.copernicus.org/EPSC-DPS2019/EPSC-DPS2019-1638-1.pdf>
- NASA and NNSA, "Demonstration proves nuclear fission system can provide space exploration power", 2 May 2018: the Kilopower KRUSTY test, for systems of up to 10 kW where sunlight is unreliable (Nuclear Generator, *Dust Season*). <https://nnss.gov/wp-content/uploads/2023/04/NR180011_KilopowerDemonstration.pdf>. NASA's Kilopower page: <https://www.nasa.gov/directorates/spacetech/kilopower>
- Takada et al., "Advanced Oxygen Generation Assembly for Exploration Missions", ICES 2019: the ISS Oxygen Generation Assembly electrolyses water to supply the crew's oxygen (Habitat). <https://ntrs.nasa.gov/citations/20190030425>

**Launch costs**
- University of Cambridge, "Space cargo costs set to plummet", July 2026, reporting a *PNAS Nexus* study: launch to low Earth orbit averaged $3,868 per kg in 2025 (*Ice Line*, Mine). <https://www.cam.ac.uk/stories/space-cargo-costs-set-to-plummet>
