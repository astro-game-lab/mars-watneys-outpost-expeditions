// Full-screen overlays: the intro (story and how to play), mission select with
// each mission's briefing, and the end screen with its debrief. The simulation
// never runs while one is open. Campaign progress is kept in localStorage.

// ---------- Progress ----------
const PROGRESS_KEY = "mwoe-progress-v1";
const progress = loadProgress();

// Storage can be missing or blocked (private windows, previews). Then progress
// lasts for this page load only, and the intro shows again next time.
function loadProgress() {
  const base = { seenIntro: false, won: {}, difficulty: "normal", last: MISSIONS[0].id, tips: true };
  try {
    const saved = JSON.parse(localStorage.getItem(PROGRESS_KEY) || "null");
    if (saved && typeof saved === "object") Object.assign(base, saved);
  } catch { /* use the defaults */ }
  if (!DIFFICULTIES[base.difficulty]) base.difficulty = "normal";
  return base;
}

// Another tab may have saved progress since this one loaded: take in its wins
// (the harder difficulty of the two for each mission) and its having seen
// the intro, so this tab's older copy never erases them. The choices (last
// mission, difficulty, tips) are this tab's, the latest made. The shape stays
// as it is.
function mergeStoredProgress() {
  const stored = loadProgress();
  if (stored.won && typeof stored.won === "object") {
    for (const [id, diff] of Object.entries(stored.won)) {
      if (DIFFICULTY_ORDER.includes(diff) && (progress.won[id] === undefined
        || DIFFICULTY_ORDER.indexOf(diff) > DIFFICULTY_ORDER.indexOf(progress.won[id]))) progress.won[id] = diff;
    }
  }
  if (stored.seenIntro === true) progress.seenIntro = true;
}

function saveProgress() {
  mergeStoredProgress();
  try { localStorage.setItem(PROGRESS_KEY, JSON.stringify(progress)); } catch { /* not persisted */ }
}
// Does what's stored lack a win (or the intro seen) that this tab has?
function storedLacksProgress() {
  const stored = loadProgress();
  if (progress.seenIntro && stored.seenIntro !== true) return true;
  const won = stored.won && typeof stored.won === "object" ? stored.won : {};
  return Object.entries(progress.won).some(([id, diff]) => won[id] === undefined
    || DIFFICULTY_ORDER.indexOf(diff) > DIFFICULTY_ORDER.indexOf(won[id]));
}
// Another tab saved progress. Its choices are the latest, so this tab takes
// them; its wins are merged in; and if its write left out one of this tab's
// wins (both read before either wrote: storage has no lock across tabs), the
// merged progress is written back. As for awards (storedAwardsChanged()).
function storedProgressChanged() {
  const stored = loadProgress();
  if (MISSIONS.some((m) => m.id === stored.last)) progress.last = stored.last;
  progress.difficulty = stored.difficulty;
  if (typeof stored.tips === "boolean") progress.tips = stored.tips;
  mergeStoredProgress();
  if (storedLacksProgress()) saveProgress();
  if (!$("missions").hidden) renderMissions();
}
if (typeof window !== "undefined" && window.addEventListener) {
  window.addEventListener("storage", (e) => { if (e.key === PROGRESS_KEY) storedProgressChanged(); });
}

const missionIndex = (id) => MISSIONS.findIndex((m) => m.id === id);
const isWon = (id) => progress.won[id] !== undefined;

// Unlocked once the mission before it is won, or once any mission from here
// on has been won, so a mission added mid-campaign doesn't re-lock the rest.
function missionUnlocked(i) {
  return i === 0 || isWon(MISSIONS[i - 1].id) || MISSIONS.slice(i).some((m) => isWon(m.id));
}

// The campaign comes in chapters. A chapter's difficulty tiers unlock once
// its last mission is won.
const chapterOf = (m) => m.chapter || 1;
const CHAPTER_NAMES = { 1: "Surviving", 2: "Exploring", 3: "Flying", 4: "Mars Base" };
const chapterLast = (ch) => MISSIONS.filter((m) => chapterOf(m) === ch).at(-1);
function chapterComplete(ch) {
  return isWon(chapterLast(ch).id);
}

