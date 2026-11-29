// Canvas rendering (tile drawing from tile-game-demo) + night, markers, crew.
//
// The map is drawn at the original game's hex size (fitHexSize()), through a camera that pans:
// there's no zoom. js/view.js has the geometry. Terrain, outlines and sprites
// are cached in chunks of 8 × 8 tiles, each on its own off-screen canvas;
// only the chunks in view are drawn, and a chunk is redrawn only when its
// signature says something in it changed. Markers, highlights, crew and the
// night are drawn each frame, for the tiles in view.

// Emoji drawn on the canvas ask for a colour emoji font by name first. With
// system-ui alone, some systems (Linux with DejaVu, for one) draw symbols such
// as ⚡ from a one-colour text font, in the canvas's fill colour.
const EMOJI_FONT = '"Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", system-ui, sans-serif';

const canvas = document.getElementById("game");
const ctx = canvas.getContext("2d");

// Ships and rovers stand up off their tiles (a ship is taller than a hex), so
// they're drawn on a layer of their own, put over the selection and hover
// outlines. The layer gets the night and dust tint the ground gets.
const spriteLayer = document.createElement("canvas");
const sctx = spriteLayer.getContext("2d");

// Each site's background image, loaded once and kept: a site in js/sites.js
// has its own orbital image; a mission's "home" map uses mars3.png.
const backgrounds = {};   // path → Image
function backgroundOf(site) {
  const src = Object.hasOwn(SITES, site.id) ? SITES[site.id].background : "assets/mars3.png";
  if (!backgrounds[src]) {
    backgrounds[src] = new Image();
    backgrounds[src].src = src;
  }
  return backgrounds[src];
}

// Building sprites, keyed by building type.
const SPRITES = Object.fromEntries(BUILD_ORDER.map((k) => {
  const img = new Image();
  img.src = `sprites/${BUILDINGS[k].sprite}.svg`;
  return [k, img];
}));
SPRITES.ship = new Image();   // a lander on its pad (js/flight.js)
SPRITES.ship.src = "sprites/ship.svg";

// ---------- Layout and the camera ----------
// The hex size (px, centre to corner) is the original game's: the size that
// fits its 11 × 8 map into this window (fitHexSize() in js/view.js), so tiles
// and sprites look the same as in Mars: Watney's Outpost. A site keeps all its
// tiles at that size, and pans. There's no zoom: it changes only with the window.
const PAN_MARGIN = 24;   // px a big map may pan past its edge, so edge tiles clear the HUD and clock
const view = {
  size: 40,              // set by layoutView()
  x: 0, y: 0,            // the camera: the map pixel drawn at the screen's top-left
  area: { left: 0, top: 0, right: 0, bottom: 0 },   // where the map shows, clear of the HUD and clock
  anim: null,            // { fromX, fromY, toX, toY, start, ms } while panTo() eases
};

// A tile's centre, in map pixels and on screen.
const tileMapCenter = (t) => hexCenter(view.size, t.col, t.row);
function tileCenter(t) {
  const p = tileMapCenter(t);
  return { x: p.x - view.x, y: p.y - view.y };
}

// The tile under a screen pixel, or null.
function tileFromPixel(x, y) {
  const h = hexAt(view.size, x + view.x, y + view.y);
  return tileAt(focusSite(), h.col, h.row);
}

const siteMapSize = () => mapSize(view.size, focusSite().cols, focusSite().rows);
const pannable = () => canPan(siteMapSize(), view.area);

// The hex size for this window, and where the map may show: right of the HUD,
// left of the clock, inside the window. A new size keeps the same map point
// at the centre of the view.
function layoutView() {
  const hud = document.getElementById("hud").getBoundingClientRect();
  const clock = document.getElementById("clockbox").getBoundingClientRect();
  const old = { ...view.area }, oldSize = view.size;
  view.size = fitHexSize(window.innerWidth, window.innerHeight, clock);
  view.area = {
    left: hud.right + 8, top: 8,
    right: Math.min(window.innerWidth - 8, clock.left - 8), bottom: window.innerHeight - 8,
  };
  if (view.size !== oldSize) {
    const k = view.size / oldSize;
    const cx = (view.x + (old.left + old.right) / 2) * k, cy = (view.y + (old.top + old.bottom) / 2) * k;
    view.anim = null;
    const c = cameraCentredOn(cx, cy, view.area);
    setCamera(c.x, c.y);
    for (const a of astronauts) { a.x *= k; a.y *= k; }   // the crew figures stand on the same ground
  } else setCamera(view.x, view.y);
}

// A camera position on a whole device pixel, so the cached chunks and sprites
// are copied to the screen pixel for pixel, never resampled (which blurs them).
function snapToPixel(x) {
  const dpr = window.devicePixelRatio || 1;
  return Math.round(x * dpr) / dpr;
}

// Put the camera at x, y, within what the map allows.
function setCamera(x, y) {
  const c = clampCamera({ x, y }, siteMapSize(), view.area, PAN_MARGIN);
  view.x = snapToPixel(c.x);
  view.y = snapToPixel(c.y);
}

function panBy(dx, dy) {
  view.anim = null;
  setCamera(view.x + dx, view.y + dy);
}

// Centre the view on a map pixel, easing there over `ms` (0: at once).
function panTo(x, y, ms = 350) {
  const to = clampCamera(cameraCentredOn(x, y, view.area), siteMapSize(), view.area, PAN_MARGIN);
  if (!ms) {
    view.anim = null;
    view.x = snapToPixel(to.x);
    view.y = snapToPixel(to.y);
    return;
  }
  view.anim = { fromX: view.x, fromY: view.y, toX: to.x, toY: to.y, start: performance.now(), ms };
}

function panToTile(t, ms) {
  const p = tileMapCenter(t);
  panTo(p.x, p.y, ms);
}

// Centre on the outpost in focus: the middle of its buildings.
function recentre(ms = 350) {
  const list = buildings(focusOutpost());
  if (!list.length) return;
  const ps = list.map(tileMapCenter);
  panTo(ps.reduce((s, p) => s + p.x, 0) / ps.length, ps.reduce((s, p) => s + p.y, 0) / ps.length, ms);
}

function stepCamera(now) {
  const a = view.anim;
  if (!a) return;
  const k = Math.min(1, (now - a.start) / a.ms);
  const e = k * k * (3 - 2 * k);   // ease in and out
  view.x = snapToPixel(a.fromX + (a.toX - a.fromX) * e);
  view.y = snapToPixel(a.fromY + (a.toY - a.fromY) * e);
  if (k >= 1) view.anim = null;
}

const astronauts = [];

