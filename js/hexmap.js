// Hex map: pointy-top hexes in "odd-r" offset layout (from tile-game-demo).
// The terrain generator uses the mission's seeded generator (js/rng.js).
// Pixel layout and picking are drawing concerns, so they live in js/render.js.
//
// A site is one map: { id, cols, rows, tiles }, its tiles in row-major order.
// A tile's identity is { site, index }: the site's index in state.sites and
// index = row * cols + col. Anything kept from step to step stores that pair,
// never a tile object.

// Terrain from a handmade map (rows of TERRAIN_CHARS), or drawn from the
// mission's seeded generator.
function createTiles(rng, map, cols, rows) {
  const tiles = [];
  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < cols; col++) {
      const terrain = map ? TERRAIN_CHARS[map[row][col]] : pickWeighted(rng, TERRAIN_WEIGHTS);
      tiles.push({ col, row, terrain, building: null });
    }
  }
  return tiles;
}

function tileAt(site, col, row) {
  if (col < 0 || row < 0 || col >= site.cols || row >= site.rows) return null;
  return site.tiles[row * site.cols + col];
}

// A tile's index in its site, and its identity.
const tileIndex = (site, t) => t.row * site.cols + t.col;
const tileId = (site, t) => ({ site: state.sites.indexOf(site), index: tileIndex(site, t) });
const tileOf = (id) => state.sites[id.site].tiles[id.index];
const sameTile = (a, b) => !!a && !!b && a.site === b.site && a.index === b.index;

// Odd-r offset neighbours: odd rows are shifted right by half a hex.
function neighbors(site, t) {
  const d = t.row & 1
    ? [[1, 0], [-1, 0], [0, -1], [1, -1], [0, 1], [1, 1]]
    : [[1, 0], [-1, 0], [-1, -1], [0, -1], [-1, 1], [0, 1]];
  return d.map(([dc, dr]) => tileAt(site, t.col + dc, t.row + dr)).filter(Boolean);
}

// Steps between two tiles on the grid: odd-r offset to cube coordinates.
function hexDistance(a, b) {
  const ax = a.col - (a.row - (a.row & 1)) / 2, bx = b.col - (b.row - (b.row & 1)) / 2;
  const ay = a.row, by = b.row;
  return Math.max(Math.abs(ax - bx), Math.abs(ay - by), Math.abs((-ax - ay) - (-bx - by)));
}

// True if the rest of `removed`'s outpost still forms one connected group.
function staysConnected(site, removed) {
  const occupied = buildings(outpostOf(site, removed)).filter((t) => t !== removed);
  if (!occupied.length) return false; // never remove the last building
  const seen = new Set([occupied[0]]);
  const stack = [occupied[0]];
  while (stack.length) {
    for (const n of neighbors(site, stack.pop())) {
      if (n.building && n !== removed && !seen.has(n)) {
        seen.add(n);
        stack.push(n);
      }
    }
  }
  return seen.size === occupied.length;
}

// Empty, passable, discovered tile next to an outpost's building, or next to
// a parked rover with crew aboard, who can found a new outpost there (D11).
// A Rover under construction doesn't count: it drives off its tile when it's
// done, so nothing may depend on it to connect.
function canPlaceOn(site, t) {
  if (!t || t.building || t.terrain === "impassable" || !isDiscovered(site, t)) return false;
  return neighbors(site, t).some((n) => n.building && !BUILDINGS[n.building.type].vehicle) || !!foundingRover(site, t);
}

function canDemolish(site, t) {
  return !!t && !!t.building && staysConnected(site, t);
}