// The difficulty a mission is played at: the one chosen, once its chapter is complete.
function chosenDifficulty(id = shownMission) {
  return chapterComplete(chapterOf(missionById(id))) ? progress.difficulty : "normal";
}

function recordWin(id, diff) {
  const prev = progress.won[id];
  if (prev === undefined || DIFFICULTY_ORDER.indexOf(diff) > DIFFICULTY_ORDER.indexOf(prev)) progress.won[id] = diff;
  saveProgress();
}

// ---------- Saved game ----------
// The mission in progress is saved in localStorage (js/save.js makes the
// string): when it begins, at the start of each sol, and when the tab is
// hidden. Winning or losing clears it. As with progress, storage may be
// missing or blocked, and then nothing is kept.
const SAVE_KEY = "mwoe-save-v1";
let savedSol = null;         // the sol last saved, so autosave writes once a sol
let saveProblem = null;      // why the last Continue failed, to show on the mission screen

// The stored save: { raw, save } if it can be continued, { error } if not, or null.
function storedSave() {
  let raw = null;
  try { raw = localStorage.getItem(SAVE_KEY); } catch { return null; }
  if (!raw) return null;
  try { return { raw, save: readSave(raw) }; } catch (e) { return { error: e.name === "SaveError" ? e.message : SAVE_DAMAGED }; }
}

function writeSave() {
  if (!inMission || !state || state.over) return;
  savedSol = state.sol;
  try { localStorage.setItem(SAVE_KEY, serialize(state, { tipsShown: [...tipsShown], score: scoringSave() })); } catch { /* not persisted */ }
}

function autosave() {
  if (inMission && !state.over && state.sol !== savedSol) writeSave();
}

function clearSave() {
  savedSol = null;
  try { localStorage.removeItem(SAVE_KEY); } catch { /* nothing to clear */ }
}

// ---------- Overlay state ----------
let inMission = false;       // a mission has begun and hasn't ended
let shownMission = null;     // whose briefing is on the mission screen
let replayView = null;       // while a replay is on screen: { dragging, seeking: null | target tick }

// Hide an overlay, and take keyboard focus out of it: a hidden button keeps
// focus, and Enter would still press it ("Abandon and begin", "Retry").
function hideScreen(id) {
  const el = $(id);
  el.hidden = true;
  if (el.contains(document.activeElement)) document.activeElement.blur();
}

function screenOpen() {
  return !$("intro").hidden || !$("missions").hidden || !$("end").hidden;
}

// ---------- Intro ----------
function showIntro() {
  selectTile(null);
  $("intro-story").innerHTML = STORY.map((p) => `<p>${p}</p>`).join("");
  $("intro-go").textContent = inMission ? "Back to the outpost" : "Choose a mission";
  $("intro").hidden = false;
  // Focus the button for Enter, but start the screen at its top: focusing would
  // scroll a box taller than the window down to the button.
  $("intro-go").focus({ preventScroll: true });
  $("intro").querySelector(".screen").scrollTop = 0;
}

function closeIntro() {
  progress.seenIntro = true;
  saveProgress();
  hideScreen("intro");
  if (!inMission) showMissions();
}

// ---------- Mission select and briefing ----------
function showMissions(id = progress.last) {
  selectTile(null);
  let i = missionIndex(id);
  if (i < 0 || !missionUnlocked(i)) i = MISSIONS.findLastIndex((m, j) => missionUnlocked(j));
  shownMission = MISSIONS[i].id;
  $("missions-close").hidden = !inMission && !replayView;
  renderMissions();
  $("missions").hidden = false;
  // renderMissions() scrolled the list while the screen was hidden, which
  // does nothing: bring the selected mission into view now it shows.
  const selected = $("mission-list").querySelector(".mission-btn.selected");
  if (selected && typeof selected.scrollIntoView === "function") selected.scrollIntoView({ block: "nearest" });
  focusBegin();
}