function resizeCanvas() {
  const dpr = window.devicePixelRatio || 1;
  const w = window.innerWidth;
  const h = window.innerHeight;
  canvas.width = Math.round(w * dpr);
  canvas.height = Math.round(h * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  spriteLayer.width = canvas.width;
  spriteLayer.height = canvas.height;
  sctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  layoutView();
}

function hexPath(cx, cy, radius, c = ctx) {
  c.beginPath();
  for (let i = 0; i < 6; i++) {
    const angle = (Math.PI / 180) * (60 * i - 30);
    const x = cx + radius * Math.cos(angle);
    const y = cy + radius * Math.sin(angle);
    if (i === 0) c.moveTo(x, y);
    else c.lineTo(x, y);
  }
  c.closePath();
}

// The background: behind a map that fits the screen, the image covers the
// screen, as it always has. Behind a big map, the site's image lies exactly
// under the map, and scrolls with it: each was cropped to its site's
// footprint (files/design/mars-watneys-outpost-expeditions/site-backgrounds/).
function drawBackground(w, h) {
  ctx.fillStyle = "#3b2014";
  ctx.fillRect(0, 0, w, h);
  const site = focusSite();
  const img = backgroundOf(site);
  if (!img.complete || !img.naturalWidth) return;
  const r = backgroundRect(img, w, h);
  ctx.drawImage(img, r.x, r.y, r.w, r.h);
  const bt = Object.hasOwn(SITES, site.id) && pannable() ? SITES[site.id].backgroundTiles : null;
  if (bt) drawBackgroundTiles(bt, r, w, h);
}

// ---------- Background tiles ----------
// A site's full-resolution background, in tiles (js/sites.js, backgroundTiles),
// drawn over its whole-site image. Only the tiles in view, and those a tile
// beyond, are loaded; a tile shows once it has loaded, and the whole-site
// image stands in until then. At most BG_TILE_CACHE stay decoded.
const BG_TILE_CACHE = 30;
const bgTiles = new Map();   // src → { img, used }
let bgTileFrame = 0;

function bgTile(src) {
  let e = bgTiles.get(src);
  if (!e) {
    const img = new Image();
    img.decoding = "async";
    img.src = src;
    bgTiles.set(src, (e = { img, used: 0 }));
  }
  e.used = bgTileFrame;
  return e.img;
}

// `r` is where the whole background lies on screen (backgroundRect()).
function drawBackgroundTiles(bt, r, w, h) {
  bgTileFrame++;
  const k = r.w / bt.width;                     // screen px per image px
  const ky = r.h / bt.height;
  const T = bt.tile;
  const c0 = Math.max(0, Math.floor(-r.x / k / T) - 1), c1 = Math.min(bt.cols, Math.ceil((w - r.x) / k / T) + 1);
  const r0 = Math.max(0, Math.floor(-r.y / ky / T) - 1), r1 = Math.min(bt.rows, Math.ceil((h - r.y) / ky / T) + 1);
  ctx.save();
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  for (let row = r0; row < r1; row++) {
    for (let col = c0; col < c1; col++) {
      const img = bgTile(`${bt.dir}/r${row}-c${col}.webp`);
      if (!img.complete || !img.naturalWidth) continue;
      // The tile's image covers its square plus the bleed round it, clipped
      // at the background's edge. Draw all of it, so neighbours overlap by the
      // bleed and the edge between them is never left half-covered.
      const ix = Math.max(0, col * T - bt.bleed), iy = Math.max(0, row * T - bt.bleed);
      ctx.drawImage(img, r.x + ix * k, r.y + iy * ky, img.naturalWidth * k, img.naturalHeight * ky);
    }
  }
  ctx.restore();
  if (bgTiles.size > BG_TILE_CACHE) {
    const oldest = [...bgTiles].sort((a, b) => a[1].used - b[1].used);
    for (const [src] of oldest.slice(0, bgTiles.size - BG_TILE_CACHE)) bgTiles.delete(src);
  }
}

// Where the focused site's background image lies on screen. A site's image
// covers the map plus SITE_BAND_M of ground round it, and scrolls with it; a
// mission's own map has no band; a map that can't pan has the image cover the
// screen.
function backgroundRect(img, w, h) {
  if (!pannable()) {
    const scale = Math.max(w / img.naturalWidth, h / img.naturalHeight);
    const dw = img.naturalWidth * scale, dh = img.naturalHeight * scale;
    return { x: (w - dw) / 2, y: (h - dh) / 2, w: dw, h: dh };
  }
  const m = siteMapSize();
  const band = Object.hasOwn(SITES, focusSite().id) ? (SITE_BAND_M / SITE_TILE_M) * Math.sqrt(3) * view.size : 0;
  return { x: -view.x - band, y: -view.y - band, w: m.w + 2 * band, h: m.h + 2 * band };
}

// Building sprites pre-rasterised to bitmaps at the tile size,
// so SVGs aren't re-scaled on every draw.
const spriteCache = {};   // type -> { key, canvas, w, h }

// Bitmap of a building sprite sized for the current hex size and DPR, as the
// original game sizes it (a 1.6-hex box), times `k`. The SVG is rasterised
// straight to device pixels, once per size.
function spriteBitmap(type, k = 1) {
  const img = SPRITES[type];
  if (!img.complete || !img.naturalWidth) return null;
  const dpr = window.devicePixelRatio || 1;
  const box = view.size * 1.6 * k;
  const scale = Math.min(box / img.naturalWidth, box / img.naturalHeight);
  const w = img.naturalWidth * scale, h = img.naturalHeight * scale;
  const key = `${w.toFixed(2)}x${dpr}`;
  const id = k === 1 ? type : `${type}@${k}`;
  let entry = spriteCache[id];
  if (!entry || entry.key !== key) {
    const cv = document.createElement("canvas");
    cv.width = Math.ceil(w * dpr);
    cv.height = Math.ceil(h * dpr);
    cv.getContext("2d").drawImage(img, 0, 0, cv.width, cv.height);
    entry = spriteCache[id] = { key, canvas: cv, w, h };
  }
  return entry;
}

// Draw a pre-rasterised bitmap centred at x, y (in `c`'s current coordinates),
// pixel for pixel: placed on a whole device pixel, at its own size, so it's
// copied rather than resampled and stays sharp. `flip` mirrors it.
function drawCrisp(c, bitmap, x, y, flip = false) {
  const m = c.getTransform();
  const px = Math.round(m.a * x + m.e - bitmap.width / 2);
  const py = Math.round(m.d * y + m.f - bitmap.height / 2);
  c.save();
  c.setTransform(flip ? -1 : 1, 0, 0, 1, flip ? px + bitmap.width : px, py);
  c.drawImage(bitmap, 0, 0);
  c.restore();
}

// A dusty Solar Array: its sprite with a rust-coloured film, one cached
// bitmap per 10% step of dust, so the static layer redraws rarely.
const DUST_STEPS = 10;
const dustCache = {};   // step -> { key, canvas }
const dustStep = (b) => Math.min(DUST_STEPS, Math.floor((b.dust || 0) * DUST_STEPS));

function dustyBitmap(sp, step) {
  let entry = dustCache[step];
  if (!entry || entry.key !== sp.key) {
    const cv = document.createElement("canvas");
    cv.width = sp.canvas.width;
    cv.height = sp.canvas.height;
    const c = cv.getContext("2d");
    c.drawImage(sp.canvas, 0, 0);
    c.globalCompositeOperation = "source-atop";   // tint only the sprite's own pixels
    c.fillStyle = `rgba(176, 104, 58, ${Math.min(0.75, step * 0.11)})`;
    c.fillRect(0, 0, cv.width, cv.height);
    entry = dustCache[step] = { key: sp.key, canvas: cv };
  }
  return entry.canvas;
}

// Static part of a tile, centred at x, y: terrain, outline, expansion hint
// (`hint`: a free tile the outpost can grow onto), berm, sprite. A fogged
// tile draws nothing: the fog mask over the chunk darkens the background.
function drawTileStatic(c, t, x, y, hint, fogged) {
  if (fogged) return;
  const size = view.size;

  hexPath(x, y, size, c);
  c.globalAlpha = t.terrain === "impassable" ? 0.55 : 0.2;
  c.fillStyle = TERRAIN[t.terrain].color;
  c.fill();
  c.globalAlpha = 1;
  // A dark line under the light one keeps the edges readable on busy ground
  // (Ares Vallis's boulders), as the dashes below are.
  c.lineWidth = 2;
  c.strokeStyle = "rgba(0, 0, 0, 0.18)";
  c.stroke();
  c.lineWidth = 1;
  c.strokeStyle = "rgba(255, 235, 220, 0.35)";
  c.stroke();

  // Show where the outpost can expand: light dashes on a dark underlay.
  if (hint) {
    hexPath(x, y, size * 0.85, c);
    c.lineWidth = 3;
    c.strokeStyle = "rgba(0, 0, 0, 0.35)";
    c.stroke();
    c.setLineDash([4, 4]);
    c.lineWidth = 1.5;
    c.strokeStyle = "rgba(170, 255, 200, 0.75)";
    c.stroke();
    c.setLineDash([]);
    c.lineWidth = 1;
  }

  if (t.building) {
    // Reinforced: a regolith berm around the hex edge
    if (t.building.reinforced) {
      hexPath(x, y, size * 0.9, c);
      c.lineWidth = Math.max(3, size * 0.1);
      c.strokeStyle = "rgba(150, 85, 45, 0.9)";
      c.stroke();
      c.lineWidth = 1;
    }
    const sp = spriteBitmap(t.building.type);
    const site = t.building.construct > 0;
    if (sp) {
      // A construction site shows the finished building, faint; its status
      // marker carries the progress (drawTileDynamic).
      c.globalAlpha = site ? 0.35 : t.building.disabled > 0 || t.building.priority === "off" ? 0.45 : 1;
      const step = dustStep(t.building);
      drawCrisp(c, step > 0 ? dustyBitmap(sp, step) : sp.canvas, x, y);
      c.globalAlpha = 1;
    }
  }
}

// ---------- The chunked static layer ----------
const TERRAIN_CODE = Object.fromEntries(Object.keys(TERRAIN).map((k, i) => [k, i]));
const BUILDING_CODE = Object.fromEntries(BUILD_ORDER.map((k, i) => [k, i]));
const CHUNK_PAD = 6;              // px drawn past a chunk's hexes: outlines and berms
const chunkCache = new Map();     // "site:cx,cy" → { canvas, sig, used }
let chunkFrame = 0;

// Changes whenever anything drawn into a chunk would change: the tile size and
// pixel ratio, which sprites have loaded, and each tile's terrain, building
// state and expansion hint. The hint depends on the neighbours, which may be
// in the next chunk, so it's part of the signature in its own right.
function chunkSignature(site, cx, cy, prefix) {
  const { col0, col1, row0, row1 } = chunkTiles(cx, cy, site.cols, site.rows);
  let sig = prefix;
  for (let row = row0; row < row1; row++) {
    for (let col = col0; col < col1; col++) {
      const i = row * site.cols + col, t = site.tiles[i], b = t.building;
      if (site.fog[i] === 0) { sig += "f,"; continue; }   // fogged: nothing of it is drawn
      sig += `${TERRAIN_CODE[t.terrain]}:`;
      sig += b ? `${BUILDING_CODE[b.type]}${b.reinforced ? "r" : ""}${b.disabled > 0 ? "d" : ""}${b.priority === "off" ? "o" : ""}${b.construct > 0 ? "c" : ""}${b.dust !== undefined ? `u${dustStep(b)}` : ""},`
        : canPlaceOn(site, t) ? "+," : ".,";
    }
  }
  return sig;
}

// A chunk's canvas covers whole device pixels: its top-left is at device pixel
// (entry.ox, entry.oy) of the map, so it's copied to the screen 1:1.
function drawChunk(entry, site, cx, cy, b) {
  const dpr = window.devicePixelRatio || 1;
  const ox = Math.floor(b.x * dpr), oy = Math.floor(b.y * dpr);
  const w = Math.ceil((b.x + b.w) * dpr) - ox, h = Math.ceil((b.y + b.h) * dpr) - oy;
  if (entry.canvas.width !== w || entry.canvas.height !== h) {
    entry.canvas.width = w;
    entry.canvas.height = h;
  }
  entry.ox = ox;
  entry.oy = oy;
  const c = entry.canvas.getContext("2d");
  c.setTransform(1, 0, 0, 1, 0, 0);
  c.clearRect(0, 0, w, h);
  c.setTransform(dpr, 0, 0, dpr, -ox, -oy);   // draw in map pixels
  const { col0, col1, row0, row1 } = chunkTiles(cx, cy, site.cols, site.rows);
  for (let row = row0; row < row1; row++) {
    for (let col = col0; col < col1; col++) {
      const i = row * site.cols + col, t = site.tiles[i], p = hexCenter(view.size, col, row);
      const fogged = site.fog[i] === 0;
      drawTileStatic(c, t, p.x, p.y, !fogged && !t.building && canPlaceOn(site, t), fogged);
    }
  }
}

// ---------- Fog ----------
// Unexplored ground is a thin grey veil over the site's orbital image: the
// image shows through, just dimmed a little. Where it lies comes from one mask
// per site at a sixteenth of the map's size, opaque where it's fogged, rebuilt
// only when the fog changes; scaled up with smoothing, it gives the fog a soft
// edge, with no seams between chunks.
const FOG_MASK_SCALE = 1 / 16;
const FOG_COLOR = "rgb(60, 56, 54)";   // a dark grey
const FOG_OPACITY = 0.1;
// The fog's colour cut to the mask, over the map and its band: rebuilt when
// the fog changes, and drawn each frame with one scaled drawImage.
// `fadeImage` is the same for ground just revealed.
const fogImage = { canvas: document.createElement("canvas"), key: "" };
const fadeImage = { canvas: document.createElement("canvas"), key: "" };

const fogMask = { canvas: document.createElement("canvas"), site: null, key: "" };
// Ground just revealed fades in: the part of the old mask the new one no
// longer covers, drawn over it, fading out over FOG_FADE_MS.
const FOG_FADE_MS = 700;
const fogFade = { canvas: document.createElement("canvas"), start: -Infinity };

function drawFog(site) {
  const fogged = site.fog.reduce((n, f) => n + (f === 0 ? 1 : 0), 0);
  const real = Object.hasOwn(SITES, site.id);
  if (!fogged && !real) return;   // nothing to darken: a mission's own map, all discovered
  // The ground in the background's band, past the map's edge, is never discovered.
  const band = real ? (SITE_BAND_M / SITE_TILE_M) * Math.sqrt(3) * view.size : 0;
  const key = `${site.cols}x${site.rows}|${view.size}|${fogged}|${band}`;
  const m = siteMapSize(), k = FOG_MASK_SCALE, pad = 2;   // pad: mask pixels round it all, so its edge fades too
  if (fogMask.site !== site || fogMask.key !== key) {
    const fading = fogMask.site === site && real && fogMask.canvas.width > 0;   // a reveal, not a new site
    if (fading) {
      const f = fogFade.canvas;
      f.width = fogMask.canvas.width;
      f.height = fogMask.canvas.height;
      f.getContext("2d").drawImage(fogMask.canvas, 0, 0);
    }
    fogMask.site = site;
    fogMask.key = key;
    const cv = fogMask.canvas;
    cv.width = Math.ceil((m.w + 2 * band) * k) + 2 * pad;
    cv.height = Math.ceil((m.h + 2 * band) * k) + 2 * pad;
    const c = cv.getContext("2d");
    c.setTransform(k, 0, 0, k, pad + band * k, pad + band * k);
    if (real) {
      // Fog everywhere, then cut out the discovered tiles.
      c.fillStyle = "#000";
      c.fillRect(-band, -band, m.w + 2 * band, m.h + 2 * band);
      c.globalCompositeOperation = "destination-out";
      for (let i = 0; i < site.tiles.length; i++) {
        if (site.fog[i] === 0) continue;
        const t = site.tiles[i], p = hexCenter(view.size, t.col, t.row);
        hexPath(p.x, p.y, view.size * 1.04, c);
        c.fill();
      }
      c.globalCompositeOperation = "source-over";
      if (fading && fogFade.canvas.width === cv.width && fogFade.canvas.height === cv.height) {
        const f = fogFade.canvas.getContext("2d");
        f.globalCompositeOperation = "destination-out";   // keep only what's just been revealed
        f.drawImage(cv, 0, 0);
        f.globalCompositeOperation = "source-over";
        fogFade.start = performance.now();
      }
    } else {
      c.clearRect(-pad / k, -pad / k, cv.width / k, cv.height / k);
      c.fillStyle = "#000";
      for (let i = 0; i < site.tiles.length; i++) {
        if (site.fog[i] !== 0) continue;
        const t = site.tiles[i], p = hexCenter(view.size, t.col, t.row);
        hexPath(p.x, p.y, view.size * 1.04, c);   // a hair large, so neighbours leave no gaps
        c.fill();
      }
    }
  }
  const cut = (into, mask, key) => {
    if (into.key === key) return;
    into.key = key;
    const cv = into.canvas;
    cv.width = mask.width;
    cv.height = mask.height;
    const c = cv.getContext("2d");
    c.globalCompositeOperation = "source-over";
    c.clearRect(0, 0, cv.width, cv.height);
    c.drawImage(mask, 0, 0);
    c.globalCompositeOperation = "source-in";   // the mask's shape, in the fog's colour
    c.fillStyle = FOG_COLOR;
    c.fillRect(0, 0, cv.width, cv.height);
    c.globalCompositeOperation = "source-over";
  };
  cut(fogImage, fogMask.canvas, `${fogMask.key}|${site.id}`);
  const mx = -view.x - band - pad / k, my = -view.y - band - pad / k;
  ctx.save();
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.globalAlpha = FOG_OPACITY;
  ctx.drawImage(fogImage.canvas, mx, my, fogImage.canvas.width / k, fogImage.canvas.height / k);
  const fade = (performance.now() - fogFade.start) / FOG_FADE_MS;
  if (fade < 1 && fogFade.canvas.width === fogMask.canvas.width) {
    cut(fadeImage, fogFade.canvas, `${fogMask.key}|${site.id}|${fogFade.start}`);
    ctx.globalAlpha = FOG_OPACITY * (1 - fade);
    ctx.drawImage(fadeImage.canvas, mx, my, fadeImage.canvas.width / k, fadeImage.canvas.height / k);
  }
  ctx.restore();
}

// Draw the chunks in view, redrawing any whose signature changed. The cache
// keeps about twice as many chunks as are in view: at the original's hex size
// on a 1080p screen, an 8 × 8 chunk is about 1 000 × 900 px, so a few dozen
// would already run to hundreds of megabytes.
function drawChunks(site, w, h) {
  chunkFrame++;
  const prefix = `${window.devicePixelRatio || 1}|${view.size}|${BUILD_ORDER.map((k) => (SPRITES[k].naturalWidth ? 1 : 0)).join("")}|`;
  const vc = visibleChunks(view.size, view, w, h, site.cols, site.rows);
  const dpr = window.devicePixelRatio || 1;
  const camX = Math.round(view.x * dpr), camY = Math.round(view.y * dpr);
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);   // device pixels: each chunk is copied, never scaled
  let shown = 0;
  for (let cy = vc.cy0; cy < vc.cy1; cy++) {
    for (let cx = vc.cx0; cx < vc.cx1; cx++) {
      const key = `${site.id}:${cx},${cy}`, sig = chunkSignature(site, cx, cy, prefix);
      const b = chunkBounds(view.size, cx, cy, site.cols, site.rows, CHUNK_PAD);
      let entry = chunkCache.get(key);
      if (!entry) chunkCache.set(key, (entry = { canvas: document.createElement("canvas"), sig: null, used: 0 }));
      if (entry.sig !== sig) {
        drawChunk(entry, site, cx, cy, b);
        entry.sig = sig;
      }
      entry.used = chunkFrame;
      ctx.drawImage(entry.canvas, entry.ox - camX, entry.oy - camY);
      shown++;
    }
  }
  ctx.restore();
  const cap = Math.max(8, 2 * shown);
  if (chunkCache.size > cap) {
    const oldest = [...chunkCache].sort((a, b2) => a[1].used - b2[1].used);
    for (const [key] of oldest.slice(0, chunkCache.size - cap)) chunkCache.delete(key);
  }
}

