// Entry point: setup, main loop, input.

// `?seed=N` replays a map and event sequence for missions without a fixed seed.
const URL_SEED = (() => {
  const v = new URLSearchParams(location.search).get("seed");
  return v !== null && /^\d+$/.test(v) ? Number(v) >>> 0 : null;
})();

function randomSeed() {
  return crypto.getRandomValues(new Uint32Array(1))[0];
}

// Start a mission. The seed is the mission's own, or the URL's, or fresh.
function newGame(missionId, seed) {
  const mission = missionById(missionId);
  if (seed === undefined) seed = mission.seed ?? URL_SEED ?? randomSeed();
  createState(mission, seed, chosenDifficulty());
  resetView();
  say(WATNEY_LINES.start, "good");
  updateHud();
}

// Carry on from a save (see js/save.js). Throws a SaveError if it can't.
// `saved` is the save's UI part: the tips already shown, so they don't repeat.
function continueGame(json, saved) {
  restore(json);
  resetView();
  for (const id of (saved && saved.tipsShown) || []) tipsShown.add(id);
  say(`Sol ${state.sol}. Picking up where I left off.`, "good");
  updateHud();
}

// Everything on screen that belonged to the last mission.
function resetView() {
  ui.speed = 1;
  ui.paused = false;
  ui.hovered = null;     // a tile of the last mission's map
  astronauts.length = 0;
  $("messages").innerHTML = "";
  endShown = false;
  resetTips();
  hideScreen("end");
  selectTile(null);
  recentre(0);           // the view starts on the outpost
}

let endShown = false;          // the end screen for this mission has been shown
let lastFrame = performance.now();
let hudTimer = 0;
let simAccumulator = 0;       // game seconds owed to the simulation
const FRAME_MS = 1000 / 30;   // cap at 30 fps: the scene is calm, this halves the work

function frame(now) {
  // Skip this display refresh if a 30 fps frame isn't due yet (2 ms tolerance).
  if (now - lastFrame < FRAME_MS - 2) {
    requestAnimationFrame(frame);
    return;
  }
  const realDt = Math.min(0.1, (now - lastFrame) / 1000);
  lastFrame = now;

  // Fixed timestep: bank this frame's game time, then run whole steps. A
  // replay steps through playback; a jump along its timeline runs headless,
  // a few thousand steps a frame, so the page stays responsive.
  if (replayView && replayView.seeking !== null) {
    if (seekPlayback(replayView.seeking, SEEK_STEPS_PER_FRAME)) replayView.seeking = null;
    simAccumulator = 0;
  } else if (!ui.paused && !state.over && !screenOpen()) {
    simAccumulator += realDt * ui.speed;
    while (simAccumulator >= SIM_STEP && !state.over) {
      if (playback) {
        if (stepPlayback() !== "playing") { simAccumulator = 0; break; }
      } else updateGame();
      simAccumulator -= SIM_STEP;
    }
    updateAstronauts(realDt * ui.speed);
    autosave();   // once a sol, as each one starts
  } else {
    simAccumulator = 0;
  }
  drainOutbox();
  if (state.over && !endShown) {
    endShown = true;
    if (!playback) endGame(state.over, state.endCause);   // a replay's ending changes no progress
  }
  render(now / 1000);

  hudTimer -= realDt;
  if (hudTimer <= 0) {
    hudTimer = 0.2;
    updateHud();
    updateReplayBar();
  }
  requestAnimationFrame(frame);
}

canvas.addEventListener("mousemove", (e) => {
  ui.hovered = tileFromPixel(e.clientX, e.clientY);
  canvas.style.cursor = ui.hovered && (ui.hovered.building || canPlaceOn(focusSite(), ui.hovered)) ? "pointer" : "default";
});
canvas.addEventListener("mouseleave", () => { ui.hovered = null; });
canvas.addEventListener("click", (e) => {
  if (state.over || playback) return;   // a replay is for watching
  selectTile(tileFromPixel(e.clientX, e.clientY));
});
canvas.addEventListener("contextmenu", (e) => {
  e.preventDefault();
  selectTile(null);
});

window.addEventListener("keydown", (e) => {
  if (screenOpen()) return screenKey(e);
  if (e.code === "Space") { ui.paused = !ui.paused; e.preventDefault(); }
  else if (e.key === "1") ui.speed = 1;
  else if (e.key === "2") ui.speed = 2;
  else if (e.key === "3") ui.speed = 4;
  else if (e.key === "4" && playback) ui.speed = 16;
  else if (e.key === "Escape") selectTile(null);
  else if (e.key === "h" || e.key === "H" || e.key === "?") showIntro();
  else if (e.key === "m" || e.key === "M") showMissions(state.mission.id);
  updateHud();
});

window.addEventListener("resize", resizeCanvas);

// Save when the tab is hidden or closed: switching away, closing it, or the
// browser discarding it.
document.addEventListener("visibilitychange", () => { if (document.visibilityState === "hidden") writeSave(); });
window.addEventListener("pagehide", writeSave);

buildHud();
newGame(progress.last);   // the backdrop behind the first screen
resizeCanvas();
recentre(0);              // now the screen's size is known
if (progress.seenIntro) showMissions();
else showIntro();
loadReplayFromUrl();
requestAnimationFrame(frame);

// `?replay=<url>` plays a replay file from a link, for sharing one.
async function loadReplayFromUrl() {
  const from = new URLSearchParams(location.search).get("replay");
  if (!from) return;
  try {
    const url = new URL(from, location.href);
    if (url.protocol !== "https:" && url.protocol !== "http:") throw new ReplayError(REPLAY_BAD);
    const response = await fetch(url);
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    watchReplay(readReplay(await response.text()));
  } catch (err) {
    if (!progress.seenIntro) return;   // the intro is showing; leave it be
    $("replay-error").textContent = err.name === "ReplayError" ? `${err.message}.` : "Couldn't load the replay from that link.";
    showMissions();
  }
}