// Focus the button that starts a mission, for Enter. Not while one is
// running: there it's "Abandon and begin", and Space, the pause key, or
// Enter pressed out of habit would throw the mission away. The dialog takes
// focus instead, as the end screen's does, and Tab reaches the buttons.
function focusBegin() {
  const target = inMission ? $("missions").querySelector(".missions-box") : $("continue") || $("begin");
  if (target) target.focus({ preventScroll: true });   // the briefing opens at its top
}

function closeMissions() {
  if (!inMission && !replayView) return;  // nothing to go back to
  hideScreen("missions");
}

// The name of the site a mission starts at, or "" for one on its own map.
function missionSiteName(m) {
  if (!m.sites) return "";
  const key = (m.start && m.start.site) || m.sites[0];
  return SITES[key].name;
}

function renderMissions() {
  // The list scrolls on its own (style.css): keep where it was through the
  // redraw, then bring the selected mission into view if it isn't.
  const list = $("mission-list");
  const scrolled = list.scrollTop;
  list.innerHTML = MISSIONS.map((m, i) => {
    const heading = i === 0 || chapterOf(MISSIONS[i - 1]) !== chapterOf(m)
      ? `<li class="chapter-head">Chapter ${chapterOf(m)}: ${CHAPTER_NAMES[chapterOf(m)]}</li>` : "";
    const locked = !missionUnlocked(i);
    const won = progress.won[m.id];
    // The best medal; a ✓ for a mission won before awards existed.
    const mark = awardMark(m.id) || (won ? `✓${won !== "normal" ? ` ${DIFFICULTIES[won].name}` : ""}` : locked ? "🔒" : "");
    return `<li><button class="mission-btn ${m.id === shownMission ? "selected" : ""}" data-mission="${m.id}"
      ${locked ? `disabled title="Win ${MISSIONS[i - 1].name} to unlock"` : ""}>
      <span class="mnum">${i + 1}</span><span class="mname">${m.name}<span class="msite">${missionSiteName(m)}</span></span><span class="mmark">${mark}</span></button></li>`.replace(/^/, heading);
  }).join("");
  list.scrollTop = scrolled;
  const selected = list.querySelector(".mission-btn.selected");
  if (selected && typeof selected.scrollIntoView === "function") selected.scrollIntoView({ block: "nearest" });

  const ch = chapterOf(missionById(shownMission));
  $("difficulty").innerHTML = chapterComplete(ch)
    ? `<h4>Difficulty</h4><div class="diff-row">${DIFFICULTY_ORDER.map((k) =>
        `<button class="diff-btn ${k === progress.difficulty ? "selected" : ""}" data-difficulty="${k}"
          aria-pressed="${k === progress.difficulty}">${DIFFICULTIES[k].name}</button>`).join("")}</div>
       <p class="sub">${DIFFICULTIES[progress.difficulty].blurb}</p>`
    : `<p class="sub">🔒 Difficulty settings for chapter ${ch} unlock when you finish ${chapterLast(ch).name}.</p>`;
  $("difficulty").innerHTML += `<div class="tips-row"><button class="diff-btn ${progress.tips ? "selected" : ""}" data-tips="toggle"
      aria-pressed="${progress.tips}" title="Watney points things out the first time they matter">💡 Watney's tips: ${progress.tips ? "on" : "off"}</button></div>`;

  const m = missionById(shownMission);
  const diff = chosenDifficulty();
  if ($("briefing").dataset.mission !== m.id) $("briefing").scrollTop = 0;   // a new mission's briefing starts at its top
  $("briefing").dataset.mission = m.id;
  $("briefing").innerHTML = `
    <h3>${missionIndex(m.id) + 1}. ${m.name}</h3>
    <div class="sub">📍 ${missionSiteName(m) || "Somewhere on Mars"}</div>
    ${awardStripHtml(m.id, chapterComplete(ch) ? DIFFICULTY_ORDER : ["normal"], progress.won[m.id] !== undefined)}
    <div class="lesson">🔬 ${m.lesson}</div>
    <div class="story log">${m.briefing.map((p) => `<p>${p}</p>`).join("")}</div>
    <h4>To win</h4>
    <ul>${m.objectives.map((o) => `<li>${objectiveLabel(o)}</li>`).join("")}</ul>
    <h4>You lose if</h4>
    <ul><li>A crew member dies</li><li>Watney reaches the career radiation dose limit</li>${m.failures.map((f) => `<li>${failureLabel(f)}</li>`).join("")}</ul>
    <h4>Buildings</h4>
    <div class="chips">${BUILD_ORDER.filter((k) => missionAllows(m, k)).map((k) =>
      `<span class="chip">${BUILDINGS[k].icon} ${BUILDINGS[k].name}</span>`).join("")}</div>
    <h4>First moves</h4>
    <ul>${m.tips.map((t) => `<li>${t}</li>`).join("")}</ul>
    ${saveNote()}
    <div class="screen-actions">
      ${diff !== "normal" ? `<span class="badge">${DIFFICULTIES[diff].name}</span>` : ""}
      ${continueButton()}
      <button id="begin" class="${resumable() ? "" : "primary"}">${inMission ? "Abandon and begin ▶" : resumable() ? "New game ▶" : "Begin mission ▶"}</button>
    </div>`;
}

