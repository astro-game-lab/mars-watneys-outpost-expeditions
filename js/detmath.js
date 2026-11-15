// Deterministic maths. JavaScript guarantees + − × ÷ and Math.sqrt to IEEE 754
// on every engine, but not Math.sin, Math.cos and the other transcendentals:
// each engine may round them differently. The simulation calls these instead,
// built from + − × ÷ alone, so a seed and the same moves give the same mission
// in every browser. tests/purity.test.mjs bans the Math versions in simulation
// files. Add a function here when a step first needs it, with its tests.
//
// detSin and detCos follow fdlibm (FreeBSD msun: e_rem_pio2.c, k_sin.c,
// k_cos.c), whose constants and kernels are used under this notice (see
// ATTRIBUTIONS.md):
//
//   Copyright (C) 1993 by Sun Microsystems, Inc. All rights reserved.
//
//   Developed at SunPro, a Sun Microsystems, Inc. business.
//   Permission to use, copy, modify, and distribute this
//   software is freely granted, provided that this notice
//   is preserved.
//
// The argument is reduced to r in [−π/4, π/4] by
// subtracting n·π/2, with π/2 split in three parts so the subtraction loses
// nothing, and the result comes from fdlibm's minimax polynomials for sin and
// cos on that interval.
//
// Range: finite |x| ≤ DET_TRIG_MAX (2^19 · π/2, about 823 550). Anything else
// throws a RangeError rather than quietly losing accuracy.
// Accuracy: within 1 ulp of the true value over that range (≤ 2.3e-16 for
// results near ±1), the same as fdlibm.

const DET_TRIG_MAX = 524288 * 1.5707963267948966;   // 2^19 · π/2: n·PIO2_1 stays exact

// π/2 in parts, as fdlibm splits it: PIO2_1 + PIO2_2 + PIO2_3 + PIO2_3T, with
// PIO2_2T the tail after the first two. Each head has 33 bits, so n·head is
// exact for |n| ≤ 2^20.
const INV_PIO2 = 6.36619772367581382433e-01;   // 2/π
const PIO2_1 = 1.57079632673412561417e+00;
const PIO2_2 = 6.07710050630396597660e-11;
const PIO2_2T = 2.02226624879595063154e-21;
const PIO2_3 = 2.02226624871116645580e-21;
const PIO2_3T = 8.47842766036889956997e-32;

// sin on [−π/4, π/4]: x + x³·(S1 + x²·(S2 + … + x²·S6))
const SIN_S1 = -1.66666666666666324348e-01;
const SIN_S2 = 8.33333333332248946124e-03;
const SIN_S3 = -1.98412698298579493134e-04;
const SIN_S4 = 2.75573137070700676789e-06;
const SIN_S5 = -2.50507602534068634195e-08;
const SIN_S6 = 1.58969099521155010221e-10;

// cos on [−π/4, π/4]: 1 − x²/2 + x⁴·(C1 + x²·(C2 + … + x²·C6))
const COS_C1 = 4.16666666666666019037e-02;
const COS_C2 = -1.38888888888741095749e-03;
const COS_C3 = 2.48015872894767294178e-05;
const COS_C4 = -2.75573143513906633035e-07;
const COS_C5 = 2.08757232129817482790e-09;
const COS_C6 = -1.13596475577881948265e-11;

// x = n·π/2 + (hi + lo), with |hi + lo| ≤ about π/4. Returns [n mod 4, hi, lo].
function detReduce(x) {
  if (!(Math.abs(x) <= DET_TRIG_MAX)) throw new RangeError(`detmath: ${x} is outside ±${DET_TRIG_MAX}`);
  const n = Math.round(x * INV_PIO2);
  // Cody–Waite reduction in three rounds, each carrying its rounding error forward.
  let r = x - n * PIO2_1;   // exact
  let t = r;
  let w = n * PIO2_2;
  r = t - w;
  w = n * PIO2_2T - ((t - r) - w);
  t = r;
  w = n * PIO2_3;
  r = t - w;
  w = n * PIO2_3T - ((t - r) - w);
  const hi = r - w;
  const lo = (r - hi) - w;
  return [((n % 4) + 4) % 4, hi, lo];
}

// fdlibm's __kernel_sin and __kernel_cos: x + y is the reduced argument.
function detSinKernel(x, y) {
  const z = x * x, v = z * x;
  const r = SIN_S2 + z * (SIN_S3 + z * (SIN_S4 + z * (SIN_S5 + z * SIN_S6)));
  return x - ((z * (0.5 * y - v * r) - y) - v * SIN_S1);
}
function detCosKernel(x, y) {
  const z = x * x, w2 = z * z;
  const r = z * (COS_C1 + z * (COS_C2 + z * COS_C3)) + w2 * w2 * (COS_C4 + z * (COS_C5 + z * COS_C6));
  const hz = 0.5 * z, w = 1 - hz;
  return w + (((1 - w) - hz) + (z * r - x * y));
}

function detSin(x) {
  if (x === 0) return x;   // keeps −0, as Math.sin does
  const [q, hi, lo] = detReduce(x);
  if (q === 0) return detSinKernel(hi, lo);
  if (q === 1) return detCosKernel(hi, lo);
  if (q === 2) return -detSinKernel(hi, lo);
  return -detCosKernel(hi, lo);
}

function detCos(x) {
  const [q, hi, lo] = detReduce(x);
  if (q === 0) return detCosKernel(hi, lo);
  if (q === 1) return -detSinKernel(hi, lo);
  if (q === 2) return -detCosKernel(hi, lo);
  return detSinKernel(hi, lo);
}