// Per-frame part of a tile: hover tint and status marker.
function drawTileDynamic(t) {
  const { x, y } = tileCenter(t);
  const size = view.size;
  if (t === ui.hovered) {
    hexPath(x, y, size);
    ctx.globalAlpha = 0.2;
    ctx.fillStyle = isDiscovered(focusSite(), t) ? TERRAIN[t.terrain].color : "#000";   // fog shows no terrain
    ctx.fill();
    ctx.globalAlpha = 0.15;
    ctx.fillStyle = "#fff";
    ctx.fill();
    ctx.globalAlpha = 1;
  }
  // An outcrop on discovered ground (step 23): a marker, faded once sampled.
  const site = focusSite(), oi = tileIndex(site, t);
  if (site.outcrops && site.outcrops[oi] && isDiscovered(site, t) && !t.building) {
    ctx.save();
    ctx.globalAlpha = site.outcrops[oi] === 2 ? 0.35 : 0.95;
    ctx.font = `${Math.round(size * 0.45)}px ${EMOJI_FONT}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("⛰️", x, y);
    ctx.restore();
  }
  if (!t.building) return;
  // One status marker per building, top-right of its hex: the most pressing
  // first. Every crew job (construction, repair, cleaning, reinforcing) has a
  // ring around its marker showing how much of the work is done, from the
  // moment it's queued.
  const b = t.building, blue = "rgba(46, 90, 122, 0.9)";
  let mark = null, color = "rgba(180, 20, 20, 0.85)", progress = null;
  if (b.construct > 0) { mark = "🔨"; color = "rgba(120, 72, 30, 0.9)"; progress = jobProgress(b, "construct"); }
  else if (b.disabled > 0) { mark = "🔧"; progress = jobProgress(b, "repair"); }
  else if (b.type === "greenhouse" && b.tempK < FROST_K) { mark = "❄️"; color = blue; }
  else if (b.type !== "greenhouse" && b.tempK < COLD_K) { mark = "🥶"; color = blue; }   // a crop minds only frost
  else if (b.cleaning > 0) { mark = "🧹"; color = blue; progress = jobProgress(b, "clean"); }
  else if (b.reinforcing > 0) { mark = "🧱"; color = "rgba(150, 85, 45, 0.9)"; progress = jobProgress(b, "reinforce"); }
  else if (t.building.priority === "off") { mark = "OFF"; color = "rgba(60, 60, 60, 0.9)"; }
  else if (t.building.level !== undefined && t.building.level < 0.99) mark = "⚡";
  if (mark) {
    const text = mark === "OFF";   // plain text needs its own colour; emoji bring theirs
    const mx = x + size * 0.5, my = y - size * 0.5, r = size * 0.28;
    ctx.font = text ? `bold ${Math.round(size * 0.2)}px system-ui` : `${Math.round(size * 0.45)}px ${EMOJI_FONT}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(mx, my, r, 0, Math.PI * 2);
    ctx.fill();
    if (progress !== null) {
      // The ring: a dark track, and the work done so far, clockwise from the top.
      const ringR = r + size * 0.07;
      ctx.lineWidth = Math.max(2, size * 0.07);
      ctx.beginPath();
      ctx.arc(mx, my, ringR, 0, Math.PI * 2);
      ctx.strokeStyle = "rgba(0, 0, 0, 0.45)";
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(mx, my, ringR, -Math.PI / 2, -Math.PI / 2 + progress * Math.PI * 2);
      ctx.strokeStyle = "rgba(242, 140, 40, 0.95)";
      ctx.stroke();
      ctx.lineWidth = 1;
    }
    ctx.fillStyle = "#fff";   // for the text, and for any emoji a font draws in one colour
    ctx.fillText(mark, x + size * 0.5, y - size * (text ? 0.5 : 0.48));
  }
}