// A saved mission to continue, when none is running.
// A save that failed to continue (saveProblem) isn't offered again.
const resumable = () => !inMission && !saveProblem && !!(storedSave() || {}).save;
function continueButton() {
  if (!resumable()) return "";
  const { save } = storedSave();
  return `<button id="continue" class="primary">Continue: ${missionById(save.mission).name}, Sol ${save.sol}</button>`;
}
// Why a stored save can't be continued, if it can't.
function saveNote() {
  if (inMission) return "";
  const problem = saveProblem || (storedSave() || {}).error;
  return problem ? `<p class="sub warn-text">${problem}. Starting a mission replaces it.</p>` : "";
}

function continueMission() {
  leaveReplay();
  const stored = storedSave();
  if (!stored || !stored.save) return renderMissions();
  try {
    continueGame(stored.raw, stored.save.ui);
  } catch (e) {
    // restore() checks everything before it replaces the state, so the backdrop is untouched.
    saveProblem = e.name === "SaveError" ? e.message : SAVE_DAMAGED;
    return renderMissions();
  }
  saveProblem = null;
  progress.last = state.mission.id;
  saveProgress();
  savedSol = state.sol;
  hideScreen("missions");
  hideScreen("end");
  inMission = true;
}

function beginMission(id, seed) {
  leaveReplay();
  saveProblem = null;   // the new mission's save replaces the one that failed
  progress.last = id;
  saveProgress();
  newGame(id, seed);
  hideScreen("missions");
  hideScreen("end");
  inMission = true;
  saveProblem = null;
  writeSave();   // replaces any earlier save
}

$("intro-go").addEventListener("click", closeIntro);
$("missions-close").addEventListener("click", closeMissions);
$("missions").addEventListener("click", (e) => {
  const btn = e.target.closest("button");
  if (!btn) return;
  if (btn.dataset.mission) {
    shownMission = btn.dataset.mission;
    renderMissions();
    focusBegin();
  } else if (btn.dataset.tips) {
    progress.tips = !progress.tips;
    saveProgress();
    renderMissions();
  } else if (btn.dataset.difficulty) {
    progress.difficulty = btn.dataset.difficulty;
    saveProgress();
    renderMissions();
  } else if (btn.id === "begin") {
    beginMission(shownMission);
  } else if (btn.id === "continue") {
    continueMission();
  }
});
$("replay-load").addEventListener("click", () => $("replay-file").click());
$("replay-file").addEventListener("change", async (e) => {
  const file = e.target.files[0];
  e.target.value = "";   // so choosing the same file again still fires
  if (!file) return;
  try {
    watchReplay(readReplay(await file.text()));
  } catch (err) {
    $("replay-error").textContent = err.name === "ReplayError" ? `${err.message}.` : `${REPLAY_BAD}.`;
  }
});
$("btn-help").addEventListener("click", showIntro);
$("btn-missions").addEventListener("click", () => showMissions(state.mission.id));

