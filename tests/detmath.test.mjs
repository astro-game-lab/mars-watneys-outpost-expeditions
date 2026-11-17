// js/detmath.js: sine, cosine and arcsine from + − × ÷ alone, so every engine rounds
// them the same way. Matching Math.sin and Math.cos is only a sanity check:
// what matters is that the results never change. The pinned outputs at the
// end catch any edit to the reduction or the polynomials.

import test from "node:test";
import assert from "node:assert/strict";
import { loadSim } from "./load-sim.mjs";

const { detSin, detCos, detAsin, DET_TRIG_MAX } = loadSim();
const TWO_PI = 2 * Math.PI;

// Inputs: a fine grid near zero, a coarse one out to the edge of the range,
// and points on and either side of every multiple of π/2 up to ±1000·π/2.
function* inputs() {
  for (let i = -20000; i <= 20000; i++) yield i * 1e-3;
  for (let i = -1000; i <= 1000; i++) yield i * (DET_TRIG_MAX / 1000);
  for (let k = -1000; k <= 1000; k++) for (const d of [0, 1e-12, -1e-12, 1e-6, -1e-6]) yield k * (Math.PI / 2) + d;
}

test("detSin and detCos agree with Math.sin and Math.cos to within 1e-15 over their range", () => {
  let worstSin = 0, worstCos = 0;
  for (const x of inputs()) {
    worstSin = Math.max(worstSin, Math.abs(detSin(x) - Math.sin(x)));
    worstCos = Math.max(worstCos, Math.abs(detCos(x) - Math.cos(x)));
  }
  assert.ok(worstSin < 1e-15, `sin off by ${worstSin}`);
  assert.ok(worstCos < 1e-15, `cos off by ${worstCos}`);
});

test("the temperature curve's inputs, 0 to π, are covered closely", () => {
  // outsideTempK() calls detCos(π · rise) with rise from 0 to 1.
  for (let i = 0; i <= 10000; i++) {
    const x = Math.PI * (i / 10000);
    assert.ok(Math.abs(detCos(x) - Math.cos(x)) <= 2.3e-16, `cos(${x})`);
  }
});

test("they repeat every 2π, and keep their symmetries", () => {
  // x + TWO_PI is rounded (by up to 9e-16 near 8), and TWO_PI is 2.4e-16 short
  // of 2π, so a period's shift can move the result by about 1.2e-15.
  for (let i = -500; i <= 500; i++) {
    const x = i * 0.0137;
    assert.ok(Math.abs(detSin(x + TWO_PI) - detSin(x)) < 3e-15, `sin at ${x}`);
    assert.ok(Math.abs(detCos(x + TWO_PI) - detCos(x)) < 3e-15, `cos at ${x}`);
    assert.ok(Object.is(detSin(-x), -detSin(x)) || (x === 0), `sin is odd at ${x}`);
    assert.equal(detCos(-x), detCos(x), `cos is even at ${x}`);
    assert.ok(Math.abs(detSin(x) ** 2 + detCos(x) ** 2 - 1) < 1e-15, `sin² + cos² at ${x}`);
  }
});

test("exact values where there are some", () => {
  assert.equal(detCos(0), 1);
  assert.ok(Object.is(detSin(0), 0));
  assert.ok(Object.is(detSin(-0), -0));
  assert.equal(detCos(Math.PI), -1);
  assert.equal(detSin(Math.PI / 2), 1);
  assert.equal(detCos(Math.PI / 3), 0.5000000000000001);   // Math.PI / 3 is just under π/3
});

test("the range has edges, and anything past them throws", () => {
  assert.ok(Number.isFinite(detSin(DET_TRIG_MAX)) && Number.isFinite(detCos(-DET_TRIG_MAX)));
  for (const x of [DET_TRIG_MAX * 1.000001, -DET_TRIG_MAX * 1.000001, 1e300, Infinity, -Infinity, NaN]) {
    // The error comes from the simulation's realm, so check its name, not its class.
    const rangeError = (e) => e.name === "RangeError" && /outside/.test(e.message);
    assert.throws(() => detSin(x), rangeError, `sin(${x})`);
    assert.throws(() => detCos(x), rangeError, `cos(${x})`);
  }
});

test("the outputs are pinned, bit for bit", () => {
  // Recorded from js/detmath.js when it was written. If one of these changes,
  // the simulation's results change everywhere: say so, and why, in the
  // commit that changes them.
  const SIN = [
    [0.5, 0.479425538604203],
    [1, 0.8414709848078965],
    [2, 0.9092974268256817],
    [3, 0.1411200080598672],
    [100, -0.5063656411097588],
    [-7.25, -0.8230808790115054],
    [823000, -0.11388411577893823],
  ];
  const COS = [
    [0.5, 0.8775825618903728],
    [1, 0.5403023058681398],
    [2, -0.4161468365471424],
    [3, -0.9899924966004454],
    [100, 0.8623188722876839],
    [-7.25, 0.5679241732886949],
    [823000, -0.9934940403310175],
  ];
  for (const [x, want] of SIN) assert.ok(Object.is(detSin(x), want), `detSin(${x}) = ${detSin(x)}, pinned ${want}`);
  for (const [x, want] of COS) assert.ok(Object.is(detCos(x), want), `detCos(${x}) = ${detCos(x)}, pinned ${want}`);
});