function drawHighlight(t, color, width, glow) {
  const { x, y } = tileCenter(t);
  hexPath(x, y, view.size - width / 2);
  ctx.save();
  ctx.shadowColor = color;
  ctx.shadowBlur = glow;
  ctx.lineWidth = width;
  ctx.strokeStyle = color;
  ctx.stroke();
  ctx.restore();
}

// Crew members wander between buildings, in map pixels so they pan with the
// map. Walker 0 is Watney. Purely cosmetic,
// with its own generator so it can never change what the simulation draws.
const CREW_SPRITES = ["👨‍🚀", "👩‍🚀"];  // avoid 🧑‍🚀: not supported by older emoji fonts
const crewRng = createRng(0x5eed);

// Each figure knows its member's site and outpost, and there are figures only
// for crew at an outpost on the site in view: crew elsewhere, or aboard a
// rover or ship, have none.
function updateAstronauts(dt) {
  const s = state.sites.indexOf(focusSite());
  const placeOf = new Map();   // arrival → { member, outpost }
  for (const o of liveOutposts()) {
    if (o.site !== s || !buildings(o).length) continue;
    for (const m of crewAt(o)) placeOf.set(m.arrival, { member: m, outpost: o });
  }
  // Those who've left, for another outpost or site, disappear; new arrivals
  // appear at a habitat (or any building) of their own outpost.
  for (let i = astronauts.length - 1; i >= 0; i--) {
    const a = astronauts[i], p = placeOf.get(a.arrival);
    if (!p || a.site !== s || a.outpost !== p.outpost.id) astronauts.splice(i, 1);
  }
  for (const [arrival, p] of placeOf) {
    if (astronauts.some((a) => a.arrival === arrival)) continue;
    const list = buildings(p.outpost);
    const home = list.find((t) => t.building.type === "habitat") || list[0];
    const c = tileMapCenter(home);
    astronauts.push({ arrival, site: s, outpost: p.outpost.id, x: c.x, y: c.y + view.size * 0.45, target: null, wait: 0 });
  }

  for (const a of astronauts) {
    const p = placeOf.get(a.arrival);
    const list = buildings(p.outpost);
    const pick = () => list[Math.floor(rngNext(crewRng) * list.length)];
    // Off to work at a tile on this site. (Vehicle jobs belong to crew
    // aboard, who have no figure.)
    const job = p.member.job && p.member.job.tile && p.member.job.tile.site === s ? p.member.job : null;
    if (job) {
      a.target = tileOf(job.tile);
      a.wait = 0.5;
    }
    else if (!a.target || !a.target.building || !list.includes(a.target)) a.target = pick();
    const c = tileMapCenter(a.target);
    const tx = c.x, ty = c.y + view.size * 0.45;
    const dx = tx - a.x, dy = ty - a.y;
    const dist = Math.hypot(dx, dy);
    const speed = view.size * 0.9 * dt;
    if (dist > speed) {
      a.x += (dx / dist) * speed;
      a.y += (dy / dist) * speed;
    } else if (!job && (a.wait -= dt) <= 0) {
      a.wait = 1.5 + rngNext(crewRng) * 2;
      a.target = pick();
    }
  }
}