// Escape closes an overlay when there's a running mission to go back to.
function screenKey(e) {
  if (e.key !== "Escape" || (!inMission && !replayView)) return;
  if (!$("intro").hidden) closeIntro();
  else if (!$("missions").hidden) closeMissions();
}

// ---------- End screen and debrief ----------
// Water and oxygen hints follow this mission's buildings: in Thin Air, the
// Habitats make no oxygen and drink no water.
const NEED_HINTS = {
  water: () => {
    const drinkers = ["habitat", "greenhouse"].filter((k) => buildingUnlocked(k) && spec(k).consumes.water)
      .map((k) => `${spec(k).name}s`);
    return `Water Extractors need power, and on ice they yield ${iceFactorText()}.` +
      (drinkers.length ? ` ${drinkers.join(" and ")} drink too.` : "");
  },
  food: "Only Greenhouses make food, and they need water and power. Build one early.",
  oxygen: () => spec("habitat").produces.oxygen
    ? "Habitats make oxygen from water and power. When either runs short, so does the air."
    : "This mission's Habitats make no oxygen, so the air comes from Oxygen Plants, which need only power. Build them for the crew you'll have, and keep them powered through the night.",
  radiation: "Exposure above 50% hurts the crew. Radiation Shields and regolith reinforcement bring it down, and flares push it up.",
  cold: "A Habitat that loses power cools fast at night, and the crew sleeping in it suffer. Keep Habitats at Critical priority, and bank enough power for the hours before dawn, when heating needs the most.",
  outside: "Everyone needs a bed for the night: two to a Habitat, or a seat in a ship on the pad or a rover docked beside the outpost. Crew who land by ship sleep aboard until it leaves; build their Habitat before it does.",
};
const DOSE_HINT = "Every percent of exposure adds to everyone's dose, and it never heals. Shield early, not just during flares: Radiation Shields and regolith over buildings bring the everyday exposure down.";

