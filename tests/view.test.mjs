// Map geometry for drawing (js/view.js): tile positions, picking, pan limits
// and chunks. Drawing itself is checked in a browser; this is the arithmetic
// it rests on, checked against brute force.

import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { ROOT } from "./load-sim.mjs";

const ctx = vm.createContext({});
vm.runInContext(fs.readFileSync(path.join(ROOT, "js/view.js"), "utf8"), ctx, { filename: "js/view.js" });
const v = new Proxy({}, { get: (_, name) => vm.runInContext(String(name), ctx) });

const SIZE = 34, COLS = 96, ROWS = 64;
const SQRT3 = Math.sqrt(3);

// A hex's six corners, in map pixels.
function corners(col, row) {
  const c = v.hexCenter(SIZE, col, row);
  return [0, 1, 2, 3, 4, 5].map((i) => {
    const a = (Math.PI / 180) * (60 * i - 30);
    return { x: c.x + SIZE * Math.cos(a), y: c.y + SIZE * Math.sin(a) };
  });
}

test("the hex under a tile's centre, and anywhere well inside it, is that tile", () => {
  for (let row = 0; row < 20; row++) {
    for (let col = 0; col < 20; col++) {
      const c = v.hexCenter(SIZE, col, row);
      for (const [dx, dy] of [[0, 0], [0.7, 0], [-0.7, 0], [0, 0.8], [0, -0.8], [0.5, 0.5], [-0.5, -0.5]]) {
        const h = v.hexAt(SIZE, c.x + dx * SIZE, c.y + dy * SIZE);
        assert.deepEqual([h.col, h.row], [col, row], `${col},${row} offset ${dx},${dy}`);
      }
    }
  }
});

test("the map's size holds every hex, touching each edge", () => {
  const m = v.mapSize(SIZE, COLS, ROWS);
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const [col, row] of [[0, 0], [COLS - 1, 0], [0, 1], [COLS - 1, 1], [0, ROWS - 1], [COLS - 1, ROWS - 1]]) {
    for (const p of corners(col, row)) {
      minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x);
      minY = Math.min(minY, p.y); maxY = Math.max(maxY, p.y);
    }
  }
  const eq = (a, b) => Math.abs(a - b) < 1e-9;
  assert.ok(eq(minX, 0) && eq(minY, 0), `${minX}, ${minY}`);
  assert.ok(eq(maxX, m.w) && eq(maxY, m.h), `${maxX} vs ${m.w}, ${maxY} vs ${m.h}`);
});

test("chunks split the map into whole CHUNK_TILES-square blocks, and each one's bounds hold its hexes", () => {
  const seen = new Set();
  for (let cy = 0; cy * v.CHUNK_TILES < ROWS; cy++) {
    for (let cx = 0; cx * v.CHUNK_TILES < COLS; cx++) {
      const t = v.chunkTiles(cx, cy, COLS, ROWS);
      const b = v.chunkBounds(SIZE, cx, cy, COLS, ROWS, 0);
      for (let row = t.row0; row < t.row1; row++) {
        for (let col = t.col0; col < t.col1; col++) {
          const key = `${col},${row}`;
          assert.ok(!seen.has(key), `${key} in two chunks`);
          seen.add(key);
          const c = v.chunkOf(col, row);
          assert.deepEqual([c.cx, c.cy], [cx, cy]);
          for (const p of corners(col, row)) {
            assert.ok(p.x >= b.x - 1e-9 && p.x <= b.x + b.w + 1e-9 && p.y >= b.y - 1e-9 && p.y <= b.y + b.h + 1e-9,
              `chunk ${cx},${cy} misses a corner of ${key}`);
          }
        }
      }
    }
  }
  assert.equal(seen.size, COLS * ROWS);
});

test("the visible tiles and chunks include every hex that touches the screen", () => {
  const W = 1366, H = 768;
  for (const cam of [{ x: 0, y: 0 }, { x: 1234.5, y: 987.6 }, { x: -300, y: -40 }, { x: 4000, y: 2900 }]) {
    const vt = v.visibleTiles(SIZE, cam, W, H, COLS, ROWS);
    const vc = v.visibleChunks(SIZE, cam, W, H, COLS, ROWS);
    for (let row = 0; row < ROWS; row++) {
      for (let col = 0; col < COLS; col++) {
        const onScreen = corners(col, row).some((p) => p.x - cam.x >= 0 && p.x - cam.x <= W && p.y - cam.y >= 0 && p.y - cam.y <= H);
        if (!onScreen) continue;
        assert.ok(col >= vt.col0 && col < vt.col1 && row >= vt.row0 && row < vt.row1, `tile ${col},${row} from ${cam.x},${cam.y}`);
        const c = v.chunkOf(col, row);
        assert.ok(c.cx >= vc.cx0 && c.cx < vc.cx1 && c.cy >= vc.cy0 && c.cy < vc.cy1, `chunk of ${col},${row}`);
      }
    }
  }
});

