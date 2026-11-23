// The world map (step 22): Mars from MOLA topography (assets/worldmap.webp,
// equirectangular, centred on 0° longitude), with the mission's sites, the
// night side, and ships hopping between sites along great-circle arcs. Opened
// with G, the sites panel's 🌍 button, or a ship's *Pick on the map*, where a
// click on a site shows the hop there and offers to fly it.
//
// Render only: it reads the state, and changes it only through act().

const worldmap = { open: false, ship: null, picked: null };   // ship: the ship flying from, in Fly to… mode
const WM_IMAGE = new Image();
WM_IMAGE.src = "assets/worldmap.webp";
const WM_HIT = 14;   // px: how near a click must be to a site marker

function openWorldMap(shipId = null) {
  worldmap.open = true;
  worldmap.ship = shipId;
  worldmap.picked = null;
  $("worldmap").hidden = false;
  drawWorldMap();
}

function closeWorldMap() {
  worldmap.open = false;
  $("worldmap").hidden = true;
}

function toggleWorldMap() {
  if (worldmap.open) closeWorldMap();
  else openWorldMap();
}

// A latitude and longitude (degrees, east positive) on a map w × h.
const wmXY = (lat, lon, w, h) => ({ x: ((lon + 180) / 360) * w, y: ((90 - lat) / 180) * h });

// The map sites: the mission's sites that are real places.
const wmSites = () => state.sites.map((site, i) => ({ site, i })).filter(({ site }) => Object.hasOwn(SITES, site.id));

// A point a share k of the way along the great circle from a to b, as
// latitude and longitude (degrees).
function greatCirclePoint(a, b, k) {
  const rad = Math.PI / 180;
  const v = (p) => [Math.cos(p.lat_deg * rad) * Math.cos(p.lon_deg * rad), Math.cos(p.lat_deg * rad) * Math.sin(p.lon_deg * rad), Math.sin(p.lat_deg * rad)];
  const p = v(a), q = v(b);
  const dot = Math.max(-1, Math.min(1, p[0] * q[0] + p[1] * q[1] + p[2] * q[2]));
  const om = Math.acos(dot);   // render only: Math is fine here
  const s = Math.sin(om) || 1;
  const fa = Math.sin((1 - k) * om) / s, fb = Math.sin(k * om) / s;
  const r = [fa * p[0] + fb * q[0], fa * p[1] + fb * q[1], fa * p[2] + fb * q[2]];
  return { lat: Math.atan2(r[2], Math.hypot(r[0], r[1])) / rad, lon: Math.atan2(r[1], r[0]) / rad };
}

function drawWorldMap() {
  if (!worldmap.open) return;
  const cv = $("wm-canvas");
  const w = Math.min(window.innerWidth - 48, 1100), h = Math.round(w / 2);
  const dpr = window.devicePixelRatio || 1;
  if (cv.width !== Math.round(w * dpr)) {
    cv.width = Math.round(w * dpr);
    cv.height = Math.round(h * dpr);
    cv.style.width = `${w}px`;
    cv.style.height = `${h}px`;
  }
  const c = cv.getContext("2d");
  c.setTransform(dpr, 0, 0, dpr, 0, 0);
  c.fillStyle = "#1a0f0a";
  c.fillRect(0, 0, w, h);
  if (WM_IMAGE.complete && WM_IMAGE.naturalWidth) c.drawImage(WM_IMAGE, 0, 0, w, h);

  // The night side: local time at each longitude is the prime meridian's
  // (MTC) plus lon/360 of a sol; the dark phases as the HUD names them.
  const mtc = modSteps(clockSteps()) / STEPS_PER_SOL;
  for (let x = 0; x < w; x += 2) {
    const lon = (x / w) * 360 - 180;
    const t = (((mtc + lon / 360) % 1) + 1) % 1;
    const phase = dayPhase(t);
    const a = phase === "🌑 Night" ? 0.5 : phase === "☀️ Midday" ? 0 : 0.2;
    if (a) { c.fillStyle = `rgba(5, 8, 25, ${a})`; c.fillRect(x, 0, 2, h); }
  }

  // Hops in flight, along their arcs.
  for (const ship of state.ships) {
    if (ship.status !== "hop" || ship.from === null) continue;
    const a = SITES[state.sites[ship.from].id], b = SITES[state.sites[ship.site].id];
    if (!a || !b) continue;
    c.save();
    c.strokeStyle = "rgba(255, 210, 122, 0.85)";
    c.setLineDash([6, 4]);
    c.lineWidth = 2;
    c.beginPath();
    for (let i = 0; i <= 32; i++) {
      const p = greatCirclePoint(a, b, i / 32), q = wmXY(p.lat, p.lon, w, h);
      if (i === 0) c.moveTo(q.x, q.y); else c.lineTo(q.x, q.y);
    }
    c.stroke();
    c.restore();
    const total = hopFlightTime(siteDistanceKm(a, b));
    const k = Math.max(0, Math.min(1, 1 - ((ship.eta - state.tick) * SIM_STEP) / total));
    const p = greatCirclePoint(a, b, k), q = wmXY(p.lat, p.lon, w, h);
    c.font = "16px system-ui";
    c.textAlign = "center";
    c.textBaseline = "middle";
    c.fillText("🚀", q.x, q.y);
  }

  // The sites: filled once there's an outpost, hollow before. Each label goes
  // where it fits: right of its marker, else left, else a line above or below.
  const from = worldmap.ship === null ? null : state.ships[worldmap.ship];
  // Every marker is placed before any label, so no label covers another site.
  const placed = wmSites().map(({ site }) => {
    const p = wmXY(SITES[site.id].lat_deg, SITES[site.id].lon_deg, w, h);
    return { x: p.x - 8, y: p.y - 8, w: 16, h: 16 };
  });
  c.font = "bold 12px system-ui";
  const labelAt = (p, text) => {
    const tw = c.measureText(text).width, th = 14;
    for (const [dx, dy] of [[10, 0], [-10 - tw, 0], [10, -14], [10, 14], [-10 - tw, -14], [-10 - tw, 14]]) {
      const box = { x: p.x + dx, y: p.y + dy - th / 2, w: tw, h: th };
      const own = (b) => b.x === p.x - 8 && b.y === p.y - 8;
      if (box.x < 2 || box.x + tw > w - 2) continue;
      if (placed.some((b) => !own(b) && box.x < b.x + b.w && b.x < box.x + box.w && box.y < b.y + b.h && b.y < box.y + box.h)) continue;
      placed.push(box);
      return { x: box.x, y: p.y + dy };
    }
    return { x: Math.min(p.x + 10, w - tw - 2), y: p.y };
  };
  for (const { site, i } of wmSites()) {
    const def = SITES[site.id], p = wmXY(def.lat_deg, def.lon_deg, w, h);
    const reached = liveOutposts().some((o) => o.site === i);
    const here = from && from.site === i, picked = worldmap.picked === i;
    c.beginPath();
    c.arc(p.x, p.y, 6, 0, Math.PI * 2);
    c.lineWidth = 2;
    c.strokeStyle = picked ? "#a0ffbe" : here ? "#ffd27a" : "#fff";
    c.fillStyle = reached ? "#ff9f1c" : "rgba(0, 0, 0, 0.35)";
    c.fill();
    c.stroke();
    if (i === ui.site) { c.beginPath(); c.arc(p.x, p.y, 10, 0, Math.PI * 2); c.strokeStyle = "rgba(255, 210, 122, 0.8)"; c.stroke(); }
    c.font = "bold 12px system-ui";
    c.textAlign = "left";
    c.textBaseline = "middle";
    c.fillStyle = reached ? "#fff" : "rgba(255, 255, 255, 0.8)";
    c.shadowColor = "rgba(0, 0, 0, 0.9)";
    c.shadowBlur = 3;
    const at = labelAt(p, def.name);
    c.fillText(def.name, at.x, at.y);
    c.shadowBlur = 0;
  }
  setHtml($("wm-info"), worldMapInfo());
}