function lossDebrief(cause) {
  if (cause === "blackout") {
    return {
      text: `The batteries went flat on ${whenText(state.time)}, and the outpost went dark.`,
      hints: ["Solar Arrays stop at night and in dust storms. Bank power during the day with Battery Banks, or add generation."],
    };
  }
  if (cause === "stockBelow") {
    const f = state.mission.failures.find((x) => x.type === "stockBelow");
    const name = RESOURCES.find((r) => r.key === f.resource).name;
    return {
      text: `${name} at home fell below ${fmt(f.value)} on ${whenText(state.time)}.`,
      hints: [`If home can't make enough ${name.toLowerCase()} itself, bring it from an outpost that can: load a rover there, drive it home, and unload it.`,
        "Loading and unloading are instant, but the drive isn't, and the rover needs charge for the way back. Start the first trip early."],
    };
  }
  if (cause === "deadline") {
    const missing = state.mission.objectives.filter((o) => !objectiveMet(o));
    const hints = [`Still missing: ${missing.map((o) => `${objectiveLabel(o)} (${objectiveProgress(o)})`).join("; ")}.`,
      "The objective list in the HUD shows how far along you are."];
    // A ship still on bare ground after a pioneer landing: stranded.
    const stranded = state.ships.find((sh) => sh.status === "landed" && sh.pioneer && !state.sites[sh.site].tiles[sh.pad].building);
    const parked = missing.some((o) => o.type === "crewHome") &&
      state.vehicles.some((v) => crewIn(v).length && dockOf(v) === homeOutpost());
    if (parked) hints.splice(1, 0, "Crew aboard a rover parked at home aren't home until they get out: select the rover and press Leave.");
    const unmanned = missing.some((o) => o.type === "outposts" && o.crewed) &&
      state.vehicles.some((v) => crewIn(v).length && dockOf(v) && !crewAt(dockOf(v)).length);
    if (unmanned) hints.splice(1, 0, "Crew aboard a rover parked at an outpost don't make it crewed: someone has to step out and live there. Select the rover and press Leave.");
    if (stranded) hints.unshift(`${shipName(stranded)} is stranded on bare ground at ${siteLabel(stranded.site)}. A pioneer landing has to carry what it takes to build a Control Center beside the ship and a Landing Pad under it: at least 70 materials.`);
    return { text: `Sol ${state.sol} started and the mission wasn't done.`, hints };
  }
  if (cause === "dosecap") {
    const o = state.stats.overdosed;
    return {
      text: `${o.name}'s radiation dose passed ${Math.round(o.share * 100)}% of the career limit on ${whenText(o.time)}, and NASA called the mission off.`,
      hints: [DOSE_HINT, "Each flare adds a step to everyone's dose. Exposure close to zero between flares leaves room for them."],
    };
  }
  if (cause === "dose") {
    const last = state.stats.left[state.stats.left.length - 1];
    const others = state.stats.left.slice(0, -1).map((l) => l.name);
    return {
      text: `Watney reached the career radiation dose limit on ${whenText(last.time)}, and NASA called the mission off.` +
        (others.length ? ` ${others.join(" and ")} had already gone home for the same reason.` : ""),
      hints: [DOSE_HINT],
    };
  }
  // Health: name who died, and the cause that did the most harm.
  const [worst] = Object.entries(state.stats.damage).sort((a, b) => b[1] - a[1])[0];
  const first = state.stats.firstEmpty[worst];
  const what = worst === "radiation" ? "radiation exposure"
    : worst === "cold" ? "the cold in a Habitat that lost its heating"
    : worst === "outside" ? "nights spent outside with no bed" : `running out of ${worst}`;
  const lost = state.stats.lost;
  const who = lost ? `${lost.name} didn't make it` : "The crew didn't make it";
  const hint = NEED_HINTS[worst];
  const dosed = state.crewMembers.find((m) => lost && m.name === lost.name);
  // Lost aboard a rover or a ship, a supply ran out in its hold, not at the
  // outpost: how an outpost makes it is beside the point.
  const aboard = dosed && ["vehicle", "ship"].includes(dosed.location.kind) && ["water", "food", "oxygen"].includes(worst);
  // The rates hint is about stores: no help with beds, a cold Habitat or radiation.
  const ratesHint = ["outside", "cold", "radiation"].includes(worst) ? [] : ["A big stockpile means nothing if it's falling fast. Watch the rates."];
  const hints = [...(aboard ? [] : [typeof hint === "function" ? hint() : hint]), ...ratesHint];
  if (dosed && dosed.location.kind === "ship") {   // aboard a ship, on its supplies
    hints.unshift(`${lost.name} was aboard ${shipName(state.ships[dosed.location.ship])}, living on what it carried. A ship that can't take off, or has nowhere to step out to, needs supplies for as long as that takes.`);
  }
  if (dosed && dosed.location.kind === "vehicle") {   // lost out on the road
    hints.unshift(worst === "cold"
      ? `${lost.name} was out in a rover whose battery went flat, and the cabin froze. Keep charge for the heater and the way home: parked away from the outpost, a rover only charges in daylight.`
      : `${lost.name} was out in a rover. Pack supplies for the whole trip, there and back, with a margin: the rover panel says how long they'll last.`);
  }
  if (dosed && dosed.dose > 0.25 * DOSE_LIMIT) {
    hints.push(`Radiation dose had already cut ${lost.name}'s maximum health to ${Math.round(maxHealth(dosed))}. The most exposed crew are the most fragile.`);
  }
  return {
    text: `${who}. Most of the harm came from ${what}` +
      (first !== undefined ? `, which ${worst === "cold" ? "first set in" : worst === "outside" ? "began" : "first ran out"} on ${whenText(first)}.` : "."),
    hints,
  };
}

