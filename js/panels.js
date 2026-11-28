// The sites panel and focus (D3): every site the mission knows, with its
// outposts and what needs attention, and switching the view between them.
// UI only: focus never changes the simulation.
//
// The panel is a drawer on the left (Tab, or the HUD's 🛰️ button). Each site
// has a thumbnail, drawn by drawSiteThumb() in js/render.js, its local time,
// crew and the share explored, then its outposts, each with its worst store,
// and badges for what's wrong. Clicking a site shows it; clicking an outpost
// shows it and brings its stores into the HUD.

let sitesOpen = false;
let sitesKey = "";

function toggleSitesPanel(open = !sitesOpen) {
  sitesOpen = open;
  $("sites-panel").hidden = !open;
  sitesKey = "";
  updateSitesPanel();
}

// ---------- Focus ----------

// Show a site: its view where the player left it, or centred on its outpost,
// or its landing zone if nobody has been there. The HUD follows an outpost there.
function focusSiteIndex(i) {
  if (!state.sites[i]) return;
  if (i !== ui.site) {
    // The point at the centre of the view, in hexes, so it holds when a resize changes the hex size.
    ui.pans[ui.site] = { x: (view.x + (view.area.left + view.area.right) / 2) / view.size, y: (view.y + (view.area.top + view.area.bottom) / 2) / view.size };
    ui.site = i;
    astronauts.length = 0;   // the figures belong to the site in view
    selectTile(null);
    ui.follow = null;
    layoutView();
    const here = liveOutposts().filter((o) => o.site === i);
    if (here.length && focusOutpost().site !== i) ui.outpost = here[0].id;
    const pan = ui.pans[i];
    if (pan) panTo(pan.x * view.size, pan.y * view.size, 0);
    else if (here.length) recentre(0);
    else {
      const site = state.sites[i];
      const at = Object.hasOwn(SITES, site.id) ? SITES[site.id].landingZone : [Math.floor(site.cols / 2), Math.floor(site.rows / 2)];
      panToTile(tileAt(site, at[0], at[1]), 0);
    }
  }
  sitesKey = "";
  updateHud();
}

// Show an outpost: its site, its stores in the HUD, and the view on it.
function focusOutpostId(id) {
  const o = state.outposts[id];
  focusSiteIndex(o.site);
  ui.outpost = id;
  ui.hudRover = null;
  recentre();
  sitesKey = "";
  updateHud();
}

// Show a place a message is about: its site, and its tile, which brings the
// outpost there into focus if it's a building.
function focusPlace(where) {
  focusSiteIndex(where.site);
  if (where.tile === undefined) return;
  const t = state.sites[where.site].tiles[where.tile];
  const o = t.building && outpostOf(focusSite(), t);
  if (o) { ui.outpost = o.id; ui.hudRover = null; }
  panToTile(t);
  updateHud();
}

// A ship has just lifted off on a hop: show where it's going, so the player
// sees it come down there. Its pad (or the landing zone) blinks on the way,
// and it lands from `landedAt`. A flight to the station stays put.
function followHop(ship) {
  if (!ship || ship.status !== "hop") return;
  focusPlace({ site: ship.site, tile: ship.pad });
}

// Show where a crew member is: their outpost, or their rover.
function focusMember(arrival) {
  const m = memberByArrival(arrival);
  if (!m) return;
  if (m.location.kind === "vehicle") {
    const v = state.vehicles[m.location.vehicle];
    focusSiteIndex(v.site);
    selectVehicle(v.id);
    panToTile(vehicleTile(v));
  } else if (m.location.kind === "ship") {   // aboard: their ship's pad, on the site it's at or bound for
    const ship = state.ships[m.location.ship];
    focusSiteIndex(ship.site);
    if (ship.pad !== null) { const t = state.sites[ship.site].tiles[ship.pad]; selectTile(t); panToTile(t); }
  } else focusOutpostId(outpostById(m.location.outpost).id);
}

// ---------- The panel ----------

const siteName = (site) => (Object.hasOwn(SITES, site.id) ? SITES[site.id].name : "Mars");

