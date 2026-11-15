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

// detAsin follows fdlibm's e_asin.c (same notice as above). For |x| < 0.5,
// asin x = x + x·R(x²), with R a rational minimax approximation; above that,
// asin x = π/2 − 2·asin(√((1 − x)/2)), computed in two parts so the
// subtraction loses nothing. Only + − × ÷ and Math.sqrt, which IEEE 754
// fixes exactly.
// Range: −1 ≤ x ≤ 1; anything else, NaN included, throws a RangeError.
// Accuracy: within 1 ulp of the true value, as fdlibm.
const ASIN_PIO2_HI = 1.57079632679489655800e+00;
const ASIN_PIO2_LO = 6.12323399573676603587e-17;
const ASIN_PIO4_HI = 7.85398163397448278999e-01;
const ASIN_PS0 = 1.66666666666666657415e-01;
const ASIN_PS1 = -3.25565818622400915405e-01;
const ASIN_PS2 = 2.01212532134862925881e-01;
const ASIN_PS3 = -4.00555345006794114027e-02;
const ASIN_PS4 = 7.91534994289814532176e-04;
const ASIN_PS5 = 3.47933107596021167570e-05;
const ASIN_QS1 = -2.40339491173441421878e+00;
const ASIN_QS2 = 2.02094576023350569471e+00;
const ASIN_QS3 = -6.88283971605453293030e-01;
const ASIN_QS4 = 7.70381505559019352791e-02;
// fdlibm tests the high 32 bits of |x| against 0x3FEF3333: the same as
// comparing |x| with the double whose high word that is and low word is 0.
const ASIN_NEAR_ONE = 0.97499996423721313477;   // 0x3FEF3333_00000000
const asinBits = new DataView(new ArrayBuffer(8));

// R(t) = P(t)/Q(t), shared by both ranges.
function asinP(t) { return t * (ASIN_PS0 + t * (ASIN_PS1 + t * (ASIN_PS2 + t * (ASIN_PS3 + t * (ASIN_PS4 + t * ASIN_PS5))))); }
function asinQ(t) { return 1 + t * (ASIN_QS1 + t * (ASIN_QS2 + t * (ASIN_QS3 + t * ASIN_QS4))); }

function detAsin(x) {
  const ax = Math.abs(x);
  if (!(ax <= 1)) throw new RangeError(`detmath: asin(${x}) is outside [-1, 1]`);
  if (ax === 1) return x * ASIN_PIO2_HI + x * ASIN_PIO2_LO;
  if (ax < 0.5) {
    if (ax < 1.4901161193847656e-8) return x;   // 2^-26: asin x = x to double precision
    const t = x * x;
    return x + x * (asinP(t) / asinQ(t));
  }
  const t = (1 - ax) * 0.5;
  const p = asinP(t), q = asinQ(t);
  const s = Math.sqrt(t);
  let r;
  if (ax >= ASIN_NEAR_ONE) {
    r = ASIN_PIO2_HI - (2 * (s + s * (p / q)) - ASIN_PIO2_LO);
  } else {
    asinBits.setFloat64(0, s);       // w: s with its low 32 bits cleared
    asinBits.setUint32(4, 0);
    const w = asinBits.getFloat64(0);
    const c = (t - w * w) / (s + w);
    const p2 = 2 * s * (p / q) - (ASIN_PIO2_LO - 2 * c);
    const q2 = ASIN_PIO4_HI - 2 * w;
    r = ASIN_PIO4_HI - (p2 - q2);
  }
  return x > 0 ? r : -r;
}