// Show the end screen. Called by the frame loop once the simulation has set
// state.over and state.endCause.
function endGame(result, cause) {
  inMission = false;
  clearSave();
  selectTile(null);
  const m = state.mission;
  const i = missionIndex(m.id);
  const win = result === "win";
  const wasComplete = chapterComplete(chapterOf(m));
  if (win) recordWin(m.id, state.difficulty);
  // The award (js/awards.js): every ending scores; a win's medal is kept if
  // it's the best at this difficulty, unless this is a debug game.
  const recordable = !!(scoreTracker && scoreTracker.recordable);
  const scored = finishScoring();
  const record = scored && scored.medal && recordable ? recordAward(scored) : null;
  stopScoring();
  $("end-award").innerHTML = awardBlockHtml(scored, record);
  renderShareRow(scored, record);   // js/share.js: a recorded win only

  const evacuated = result === "evacuated";
  $("end-title").textContent = `${win ? "🎉 MISSION SUCCESS" : evacuated ? "🚀 EVACUATED" : "💀 MISSION FAILED"}: ${m.name}`;
  let debrief;
  if (evacuated) {
    $("end-text").textContent = `On ${whenText(state.time)}, the whole crew lifted off for the station in orbit. Everyone's alive, and the outposts are left to run themselves.`;
    debrief = `<div class="lesson">🔬 A fuelled ship on a pad is a lifeboat. Getting everyone off Mars is a partial success: nobody died.</div>`;
  } else if (win) {
    $("end-text").textContent = i === MISSIONS.length - 1
      ? `Watney's outpost survived until Sol ${state.sol}, and its science earned ${fmt(state.creditsEarned)} credits. NASA is sending a ride home!`
      : `Mission complete on Sol ${state.sol}.`;
    debrief = `<div class="lesson">🔬 ${m.lesson}</div>` +
      (!wasComplete && chapterComplete(chapterOf(m))
        ? `<p class="unlock">🏆 Chapter ${chapterOf(m)} complete! Its difficulty settings are now unlocked in the mission screen.</p>` : "");
  } else {
    const d = lossDebrief(cause);
    $("end-text").textContent = d.text;
    debrief = `<h4>What to try</h4><ul>${d.hints.map((h) => `<li>${h}</li>`).join("")}</ul>`;
  }
  $("end-debrief").innerHTML = debrief;
  $("end-stats").textContent =
    `${DIFFICULTIES[state.difficulty].name} · Buildings: ${state.outposts.reduce((n, o) => n + o.tiles.length, 0)} · Credits earned: ${fmt(state.creditsEarned)} · ` +
    `Radiation: ${Math.round(homeOutpost().radiation)}% · Highest dose: ${Math.round(100 * Math.max(0, ...state.crewMembers.map((m) => m.dose)) / DOSE_LIMIT)}% of the limit · ` +
    `Seed ${state.seed}`;
  const next = win && i < MISSIONS.length - 1 ? MISSIONS[i + 1] : null;
  $("end-next").hidden = !next;
  $("end").hidden = false;
  // The dialog takes focus, not a button: the end screen appears on its own,
  // often mid-keypress, and Space (pause) on a focused Retry would restart the
  // mission at once. Tab reaches the buttons.
  $("end").querySelector(".endbox").focus({ preventScroll: true });
}

$("end-retry").addEventListener("click", () => beginMission(state.mission.id, state.seed));
$("end-watch").addEventListener("click", () => watchReplay(readReplay(replayOf(state))));
$("end-save-replay").addEventListener("click", downloadReplay);
$("end-missions").addEventListener("click", () => { hideScreen("end"); showMissions(state.mission.id); });
$("end-next").addEventListener("click", () => {
  hideScreen("end");
  showMissions(MISSIONS[missionIndex(state.mission.id) + 1].id);
});

// ---------- Replays ----------
// Watching a mission again from its seed and command log (js/commands.js).
// The replay plays like a mission, at its own speed, with a bar of controls
// where the build panel goes. It never touches campaign progress or the saved
// game: a replay that ends shows no end screen, and a mission in progress is
// saved before a replay replaces it on screen.
const SEEK_STEPS_PER_FRAME = 3000;