function drawAstronauts(time) {
  ctx.font = `${Math.round(view.size * 0.55)}px ${EMOJI_FONT}`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.shadowColor = "rgba(0,0,0,0.6)";
  ctx.shadowBlur = 4;
  const s = state.sites.indexOf(focusSite());
  for (const a of astronauts) {
    if (a.site !== s) continue;   // only crew on the site in view
    const bob = Math.sin(time * 8 + a.arrival * 1.7) * 1.5;
    ctx.fillText(CREW_SPRITES[a.arrival % CREW_SPRITES.length], a.x - view.x, a.y - view.y + bob);
  }
  ctx.shadowBlur = 0;
}

function drawNight(w, h, c = ctx) {
  // Sun elevation: smooth curve peaking at midday (t = 0.5), at the site in view
  const t = localSolTime(focusSite());
  const elev = Math.max(0, Math.sin(((t - 0.2) / 0.65) * Math.PI));
  const dusty = hasEffect(focusSite(), "dust");
  const dark = (1 - elev) * 0.5 + (dusty ? 0.15 : 0);
  if (c !== ctx) c.globalCompositeOperation = "source-atop";   // the sprite layer: tint only what's on it
  if (dark > 0.01) {
    c.fillStyle = `rgba(10, 12, 40, ${dark})`;
    c.fillRect(0, 0, w, h);
  }
  if (dusty) {
    c.fillStyle = "rgba(190, 120, 60, 0.18)";
    c.fillRect(0, 0, w, h);
  }
  c.globalCompositeOperation = "source-over";
}