// What the panel says about a site, as data: tested without a browser.
function siteSummary(i) {
  const site = state.sites[i];
  const outposts = liveOutposts().filter((o) => o.site === i);
  const rovers = state.vehicles.filter((v) => v.site === i);
  // A landed ship counts too: after a pioneer landing its crew are the only
  // people at the site until they found an outpost.
  const ships = state.ships.filter((sh) => sh.site === i && sh.status === "landed");
  const crew = outposts.reduce((n, o) => n + crewAt(o).length, 0) + rovers.reduce((n, v) => n + crewIn(v).length, 0)
    + ships.reduce((n, sh) => n + crewAboardShip(sh).length, 0);
  const t = localSolTime(site);
  const storm = hasEffect(site, "dust") ? "storm" : forecast(site) !== null ? "forecast" : null;
  return {
    name: siteName(site),
    reached: outposts.length > 0 || rovers.length > 0 || ships.length > 0,
    time: `Sol ${localSol(site)} ${dayPhase(t).split(" ")[0]} ${clockText(t)}`,
    crew,
    explored: Math.round(exploredShare(site) * 100),
    storm,
    driving: rovers.some((v) => v.route),
    inbound: state.ships.filter((sh) => sh.site === i && ["inbound", "orbit", "hop"].includes(sh.status)).length,
    outposts: outposts.map((o) => {
      const worst = ["water", "food", "oxygen", "power"]
        .map((k) => ({ k, status: resourceStatus(o, k), left: timeLeft(o, k) }))
        .filter((x) => x.status !== "good")
        .sort((a, b) => a.left - b.left)[0] || null;
      return {
        id: o.id, name: o.name, crew: crewAt(o).length, worst,
        damaged: buildings(o).some((b) => b.building.disabled > 0),
        bedless: (() => { const beds = assignBeds(o); return crewAt(o).filter((m) => !beds.get(m)).length; })(),
      };
    }),
  };
}

function siteEntryHtml(i, s) {
  const badges = [
    s.storm === "storm" ? `<span class="badge" title="Dust storm">🌪️</span>` : s.storm === "forecast" ? `<span class="badge" title="Dust storm forecast">📡🌪️</span>` : "",
    s.driving ? `<span class="badge" title="A rover is driving">🚙</span>` : "",
    s.inbound ? `<span class="badge" title="A ship is on its way">🚀</span>` : "",
  ].join("");
  const outposts = s.outposts.map((o) => {
    const worst = o.worst ? `<span class="${o.worst.status === "crit" ? "crit-text" : "warn-text"}">${ICON[o.worst.k]} ${o.worst.left <= 0.01 || !Number.isFinite(o.worst.left) ? "empty" : `${Math.ceil(o.worst.left)}s`}</span>` : "✓";
    return `<div class="site-outpost ${o.id === focusOutpost().id ? "focus" : ""}" data-outpost="${o.id}">
      🏠 ${o.name} · 👨‍🚀 ${o.crew} · ${worst}${o.damaged ? ` <span title="Damaged, waiting for repair">🔧</span>` : ""}${o.bedless ? ` <span title="${o.bedless} without a bed: they spend the nights outside">🛏️ ${o.bedless}</span>` : ""}</div>`;
  }).join("");
  return `<div class="site-entry ${i === ui.site ? "focus" : ""}" data-site="${i}">
    <canvas class="site-thumb" data-thumb="${i}"></canvas>
    <div class="site-head"><b>${s.name}</b> ${badges}</div>
    <div class="small">${s.reached ? `${s.time} · 👨‍🚀 ${s.crew} · ${s.explored}% explored` : `${s.time} · Not yet reached`}</div>
    ${outposts}</div>`;
}

// Redraw the panel when what it says changes, and its thumbnails once a second.
let thumbsAt = -Infinity;
function updateSitesPanel(now = performance.now()) {
  if (!sitesOpen) return;
  const box = $("sites-list");
  const summaries = state.sites.map((_, i) => siteSummary(i));
  const html = summaries.map((s, i) => siteEntryHtml(i, s)).join("");
  if (html !== sitesKey) {
    setHtml(box, html);   // morphed in place, so a click isn't lost to a redraw (js/ui.js)
    sitesKey = html;
    thumbsAt = -Infinity;
  }
  if (now - thumbsAt < 1000 || typeof drawSiteThumb !== "function") return;
  thumbsAt = now;
  for (const c of box.querySelectorAll("canvas[data-thumb]")) drawSiteThumb(state.sites[Number(c.dataset.thumb)], c);
}

$("sites-list").addEventListener("click", (e) => {
  const row = e.target.closest("[data-outpost]");
  if (row) return focusOutpostId(Number(row.dataset.outpost));
  const entry = e.target.closest("[data-site]");
  if (entry) focusSiteIndex(Number(entry.dataset.site));
});
$("btn-sites").addEventListener("click", () => toggleSitesPanel());
$("sites-close").addEventListener("click", () => toggleSitesPanel(false));

// The crew roster: click a member to see where they are.
$("roster").addEventListener("click", (e) => {
  const row = e.target.closest("[data-member]");
  if (row) focusMember(Number(row.dataset.member));
});
