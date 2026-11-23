// Pathfinding for rovers (D13): A* over a site's hex grid.
//
// A rover can drive onto regolith, ice and high-resource ground. Rocky ground
// (boulder fields), impassable tiles, buildings (except those a rover may
// cross, `rovable`: a Landing Pad with no ship on it) and other rovers block it. The tile it starts on is
// always allowed: a Rover may have been built on rock.
//
// Fogged tiles block every rover for now (opts.fog "block"). Step 15 lets a
// crewed rover plan through fog as if it were passable ("assume").
//
// Every step costs the same, and the heuristic is the hex distance, so the
// path found is a shortest one. Ties break on f, then h, then tile index, so
// the same map always gives the same path.

// Whether a rover could drive onto a tile. `self` is the rover asking, whose
// own tiles don't block it.
function passable(site, t, opts = {}) {
  if (!isDiscovered(site, t)) return opts.fog === "assume";
  if (t.terrain === "rocky" || t.terrain === "impassable") return false;
  if (t.building && !BUILDINGS[t.building.type].rovable) return false;
  // A ship stands there, on its pad or bare ground, or is bound for the pad:
  // coming down, hopping in, or away at the station. A pad is reserved only
  // while no rover is on it (freePads()), so none is there when it lands.
  if (shipOn(site, t)) return false;
  const v = vehicleOn(site, t);
  return !v || v === opts.self;
}

// What a step onto a tile costs.
function stepCost(site, t) {
  return isDiscovered(site, t) ? 1 : FOG_STEP_COST;
}
const FOG_STEP_COST = 1.2;   // a known route is preferred when it's nearly as short

// A binary min-heap of [f, h, index] entries, ordered by f, then h, then index.
function heapLess(a, b) {
  return a[0] < b[0] || (a[0] === b[0] && (a[1] < b[1] || (a[1] === b[1] && a[2] < b[2])));
}
function heapPush(heap, e) {
  heap.push(e);
  let i = heap.length - 1;
  while (i > 0) {
    const p = (i - 1) >> 1;
    if (!heapLess(heap[i], heap[p])) break;
    [heap[i], heap[p]] = [heap[p], heap[i]];
    i = p;
  }
}
function heapPop(heap) {
  const top = heap[0], last = heap.pop();
  if (heap.length) {
    heap[0] = last;
    let i = 0;
    for (;;) {
      const l = 2 * i + 1, r = l + 1;
      let m = i;
      if (l < heap.length && heapLess(heap[l], heap[m])) m = l;
      if (r < heap.length && heapLess(heap[r], heap[m])) m = r;
      if (m === i) break;
      [heap[i], heap[m]] = [heap[m], heap[i]];
      i = m;
    }
  }
  return top;
}

// The shortest drive from tile `from` to tile `to` on a site, as the tile
// indices to enter in order (not including `from`), or null if there's none.
function findPath(site, from, to, opts = {}) {
  if (from === to || !passable(site, to, opts)) return null;
  const start = tileIndex(site, from), goal = tileIndex(site, to);
  const g = new Map([[start, 0]]), came = new Map(), closed = new Set();
  const heap = [];
  heapPush(heap, [hexDistance(from, to), hexDistance(from, to), start]);
  while (heap.length) {
    const [, , i] = heapPop(heap);
    if (closed.has(i)) continue;
    if (i === goal) {
      const path = [];
      for (let k = goal; k !== start; k = came.get(k)) path.push(k);
      return path.reverse();
    }
    closed.add(i);
    const t = site.tiles[i];
    for (const n of neighbors(site, t)) {
      const j = tileIndex(site, n);
      if (closed.has(j) || !passable(site, n, opts)) continue;
      const cost = g.get(i) + stepCost(site, n);
      if (g.has(j) && g.get(j) <= cost) continue;
      g.set(j, cost);
      came.set(j, i);
      const h = hexDistance(n, to);
      heapPush(heap, [cost + h, h, j]);
    }
  }
  return null;
}