test("a fingerprint of 20 000 outputs is pinned too", () => {
  // A few pinned values can miss a small change to a coefficient, so hash the
  // exact bits of both functions over a grid across [−10, 10]. A change that
  // moves any of these outputs by even one bit changes the fingerprint.
  const f64 = new Float64Array(1), u32 = new Uint32Array(f64.buffer);
  let h = 0x811c9dc5;   // FNV-1a over each result's two 32-bit words
  const mix = (v) => { f64[0] = v; for (const w of u32) { h ^= w; h = Math.imul(h, 0x01000193); } };
  for (let i = 0; i < 10000; i++) {
    const x = -10 + i * 0.002000173;
    mix(detSin(x));
    mix(detCos(x));
  }
  assert.equal((h >>> 0).toString(16).padStart(8, "0"), "47d26da1");
});

// ---------- detAsin ----------

test("detAsin agrees with Math.asin to within 1e-15 across [−1, 1]", () => {
  let worst = 0;
  for (let i = -100000; i <= 100000; i++) {
    const x = i / 100000;
    worst = Math.max(worst, Math.abs(detAsin(x) - Math.asin(x)));
  }
  // The edges of fdlibm's ranges, and either side of them.
  for (const x of [0.5, 0.4999999999999999, 0.97499996423721313477, 0.975, 0.9999999999, 1.4901161193847656e-8, 1e-300]) {
    for (const y of [x, -x]) worst = Math.max(worst, Math.abs(detAsin(y) - Math.asin(y)));
  }
  assert.ok(worst < 1e-15, `off by ${worst}`);
});

test("detAsin is odd, exact at the ends, and keeps −0", () => {
  for (let i = 0; i <= 1000; i++) {
    const x = i / 1000;
    assert.ok(Object.is(detAsin(-x), -detAsin(x)), `at ${x}`);
  }
  assert.equal(detAsin(1), 1.5707963267948966);
  assert.equal(detAsin(-1), -1.5707963267948966);
  assert.ok(Object.is(detAsin(0), 0));
  assert.ok(Object.is(detAsin(-0), -0));
});

test("detAsin refuses anything outside [−1, 1]", () => {
  const rangeError = (e) => e.name === "RangeError" && /outside/.test(e.message);
  for (const x of [1.0000000000000002, -1.0000000000000002, 2, Infinity, -Infinity, NaN]) {
    assert.throws(() => detAsin(x), rangeError, `asin(${x})`);
  }
});

test("detAsin's outputs are pinned, bit for bit, with a fingerprint", () => {
  // Recorded from js/detmath.js when detAsin was written (step 9).
  const PINNED = [
    [0.1, 0.1001674211615598],
    [0.3, 0.3046926540153975],
    [0.5, 0.5235987755982989],
    [0.6, 0.6435011087932844],
    [0.9, 1.1197695149986342],
    [0.98, 1.3704614844717768],
    [-0.7, -0.775397496610753],
  ];
  for (const [x, want] of PINNED) assert.ok(Object.is(detAsin(x), want), `detAsin(${x}) = ${detAsin(x)}, pinned ${want}`);
  const f64 = new Float64Array(1), u32 = new Uint32Array(f64.buffer);
  let h = 0x811c9dc5;
  const mix = (v) => { f64[0] = v; for (const w of u32) { h ^= w; h = Math.imul(h, 0x01000193); } };
  // Two million points: a small change to a high-order coefficient moves only
  // a few dozen outputs in that many, so a coarse grid can miss it.
  for (let i = -1000000; i <= 1000000; i++) mix(detAsin(i / 1e6));
  assert.equal((h >>> 0).toString(16).padStart(8, "0"), "b6f8ed9d");
});

test("detExp agrees with Math.exp to within 1 ulp over its range", () => {
  const { detExp } = loadSim();
  let worst = 0;
  for (let i = 0; i <= 200000; i++) {
    const x = -700 + (1400 * i) / 200000;
    const a = detExp(x), b = Math.exp(x);
    worst = Math.max(worst, Math.abs(a - b) / b);
  }
  assert.ok(worst <= 2.3e-16, `worst relative error ${worst}`);
  for (const x of [0, 1e-12, -1e-12, 0.1, -0.1, 0.34, 0.35, 1, -1, 2.5, 10, -10, 0.7224]) {
    assert.ok(Math.abs(detExp(x) - Math.exp(x)) / Math.exp(x) <= 2.3e-16, `at ${x}`);
  }
});

test("detExp is pinned: the same bits on every engine", () => {
  const { detExp } = loadSim();
  // Recorded from js/detmath.js when detExp was written (step 22). Each is
  // within 1 ulp of Math.exp; exp(1) is 1 ulp above V8's.
  const bits = (v) => { const d = new DataView(new ArrayBuffer(8)); d.setFloat64(0, v); return d.getBigUint64(0).toString(16); };
  assert.equal(detExp(0), 1);
  assert.equal(detExp(1), 2.7182818284590455);
  assert.equal(bits(detExp(0.7224)), bits(2.0593697718533353));
  assert.equal(detExp(-1), 0.36787944117144233);
  assert.equal(detExp(10), 22026.465794806718);
  const rangeError = (e) => e.name === "RangeError" && /outside/.test(e.message);
  assert.throws(() => detExp(701), rangeError);
  assert.throws(() => detExp(NaN), rangeError);
});