// ---------- Rovers ----------
// A rover is drawn where the simulation says it is: on its tile, or part of
// the way into the next one. The view can follow it (ui.follow).

// A rover's position in map pixels.
function vehicleMapPos(v) {
  const site = state.sites[v.site];
  const a = tileMapCenter(site.tiles[v.tile]);
  if (!v.route || !(v.route.progress > 0)) return a;
  const b = tileMapCenter(site.tiles[v.route.path[0]]);
  const k = v.route.progress;
  return { x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k };
}

// Which way each rover faces: its sprite's cab is on the left, so it's
// mirrored while it heads right, and keeps facing that way once it stops.
const roverFacesRight = new Map();

function drawVehicles(c = ctx) {
  const site = focusSite(), s = state.sites.indexOf(site);
  const sp = spriteBitmap("rover", 0.85);
  for (const v of state.vehicles) {
    if (v.site !== s) continue;
    const p = vehicleMapPos(v), x = p.x - view.x, y = p.y - view.y;
    if (x < -view.size * 2 || y < -view.size * 2 || x > window.innerWidth + view.size * 2 || y > window.innerHeight + view.size * 2) continue;
    if (v.route) {
      const from = site.tiles[v.tile], to = site.tiles[v.route.path[0]];
      if (to.col !== from.col || to.row !== from.row) roverFacesRight.set(v.id, tileMapCenter(to).x > tileMapCenter(from).x);
    }
    if (ui.vehicle === v.id) {
      c.save();
      c.shadowColor = "#ffd27a";
      c.shadowBlur = 14;
      c.lineWidth = 3;
      c.strokeStyle = "#ffd27a";
      c.beginPath();
      c.ellipse(x, y + view.size * 0.25, view.size * 0.75, view.size * 0.4, 0, 0, Math.PI * 2);
      c.stroke();
      c.restore();
    }
    if (!sp) continue;
    drawCrisp(c, sp.canvas, x, y, roverFacesRight.get(v.id));
    const crew = crewIn(v).length;
    if (crew) {   // who's aboard: a small badge over the cab
      const label = `👨‍🚀${crew}`;
      c.font = `bold ${Math.round(view.size * 0.32)}px system-ui`;
      c.textAlign = "center";
      c.textBaseline = "middle";
      const bw = c.measureText(label).width + 8, by = y - view.size * 0.62;
      c.fillStyle = "rgba(20, 30, 45, 0.85)";
      c.beginPath();
      c.roundRect(x - bw / 2, by - view.size * 0.2, bw, view.size * 0.4, 6);
      c.fill();
      c.fillStyle = "#fff";
      c.fillText(label, x, by + 1);
    }
  }
}

// ---------- Ships ----------
// A landed ship stands on its pad, drawn larger than a building. For its first
// LANDING_ANIM game seconds it comes down from above the screen on a plume:
// purely drawn, from the tick it landed, so it can't touch the simulation. A
// pad a ship is bound for blinks.
const LANDING_ANIM = 3;

function drawShips(time, lc = ctx) {
  const site = focusSite(), s = state.sites.indexOf(site);
  const sp = spriteBitmap("ship", 1.5);
  for (const ship of state.ships) {
    if (ship.site !== s || ship.pad === null) continue;
    const t = site.tiles[ship.pad];
    const c = tileCenter(t);
    if (c.x < -view.size * 3 || c.y < -view.size * 4 || c.x > window.innerWidth + view.size * 3 || c.y > window.innerHeight + view.size * 3) continue;
    if (ship.status === "inbound" || ship.status === "hop") {
      const a = 0.35 + 0.35 * Math.sin(time * 5);
      drawHighlight(t, `rgba(242, 140, 40, ${a.toFixed(2)})`, 3, 14);
      continue;
    }
    if (ship.status !== "landed" || !sp) continue;
    const k = Math.min(1, ((state.tick - ship.landedAt) * SIM_STEP) / LANDING_ANIM);   // 0 high up, 1 down
    const fall = (1 - k) * (1 - k) * (c.y + view.size * 4);
    const x = c.x, y = c.y - view.size * 0.85 - fall;
    if (k < 1) {   // the plume, and dust thrown out across the pad as it nears the ground
      const foot = y + sp.canvas.height / (2 * (window.devicePixelRatio || 1));
      lc.save();
      const g = lc.createLinearGradient(x, foot, x, foot + view.size * 1.2);
      g.addColorStop(0, "rgba(255, 244, 214, 0.95)");
      g.addColorStop(0.4, "rgba(255, 170, 70, 0.7)");
      g.addColorStop(1, "rgba(255, 120, 40, 0)");
      lc.fillStyle = g;
      lc.beginPath();
      lc.moveTo(x - view.size * 0.18, foot);
      lc.lineTo(x + view.size * 0.18, foot);
      lc.lineTo(x + view.size * 0.35, foot + view.size * 1.2);
      lc.lineTo(x - view.size * 0.35, foot + view.size * 1.2);
      lc.fill();
      if (k > 0.5) {
        lc.fillStyle = `rgba(190, 140, 100, ${(0.5 * (k - 0.5) * 2).toFixed(2)})`;
        lc.beginPath();
        lc.ellipse(c.x, c.y + view.size * 0.2, view.size * (0.6 + k), view.size * (0.25 + 0.4 * k), 0, 0, Math.PI * 2);
        lc.fill();
      }
      lc.restore();
    }
    drawCrisp(lc, sp.canvas, x, y);
  }
}