function watchReplay(replay) {
  if (inMission) writeSave();   // so the mission screen offers to continue it afterwards
  inMission = false;
  startPlayback(replay);
  resetView();
  replayView = { dragging: false, seeking: null };
  hideScreen("missions");
  hideScreen("end");
  $("replay-error").textContent = "";
  $("replay-title").textContent = `▶ Replay: ${missionById(replay.mission).name}`;
  $("replay-scrub").max = replay.end.tick;
  $("replay-bar").hidden = false;
  say(`Watching a replay of ${missionById(replay.mission).name}: ${DIFFICULTIES[replay.difficulty].name}, seed ${replay.seed}.`, "good");
  updateReplayBar();
  updateHud();
}

// Back to the game: the replay goes, and the mission screen comes back.
function stopReplay() {
  // A replay of the run just finished hands on to the next mission, as the end
  // screen's Next mission would, once it's unlocked. Any other replay goes back
  // to its own mission.
  const i = missionIndex(state.mission.id);
  const next = state.mission.id === progress.last && i + 1 < MISSIONS.length && missionUnlocked(i + 1)
    ? MISSIONS[i + 1].id : state.mission.id;
  leaveReplay();
  newGame(progress.last);   // the backdrop behind the mission screen
  showMissions(next);
}

function leaveReplay() {
  if (!replayView) return;
  stopPlayback();
  replayView = null;
  $("replay-bar").hidden = true;
}

// Jump to a tick, spread over frames by the frame loop (js/main.js).
function seekReplay(tick) {
  replayView.seeking = Math.max(0, Math.min(playback.replay.end.tick, tick));
  selectTile(null);
  ui.hovered = null;   // a jump back makes a new state, and its tiles are new objects
}

const REPLAY_ENDINGS = { win: "the mission was won", lose: "the mission was lost", evacuated: "the crew evacuated to the station" };

function updateReplayBar() {
  if (!replayView) return;
  const { replay, diverged } = playback;
  const end = replay.end.tick;
  $("replay-where").textContent = `Sol ${state.sol} · ${Math.round((100 * state.tick) / Math.max(1, end))}% through`;
  const over = playbackStatus() !== "playing";   // at the end, or gone its own way: nothing left to play
  $("replay-play").textContent = ui.paused || over ? "▶ Play" : "⏸ Pause";
  $("replay-play").disabled = over;
  for (const b of $("replay-bar").querySelectorAll("[data-x]")) b.classList.toggle("selected", Number(b.dataset.x) === ui.speed);
  if (!replayView.dragging) $("replay-scrub").value = replayView.seeking ?? state.tick;
  $("replay-status").className = diverged ? "sub crit-text" : "sub";
  $("replay-status").textContent = diverged ? `${diverged.reason}. It went differently on Sol ${diverged.sol}.`
    : replayView.seeking !== null ? `Catching up… Sol ${state.sol}`
    : playbackStatus() === "done" ? `End of the replay${replay.end.result ? `: ${REPLAY_ENDINGS[replay.end.result] || "the mission ended"}` : ""}.`
    : "";
}

$("replay-stop").addEventListener("click", stopReplay);
$("replay-bar").addEventListener("click", (e) => {
  const btn = e.target.closest("button");
  if (!btn || !replayView) return;
  if (btn.id === "replay-play") ui.paused = !ui.paused;
  else if (btn.dataset.x) ui.speed = Number(btn.dataset.x);
  updateReplayBar();
});
$("replay-scrub").addEventListener("input", (e) => {
  if (!replayView) return;
  replayView.dragging = true;
  seekReplay(Number(e.target.value));
});
$("replay-scrub").addEventListener("change", () => { if (replayView) replayView.dragging = false; });

// Download the mission just played as a replay file.
function downloadReplay() {
  const replay = replayOf(state);
  const url = URL.createObjectURL(new Blob([JSON.stringify(replay)], { type: "application/json" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = `mwoe-replay-${replay.mission}-${replay.seed}.json`;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 0);
}
