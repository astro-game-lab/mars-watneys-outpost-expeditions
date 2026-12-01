// Entry point: setup, main loop, input.

// `?seed=N` replays a map and event sequence for missions without a fixed seed.
const URL_SEED = (() => {
  const v = new URLSearchParams(location.search).get("seed");
  return v !== null && /^\d+$/.test(v) ? Number(v) >>> 0 : null;
})();

// `?debugsite=<site>[,<site>…]` plays every mission at real sites from
// js/sites.js, the first one home ("big" means Acidalia), with rovers and
// pads allowed, so they can be tried before the chapters that bring them.
// A debug game's replay won't play back: playback rebuilds the mission as it
// really is.
// `?debugpads` sends supply drops and crew by ship, onto Landing Pads, in
// every mission (and unlocks pads), so deliveries can be tried before chapter 3.
const DEBUG_PADS = new URLSearchParams(location.search).has("debugpads");
const DEBUG_SITES = (() => {
  const v = new URLSearchParams(location.search).get("debugsite");
  if (!v) return null;
  const keys = v.split(",").map((k) => (k === "big" ? "acidalia" : k)).filter((k) => Object.hasOwn(SITES, k));
  return keys.length ? keys : null;
})();

function randomSeed() {
  return crypto.getRandomValues(new Uint32Array(1))[0];
}

// Start a mission. The seed is the mission's own, or the URL's, or fresh.
function newGame(missionId, seed) {
  const mission = missionById(missionId);
  if (seed === undefined) seed = mission.seed ?? URL_SEED ?? randomSeed();
  // `?debugsite` replaces the mission's sites, but keeps the one its camp is
  // on: the camp can't be placed without it.
  const campSite = mission.camp && mission.camp.site;
  const debugSites = DEBUG_SITES && campSite && !DEBUG_SITES.includes(campSite) ? [...DEBUG_SITES, campSite] : DEBUG_SITES;
  const debug = debugSites ? { map: null, sites: debugSites, rovers: true, pads: true } : {};
  if (DEBUG_PADS) Object.assign(debug, { pads: true, deliveries: "pad" });
  createState({ ...mission, ...debug }, seed, chosenDifficulty(mission.id));
  startScoring(!debugSites && !DEBUG_PADS);   // a debug game scores but records nothing
  resetView();
  const n = ["", "one", "two", "three", "four", "five", "six", "seven", "eight"][state.crew] || String(state.crew);
  say(state.crew > 1 ? WATNEY_LINES.startCrew.replace("{n}", n) : WATNEY_LINES.start, "good");
  updateHud();
}

// Carry on from a save (see js/save.js). Throws a SaveError if it can't.
// `saved` is the save's UI part: the tips already shown, so they don't repeat.
function continueGame(json, saved) {
  restore(json);
  resumeScoring(saved && saved.score);   // a save from before awards has no score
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
  ui.follow = null;      // a rover of the last mission
  ui.outpost = 0;        // its home
  ui.site = state.sites.indexOf(homeSite());
  ui.pans = {};
  ui.order = {};
  if (typeof closeWorldMap === "function") closeWorldMap();
  $("orders").hidden = true;
  toggleSitesPanel(sitesOpen);   // redraw for this mission's sites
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
  panHeldKeys(realDt);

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
      } else {
        updateGame();
        stepScoring();
      }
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
    updateSitesPanel();
    if (!$("orders").hidden) renderOrderTotal();
  }
  requestAnimationFrame(frame);
}

// ---------- Map input ----------
// A press and release on the map is a click, and selects a tile, as it always
// has. A press that moves more than DRAG_PX first pans the map instead, so a
// pan never turns into a build by accident.
const DRAG_PX = 5;
let press = null;   // { id, x, y, camX, camY, dragging } while a button is down on the map

function updateCursor(t) {
  canvas.style.cursor = press && press.dragging ? "grabbing"
    : ui.driving && !playback ? "crosshair"
    : t && !playback && (t.building || vehicleOn(focusSite(), t) || canPlaceOn(focusSite(), t)) ? "pointer"
    : pannable() ? "grab" : "default";
}

// A click on the map: in drive mode it picks the destination; on a rover it
// selects the rover; anywhere else it selects the tile.
function clickMap(t) {
  const v = t && vehicleOn(focusSite(), t);
  if (ui.driving && t && !v) {
    ui.target = t;
    return renderPanel();
  }
  if (v) return selectVehicle(v.id);
  selectTile(t);
}