test("a map that fits the screen area is centred in it and can't pan", () => {
  const map = v.mapSize(SIZE, 11, 8);
  const area = { left: 310, top: 8, right: 1150, bottom: 760 };
  assert.equal(v.canPan(map, area), false);
  const a = v.clampCamera({ x: -9999, y: 9999 }, map, area, 24);
  const b = v.clampCamera({ x: 9999, y: -9999 }, map, area, 24);
  assert.deepEqual({ ...a }, { ...b }, "nowhere to pan to");
  assert.ok(Math.abs(-a.x - area.left - ((area.right - area.left) - map.w) / 2) < 1e-9, "centred across");
  assert.ok(Math.abs(-a.y - area.top - ((area.bottom - area.top) - map.h) / 2) < 1e-9, "centred down");
});

test("a big map pans until its edges, plus the margin, reach the screen area's edges", () => {
  const map = v.mapSize(SIZE, COLS, ROWS);
  const area = { left: 310, top: 8, right: 1150, bottom: 760 }, margin = 24;
  assert.equal(v.canPan(map, area), true);
  const topLeft = v.clampCamera({ x: -1e6, y: -1e6 }, map, area, margin);
  assert.equal(-topLeft.x, area.left + margin, "the map's left edge stops just right of the HUD");
  assert.equal(-topLeft.y, area.top + margin);
  const bottomRight = v.clampCamera({ x: 1e6, y: 1e6 }, map, area, margin);
  assert.equal(map.w - bottomRight.x, area.right - margin, "its right edge stops just left of the clock");
  assert.equal(map.h - bottomRight.y, area.bottom - margin);
  const mid = { x: 2000, y: 1500 };
  assert.deepEqual({ ...v.clampCamera(mid, map, area, margin) }, mid, "anywhere in between is left alone");
});

test("centring on a map pixel puts it at the middle of the screen area", () => {
  const area = { left: 310, top: 8, right: 1150, bottom: 760 };
  const cam = v.cameraCentredOn(3000, 2000, area);
  assert.equal(3000 - cam.x, (area.left + area.right) / 2);
  assert.equal(2000 - cam.y, (area.top + area.bottom) / 2);
  assert.ok(Math.abs(SQRT3 * SIZE - (v.hexCenter(SIZE, 1, 0).x - v.hexCenter(SIZE, 0, 0).x)) < 1e-9, "one column is √3 × size across");
});

// Mars: Watney's Outpost 0.1.0 (js/render.js, layoutView()) fits its 11 × 8
// map to the window; Expeditions draws its big sites at that same hex size.
// The expected sizes are that function's, worked out by hand from its formula:
// min(0.95 × (w − min(300, 0.3w) − 20) / (√3 × 11.5), 0.85h / 12.5).
test("the hex size is the one the original game fits its 11 × 8 map to", () => {
  const farAway = { left: 1e9, top: 1e9, right: 1e9, bottom: 1e9 };   // a clock under no tile
  const expected = (w, h) => Math.min((0.95 * (w - Math.min(300, 0.3 * w) - 20)) / (SQRT3 * 11.5), (0.85 * h) / 12.5);
  for (const [w, h] of [[1366, 768], [1920, 1080], [1280, 720], [2560, 1440], [800, 600]]) {
    assert.ok(Math.abs(v.fitHexSize(w, h, farAway) - expected(w, h)) < 1e-9, `${w} × ${h}`);
  }
  assert.ok(Math.abs(v.fitHexSize(1920, 1080, farAway) - 73.44) < 0.01, "about 73 px at 1080p");
  // The clock box over the top-right corner shrinks the grid 3% at a time until no tile is under it.
  const clock = { left: 1718, top: 12, right: 1908, bottom: 140 };
  const size = v.fitHexSize(1920, 1080, clock);
  assert.ok(size < expected(1920, 1080));
  const k = Math.log(size / expected(1920, 1080)) / Math.log(0.97);
  assert.ok(Math.abs(k - Math.round(k)) < 1e-9, "a whole number of 3% steps");
});
