// Map geometry for drawing: where tiles are in pixels, how far the view may
// pan, and which chunks of the map are in view. Pure functions of a site's
// size and the hex size, with no DOM, so tests/view.test.mjs can check them.
// js/render.js draws with these; js/hexmap.js has the grid itself.
//
// Pointy-top hexes in odd-r offset layout: odd rows sit half a hex to the
// right. "Map pixels" have the map's top-left corner at 0, 0. The view is a
// camera: a map pixel (x, y) is drawn at screen (x − cam.x, y − cam.y).

const SQRT3 = Math.sqrt(3);
const CHUNK_TILES = 8;    // a chunk of the static layer is 8 × 8 tiles

// A tile's centre, in map pixels.
function hexCenter(size, col, row) {
  return {
    x: SQRT3 * size * (col + 0.5 * (row & 1)) + (SQRT3 / 2) * size,
    y: 1.5 * size * row + size,
  };
}

// The whole map's width and height, in pixels.
function mapSize(size, cols, rows) {
  return { w: SQRT3 * size * (cols + 0.5), h: size * (1.5 * (rows - 1) + 2) };
}

// The hex size Mars: Watney's Outpost 0.1.0 draws its 11 × 8 map at, in a
// window `w` × `h` px (its layoutView(), repeated here so tiles and sprites
// come out the same size as the original's): the grid fitted into the area
// right of the HUD, then shrunk 3% at a time, at most 40 times, while any
// tile lies under the clock box (`clock`: { left, top, right, bottom }).
function fitHexSize(w, h, clock, cols = 11, rows = 8) {
  const left = Math.min(300, w * 0.3);
  const availW = w - left - 20;
  const gridW = SQRT3 * (cols + 0.5);
  const gridH = 1.5 * (rows - 1) + 2;
  const underClock = (size) => {
    const ox = left + (availW - gridW * size) / 2 + (SQRT3 / 2) * size;
    const oy = (h - gridH * size) / 2 + size;
    const r = size * 0.6;
    for (let row = 0; row < rows; row++) {
      for (let col = 0; col < cols; col++) {
        const x = ox + SQRT3 * size * (col + 0.5 * (row & 1)), y = oy + 1.5 * size * row;
        if (x + r > clock.left && x - r < clock.right && y + r > clock.top && y - r < clock.bottom) return true;
      }
    }
    return false;
  };
  let size = Math.min((availW * 0.95) / gridW, (h * 0.85) / gridH);
  for (let i = 0; i < 40 && underClock(size); i++) size *= 0.97;
  return size;
}

// The column and row of the hex under a map pixel (it may lie off the map):
// pixel → fractional axial → cube rounding → odd-r offset.
function hexAt(size, x, y) {
  const px = x - (SQRT3 / 2) * size, py = y - size;
  const q = ((SQRT3 / 3) * px - (1 / 3) * py) / size;
  const r = ((2 / 3) * py) / size;
  const s = -q - r;
  let rq = Math.round(q), rr = Math.round(r);
  const rs = Math.round(s);
  const dq = Math.abs(rq - q), dr = Math.abs(rr - r), ds = Math.abs(rs - s);
  if (dq > dr && dq > ds) rq = -rr - rs;
  else if (dr > ds) rr = -rq - rs;
  return { col: rq + (rr - (rr & 1)) / 2 || 0, row: rr || 0 };   // || 0: never −0
}

// Where the camera may be, along one axis. `length` is the map's extent,
// `lo` and `hi` the part of the screen the map should show in (clear of the
// HUD and the clock), and `margin` how far past its edge the map may pan.
// A map that fits is centred, and can't pan. Returns { min, max }.
function panRange(length, lo, hi, margin) {
  if (length <= hi - lo) {
    const fixed = length / 2 - (lo + hi) / 2;
    return { min: fixed, max: fixed };
  }
  return { min: -(lo + margin), max: length - hi + margin };
}

// A camera clamped to what's allowed: { x, y } within the map's pan ranges.
// `area` is { left, top, right, bottom } on screen.
function clampCamera(cam, map, area, margin) {
  const rx = panRange(map.w, area.left, area.right, margin);
  const ry = panRange(map.h, area.top, area.bottom, margin);
  return {
    x: Math.min(rx.max, Math.max(rx.min, cam.x)),
    y: Math.min(ry.max, Math.max(ry.min, cam.y)),
  };
}

// Whether a map can pan at all within this screen area.
function canPan(map, area) {
  return map.w > area.right - area.left || map.h > area.bottom - area.top;
}

// The camera that puts a map pixel at the centre of the screen area.
function cameraCentredOn(x, y, area) {
  return { x: x - (area.left + area.right) / 2, y: y - (area.top + area.bottom) / 2 };
}

// The chunk a tile is in.
function chunkOf(col, row) {
  return { cx: Math.floor(col / CHUNK_TILES), cy: Math.floor(row / CHUNK_TILES) };
}

// A chunk's tiles, clipped to the map: { col0, col1, row0, row1 }, ends exclusive.
function chunkTiles(cx, cy, cols, rows) {
  return {
    col0: cx * CHUNK_TILES, col1: Math.min(cols, (cx + 1) * CHUNK_TILES),
    row0: cy * CHUNK_TILES, row1: Math.min(rows, (cy + 1) * CHUNK_TILES),
  };
}

// A chunk's pixel bounds on the map: its hexes, plus `pad` all round for
// what's drawn past a hex's edge (outlines, sprite corners).
function chunkBounds(size, cx, cy, cols, rows, pad) {
  const { col0, col1, row0, row1 } = chunkTiles(cx, cy, cols, rows);
  const oddShift = row1 - row0 > 1 ? (SQRT3 / 2) * size : (row0 & 1) * (SQRT3 / 2) * size;
  const x = SQRT3 * size * col0 - pad;
  const y = 1.5 * size * row0 - pad;
  return {
    x, y,
    w: SQRT3 * size * (col1 - col0) + oddShift + 2 * pad,
    h: 1.5 * size * (row1 - row0 - 1) + 2 * size + 2 * pad,
  };
}

// The tiles a screen of this size shows from this camera, clipped to the map,
// with one tile to spare all round: { col0, col1, row0, row1 }, ends exclusive.
function visibleTiles(size, cam, width, height, cols, rows) {
  const colW = SQRT3 * size, rowH = 1.5 * size;
  return {
    col0: Math.max(0, Math.floor(cam.x / colW) - 1),
    col1: Math.min(cols, Math.ceil((cam.x + width) / colW) + 1),
    row0: Math.max(0, Math.floor(cam.y / rowH) - 1),
    row1: Math.min(rows, Math.ceil((cam.y + height) / rowH) + 1),
  };
}

// The chunks those tiles fall in: { cx0, cx1, cy0, cy1 }, ends exclusive.
function visibleChunks(size, cam, width, height, cols, rows) {
  const v = visibleTiles(size, cam, width, height, cols, rows);
  if (v.col0 >= v.col1 || v.row0 >= v.row1) return { cx0: 0, cx1: 0, cy0: 0, cy1: 0 };
  return {
    cx0: Math.floor(v.col0 / CHUNK_TILES), cx1: Math.floor((v.col1 - 1) / CHUNK_TILES) + 1,
    cy0: Math.floor(v.row0 / CHUNK_TILES), cy1: Math.floor((v.row1 - 1) / CHUNK_TILES) + 1,
  };
}