// A line along the centres of a run of tiles, starting at a map point: solid
// over discovered ground, dashed into fog, where the way is a guess. `dash`
// dashes all of it.
function drawTrack(site, start, path, color, dash) {
  ctx.save();
  ctx.lineJoin = "round";
  let from = start;
  for (const i of path) {
    const to = tileMapCenter(site.tiles[i]);
    ctx.setLineDash(dash.length ? dash : isDiscovered(site, site.tiles[i]) ? [] : [5, 6]);
    ctx.beginPath();
    ctx.moveTo(from.x - view.x, from.y - view.y);
    ctx.lineTo(to.x - view.x, to.y - view.y);
    ctx.lineWidth = 5;
    ctx.strokeStyle = "rgba(0, 0, 0, 0.55)";
    ctx.stroke();
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = color;
    ctx.stroke();
    from = to;
  }
  ctx.restore();
}

// In drive mode, the explored tiles in view the selected rover can't drive
// onto (rock, impassable ground, buildings, other rovers) are tinted red.
// Fog is left alone: a crewed rover plans through it, and it reads as unknown.
function drawUndrivable(site, vt) {
  const v = selectedVehicle();
  if (!ui.driving || !v || v.site !== state.sites.indexOf(site)) return;
  ctx.save();
  ctx.fillStyle = "rgba(255, 70, 50, 0.3)";
  ctx.strokeStyle = "rgba(255, 90, 70, 0.55)";
  ctx.lineWidth = 1;
  for (let row = vt.row0; row < vt.row1; row++) {
    for (let col = vt.col0; col < vt.col1; col++) {
      const t = site.tiles[row * site.cols + col];
      if (!isDiscovered(site, t) || passable(site, t, { self: v })) continue;
      const { x, y } = tileCenter(t);
      hexPath(x, y, view.size - 1.5);
      ctx.fill();
      ctx.stroke();
    }
  }
  ctx.restore();
}

// The selected rover's route, and in drive mode the drive being planned.
function drawRoutes() {
  const v = selectedVehicle();
  if (!v || v.site !== state.sites.indexOf(focusSite())) return;
  const site = focusSite();
  if (v.route) drawTrack(site, vehicleMapPos(v), v.route.path, "rgba(255, 210, 122, 0.8)", [6, 6]);
  if (!ui.driving) return;
  const t = ui.target || ui.hovered;
  const plan = t && previewPlan(v, t);
  if (!plan) return;
  if (plan.blocker) return drawHighlight(t, "#ff6b5a", 3, 12);
  drawTrack(site, tileMapCenter(site.tiles[v.tile]), plan.path, "rgba(160, 255, 190, 0.95)", []);
  drawHighlight(t, "#a0ffbe", 3, 12);
}

function render(time) {
  const w = window.innerWidth;
  const h = window.innerHeight;
  const site = focusSite();
  if (ui.follow !== null && state.vehicles[ui.follow] && onMap(state.vehicles[ui.follow])) {
    const p = vehicleMapPos(state.vehicles[ui.follow]);
    panTo(p.x, p.y, 0);
  }
  stepCamera(performance.now());
  drawBackground(w, h);
  drawChunks(site, w, h);
  drawFog(site);
  drawOrbitalIce(site);
  const vt = visibleTiles(view.size, view, w, h, site.cols, site.rows);
  for (let row = vt.row0; row < vt.row1; row++) {
    for (let col = vt.col0; col < vt.col1; col++) drawTileDynamic(site.tiles[row * site.cols + col]);
  }
  drawLandingZone(site);
  drawPois(site);
  drawUndrivable(site, vt);
  drawRoutes();
  drawNight(w, h);
  if (tipPulse && performance.now() < tipPulse.until && tipPulse.tile.terrain && tileAt(site, tipPulse.tile.col, tipPulse.tile.row) === tipPulse.tile) {
    const a = 0.45 + 0.45 * Math.sin(time * 6);
    drawHighlight(tipPulse.tile, `rgba(255, 210, 122, ${a.toFixed(2)})`, 4, 20);
  }
  if (ui.selected) drawHighlight(ui.selected, "#ffd27a", 3, 14);
  if (ui.hovered && ui.hovered !== ui.selected) drawHighlight(ui.hovered, "#ffffff", 2, 12);
  // Ships and rovers over the outlines, tinted for the night on their own layer.
  sctx.save();
  sctx.setTransform(1, 0, 0, 1, 0, 0);
  sctx.clearRect(0, 0, spriteLayer.width, spriteLayer.height);
  sctx.restore();
  drawShips(time, sctx);
  drawVehicles(sctx);
  drawNight(w, h, sctx);
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.drawImage(spriteLayer, 0, 0);
  ctx.restore();
  drawAstronauts(time);
  drawMinimap(performance.now());
  if (typeof drawWorldMap === "function" && worldmap.open) drawWorldMap();   // ships move along their arcs
}

// ---------- Minimap ----------
// The whole site, MINI_PX pixels a tile: terrain colours, buildings as white
// dots, and the part on screen outlined. Its terrain and buildings are cached,
// and checked for changes at most four times a second; the outline is drawn
// every frame. Hidden when the map fits the screen.
const minimap = document.getElementById("minimap");
const mctx = minimap.getContext("2d");
const MINI_PX = 2;
const miniBase = document.createElement("canvas");
let miniKey = "", miniSite = null, miniChecked = -Infinity;

// Map pixels to minimap pixels, and back.
const miniScale = () => ({ x: MINI_PX / (SQRT3 * view.size), y: MINI_PX / (1.5 * view.size) });