// What the panel under the map says: in Fly to… mode, the hop to the site
// picked; otherwise how to use the map.
function worldMapInfo() {
  const ship = worldmap.ship === null ? null : state.ships[worldmap.ship];
  if (!ship) return `<span class="sub">Click a site to go there. Filled markers have an outpost; hollow ones haven't been reached. Shaded longitudes are in night or twilight now.</span>`;
  if (worldmap.picked === null) return `<span class="sub">${shipName(ship)} at ${siteLabel(ship.site)}: click a site to see the hop there.</span>`;
  const plan = flightPlan(ship, worldmap.picked);
  if (!plan.dv) return `<span class="warn-text">${plan.blocker}</span>`;
  return `<b>${siteLabel(ship.site)} → ${siteLabel(worldmap.picked)}</b> · ${Math.round(plan.distKm)} km · Δv ${plan.dv.toFixed(2)} km/s` +
    ` · ${ICON.methane} ${Math.ceil(plan.need.methane)} ${ICON.lox} ${Math.ceil(plan.need.lox)} · ${Math.max(1, Math.round(plan.time))} s ` +
    `<button data-act="wm-fly" ${plan.blocker ? "disabled" : ""} title="${plan.blocker || "Lift off"}">🚀 Fly</button>` +
    (plan.blocker ? ` <span class="warn-text">${plan.blocker}</span>` : "");
}

$("wm-canvas").addEventListener("click", (e) => {
  const r = e.currentTarget.getBoundingClientRect();
  const x = e.clientX - r.left, y = e.clientY - r.top;
  let best = null, bestD = WM_HIT;
  for (const { site, i } of wmSites()) {
    const p = wmXY(SITES[site.id].lat_deg, SITES[site.id].lon_deg, r.width, r.height);
    const d = Math.hypot(p.x - x, p.y - y);
    if (d < bestD) { best = i; bestD = d; }
  }
  if (best === null) return;
  if (worldmap.ship !== null) { worldmap.picked = best; return drawWorldMap(); }
  closeWorldMap();
  focusSiteIndex(best);
});

$("wm-info").addEventListener("click", (e) => {
  const btn = e.target.closest("button[data-act='wm-fly']");
  if (!btn || worldmap.ship === null || worldmap.picked === null) return;
  const refused = act({ kind: "fly", ship: worldmap.ship, to: worldmap.picked });
  if (refused) return say(refused, "bad");
  closeWorldMap();
  updatePanelLive();
  followHop(state.ships[worldmap.ship]);   // a hop: watch it land (after the panel, which this closes)
  updateHud();
});
$("wm-close").addEventListener("click", closeWorldMap);
$("btn-worldmap").addEventListener("click", () => toggleWorldMap());