canvas.addEventListener("pointerdown", (e) => {
  if (e.button !== 0) return;
  press = { id: e.pointerId, x: e.clientX, y: e.clientY, camX: view.x, camY: view.y, dragging: false };
  canvas.setPointerCapture(e.pointerId);
});
canvas.addEventListener("pointermove", (e) => {
  if (press && e.pointerId === press.id) {
    const dx = e.clientX - press.x, dy = e.clientY - press.y;
    if (!press.dragging && pannable() && Math.abs(dx) + Math.abs(dy) > DRAG_PX) press.dragging = true;
    if (press.dragging) {
      view.anim = null;
      ui.follow = null;   // the player has taken the view

      setCamera(press.camX - dx, press.camY - dy);
      ui.hovered = null;
      return updateCursor(null);
    }
  }
  ui.hovered = tileFromPixel(e.clientX, e.clientY);
  updateCursor(ui.hovered);
});
canvas.addEventListener("pointerup", (e) => {
  if (!press || e.pointerId !== press.id) return;
  const dragged = press.dragging;
  press = null;
  if (!dragged && !state.over && !playback) clickMap(tileFromPixel(e.clientX, e.clientY));   // a replay is for watching
  ui.hovered = tileFromPixel(e.clientX, e.clientY);
  updateCursor(ui.hovered);
});
canvas.addEventListener("pointercancel", () => { press = null; });
canvas.addEventListener("pointerleave", () => { if (!press) ui.hovered = null; });

// The minimap: click to glide there, drag to follow the pointer.
let miniDrag = null;
minimap.addEventListener("pointerdown", (e) => {
  miniDrag = e.pointerId;
  minimap.setPointerCapture(e.pointerId);
  panToMinimap(e, 200);
});
minimap.addEventListener("pointermove", (e) => { if (miniDrag === e.pointerId) panToMinimap(e, 0); });
minimap.addEventListener("pointerup", () => { miniDrag = null; });

// Arrow keys and WASD pan: a press moves the view a fifth of the screen, and
// holding the key keeps it moving. Home recentres on the outpost.
const PAN_KEYS = {
  ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1],
  a: [-1, 0], d: [1, 0], w: [0, -1], s: [0, 1],
};
const PAN_HOLD_MS = 250;     // a key held this long starts gliding
const PAN_SPEED = 0.9;       // screen widths a second while gliding
const panKeys = new Map();   // key → { dir, since }
const panKey = (e) => (e.key.length === 1 ? e.key.toLowerCase() : e.key);

function panHeldKeys(dt) {
  const now = performance.now();
  let dx = 0, dy = 0;
  for (const { dir, since } of panKeys.values()) {
    if (now - since < PAN_HOLD_MS) continue;
    dx += dir[0];
    dy += dir[1];
  }
  if (dx || dy) panBy(dx * PAN_SPEED * window.innerWidth * dt, dy * PAN_SPEED * window.innerWidth * dt);
}
window.addEventListener("keyup", (e) => panKeys.delete(panKey(e)));
window.addEventListener("blur", () => panKeys.clear());
// Right-click does what Esc does: leave drive mode, or close the panel.
canvas.addEventListener("contextmenu", (e) => {
  e.preventDefault();
  if (ui.driving) cancelDriveMode();
  else selectTile(null);
});

window.addEventListener("keydown", (e) => {
  if (screenOpen()) return screenKey(e);
  // The replay timeline keeps its own keys (arrows, Home, End, Page Up and
  // Down), and every other key still works; a checkbox (Follow) takes none.
  const field = e.target.closest && e.target.closest('input:not([type="checkbox"]), select, textarea');
  if (field && (field.type !== "range" || /^(Arrow|Page)|^(Home|End)$/.test(e.key))) return;
  const dir = PAN_KEYS[panKey(e)];
  if (dir) {
    e.preventDefault();
    if (!e.repeat && pannable()) {
      ui.follow = null;
      // From where a pan in progress is heading, so quick taps add up.
      const step = window.innerWidth / 5, x = view.anim ? view.anim.toX : view.x, y = view.anim ? view.anim.toY : view.y;
      panTo(x + (view.area.left + view.area.right) / 2 + dir[0] * step,
        y + (view.area.top + view.area.bottom) / 2 + dir[1] * step, 200);
      panKeys.set(panKey(e), { dir, since: performance.now() });
    }
    return;
  }
  if (e.key === "Home") {   // back to the outpost in the HUD, on its own site
    ui.follow = null;
    if (focusOutpost().site !== ui.site) focusOutpostId(focusOutpost().id);
    else recentre();
    e.preventDefault();
    return;
  }
  // The order screen and the world map sit over the map: Escape closes the
  // one on top, and nothing opens behind them.
  const ordering = !$("orders").hidden;
  if (e.key === "Escape" && (ordering || worldmap.open)) {
    if (ordering) $("orders").hidden = true;
    else closeWorldMap();
    return;
  }
  if (e.key === "Tab") { e.preventDefault(); if (!ordering && !worldmap.open) toggleSitesPanel(); return; }
  if (e.key === "g" || e.key === "G") { if (!ordering) toggleWorldMap(); return; }
  if (e.code === "Space") { ui.paused = !ui.paused; e.preventDefault(); }
  else if (e.key === "1") ui.speed = 1;
  else if (e.key === "2") ui.speed = 2;
  else if (e.key === "3") ui.speed = 4;
  else if (e.key === "4" && playback) ui.speed = 16;
  else if (e.key === "Escape") { if (ui.driving) cancelDriveMode(); else selectTile(null); }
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