function drawMinimap(now) {
  const site = focusSite();
  minimap.hidden = !pannable();
  if (minimap.hidden) return;
  const dpr = window.devicePixelRatio || 1;
  const w = site.cols * MINI_PX + MINI_PX / 2, h = site.rows * MINI_PX;
  if (site !== miniSite || now - miniChecked > 250) {
    miniChecked = now;
    const key = `${dpr}|${site.cols}x${site.rows}|${site.fog.reduce((n, f) => n + f, 0)}|${state.outposts.map((o) => o.tiles.join(",")).join(";")}`;
    if (site !== miniSite || key !== miniKey) {
      miniSite = site;
      miniKey = key;
      miniBase.width = Math.ceil(w * dpr);
      miniBase.height = Math.ceil(h * dpr);
      const c = miniBase.getContext("2d");
      c.setTransform(dpr, 0, 0, dpr, 0, 0);
      for (const t of site.tiles) {
        c.fillStyle = isDiscovered(site, t) ? TERRAIN[t.terrain].color : "#1a0f0a";   // fog: dark, no terrain
        c.fillRect(t.col * MINI_PX + (t.row & 1) * (MINI_PX / 2), t.row * MINI_PX, MINI_PX, MINI_PX);
      }
      c.fillStyle = "#fff";
      for (const o of state.outposts) {
        for (const t of buildings(o)) c.fillRect(t.col * MINI_PX + (t.row & 1) * (MINI_PX / 2), t.row * MINI_PX, MINI_PX, MINI_PX);
      }
    }
  }
  if (minimap.width !== miniBase.width || minimap.height !== miniBase.height) {
    minimap.width = miniBase.width;
    minimap.height = miniBase.height;
    minimap.style.width = `${w}px`;
    minimap.style.height = `${h}px`;
  }
  mctx.setTransform(1, 0, 0, 1, 0, 0);
  mctx.drawImage(miniBase, 0, 0);
  const s = miniScale();
  mctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const rect = [view.x * s.x, view.y * s.y, window.innerWidth * s.x, window.innerHeight * s.y];
  mctx.strokeStyle = "rgba(0, 0, 0, 0.8)";   // a dark backing, so the outline shows on any terrain
  mctx.lineWidth = 3;
  mctx.strokeRect(...rect);
  mctx.strokeStyle = "#ffd27a";
  mctx.lineWidth = 1.5;
  mctx.strokeRect(...rect);
  // Rovers, drawn every frame since they move.
  const here = state.sites.indexOf(site);
  for (const v of state.vehicles) {
    if (v.site !== here) continue;
    const t = site.tiles[v.tile];
    mctx.fillStyle = "#000";
    mctx.fillRect(t.col * MINI_PX + (t.row & 1) * (MINI_PX / 2) - 2, t.row * MINI_PX - 2, MINI_PX + 4, MINI_PX + 4);
    mctx.fillStyle = "#ff9f1c";
    mctx.fillRect(t.col * MINI_PX + (t.row & 1) * (MINI_PX / 2) - 1, t.row * MINI_PX - 1, MINI_PX + 2, MINI_PX + 2);
  }
}

// Centre the view on the map point under a spot on the minimap.
function panToMinimap(e, ms) {
  const r = minimap.getBoundingClientRect(), s = miniScale();
  panTo((e.clientX - r.left) / s.x, (e.clientY - r.top) / s.y, ms);
}

// A site's thumbnail for the sites panel, 2 px a tile: discovered terrain,
// fog dark, buildings white, rovers orange, landing zone and found points of
// interest marked.
function drawSiteThumb(site, canvas) {
  const px = 2, w = site.cols * px + px / 2, h = site.rows * px;
  if (canvas.width !== w) { canvas.width = w; canvas.height = h; }
  const c = canvas.getContext("2d");
  const at = (t) => [t.col * px + (t.row & 1) * (px / 2), t.row * px];
  for (const t of site.tiles) {
    c.fillStyle = isDiscovered(site, t) ? TERRAIN[t.terrain].color : "#1a0f0a";
    c.fillRect(...at(t), px, px);
  }
  const s = state.sites.indexOf(site);
  c.fillStyle = "#fff";
  for (const o of liveOutposts()) if (o.site === s) for (const t of buildings(o)) c.fillRect(...at(t), px, px);
  c.fillStyle = "#ff9f1c";
  for (const v of state.vehicles) if (v.site === s) { const [x, y] = at(site.tiles[v.tile]); c.fillRect(x - 1, y - 1, px + 2, px + 2); }
  if (landingZoneShown(site)) {
    const [x, y] = at(tileAt(site, ...SITES[site.id].landingZone));
    c.strokeStyle = "rgba(255, 210, 122, 0.9)";
    c.beginPath();
    c.arc(x + px / 2, y + px / 2, 5, 0, Math.PI * 2);
    c.stroke();
    c.fillStyle = "#ffd27a";
    for (const poi of sitePois(site)) if (site.found.includes(`poi:${poi.id}`)) { const [px2, py2] = at(tileAt(site, ...poi.at)); c.fillRect(px2 - 1, py2 - 1, px + 2, px + 2); }
  }
}

// Where orbital radar has mapped buried ice (SITES[…].orbitalIce): each of
// the site's ice zones, a faint blue glow over the map and the fog alike.
function drawOrbitalIce(site) {
  if (!Object.hasOwn(SITES, site.id) || !SITES[site.id].orbitalIce) return;
  for (const z of site.iceZones) {
    const c = tileMapCenter(tileAt(site, z.centre[0], z.centre[1]));
    const x = c.x - view.x, y = c.y - view.y, r = (z.radius + 1) * view.size * 1.75;
    if (x < -r || y < -r || x > window.innerWidth + r || y > window.innerHeight + r) continue;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, "rgba(120, 190, 255, 0.22)");
    g.addColorStop(0.7, "rgba(120, 190, 255, 0.12)");
    g.addColorStop(1, "rgba(120, 190, 255, 0)");
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
}

// Points of interest once out of the fog: a marker and a name, ticked once
// a crewed rover has been there.
function drawPois(site) {
  for (const poi of sitePois(site)) {
    const t = tileAt(site, poi.at[0], poi.at[1]);
    if (!isDiscovered(site, t)) continue;
    const { x, y } = tileCenter(t);
    if (x < -100 || y < -100 || x > window.innerWidth + 100 || y > window.innerHeight + 100) continue;
    const visited = site.visited.includes(poi.id);
    ctx.save();
    ctx.font = `${Math.round(view.size * 0.6)}px ${EMOJI_FONT}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("📍", x, y - view.size * 0.1);
    ctx.font = "bold 12px system-ui";
    ctx.textBaseline = "top";
    ctx.fillStyle = "rgba(255, 210, 122, 0.95)";
    ctx.shadowColor = "rgba(0, 0, 0, 0.8)";
    ctx.shadowBlur = 3;
    ctx.fillText(`${poi.name}${visited ? " ✓" : ""}`, x, y + view.size * 0.4);
    ctx.restore();
  }
}

// Whether a site's landing zone is marked: only where no outpost stands yet,
// since it's where a pioneer landing can still set down (step 22).
function landingZoneShown(site) {
  const s = state.sites.indexOf(site);
  return Object.hasOwn(SITES, site.id) && !liveOutposts().some((o) => o.site === s) &&
    !state.ships.some((sh) => sh.site === s && sh.status === "landed");
}

// A site's landing zone, marked through the fog: a dashed ring and a label.
function drawLandingZone(site) {
  if (!landingZoneShown(site)) return;
  const [col, row] = SITES[site.id].landingZone;
  const { x, y } = tileCenter(tileAt(site, col, row));
  const r = view.size * 2.6;
  if (x < -r || y < -r || x > window.innerWidth + r || y > window.innerHeight + r) return;
  ctx.save();
  ctx.setLineDash([8, 6]);
  ctx.lineWidth = 2;
  ctx.strokeStyle = "rgba(255, 210, 122, 0.85)";
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.font = "bold 12px system-ui";
  ctx.textAlign = "center";
  ctx.textBaseline = "bottom";
  ctx.fillStyle = "rgba(255, 210, 122, 0.95)";
  ctx.shadowColor = "rgba(0, 0, 0, 0.8)";
  ctx.shadowBlur = 3;
  ctx.fillText("🚀 Landing zone", x, y - r - 4);
  ctx.restore();
}
