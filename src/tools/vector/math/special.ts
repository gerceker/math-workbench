// Real special functions for the vector field tool: Γ, erf, erfc (the complex grapher has complex
// versions in tools/complex/math/special.ts).

/** Euler–Mascheroni constant γ. */
export const EULER_GAMMA = 0.5772156649015329;

// Lanczos approximation, g = 7, n = 9 (about 15 digits).
const G = 7;
const C = [
  0.99999999999980993, 676.5203681218851, -1259.1392167224028, 771.32342877765313, -176.61502916214059,
  12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7,
];

/** Γ(x) for real x: NaN at 0, −1, −2, …; reflection Γ(x)Γ(1−x) = π / sin(πx) below 1/2. */
export function gamma(x: number): number {
  if (Number.isNaN(x)) return NaN;
  if (x <= 0 && Number.isInteger(x)) return NaN;
  if (x < 0.5) return Math.PI / (Math.sin(Math.PI * x) * gamma(1 - x));
  if (x > 171.7) return Infinity;
  // Whole numbers up to 20 exactly.
  if (Number.isInteger(x) && x <= 21) { let f = 1; for (let k = 2; k < x; k++) f *= k; return f; }
  x -= 1;
  let a = C[0];
  const t = x + G + 0.5;
  for (let k = 1; k < 9; k++) a += C[k] / (x + k);
  return Math.sqrt(2 * Math.PI) * Math.pow(t, x + 0.5) * Math.exp(-t) * a;
}

/** erfc(x) = 1 − erf(x) for x ≥ 2.5, as a continued fraction (Lentz), accurate where it is tiny. */
function erfcLarge(x: number): number {
  // erfc x = e^{−x²}/√π · 1/(x + (1/2)/(x + 1/(x + (3/2)/(x + 2/(x + …)))))
  const tiny = 1e-300;
  let f = x, c = x, d = 0;
  for (let n = 1; n < 200; n++) {
    const a = n / 2;
    d = x + a * d; d = Math.abs(d) < tiny ? tiny : d; d = 1 / d;
    c = x + a / c; c = Math.abs(c) < tiny ? tiny : c;
    const delta = c * d;
    f *= delta;
    if (Math.abs(delta - 1) < 1e-16) break;
  }
  return Math.exp(-x * x) / (Math.sqrt(Math.PI) * f);
}

/** erf(x) = (2/√π) ∫₀ˣ e^{−t²} dt. */
export function erf(x: number): number {
  if (Number.isNaN(x)) return NaN;
  const ax = Math.abs(x);
  if (ax >= 2.5) return Math.sign(x) * (1 - erfcLarge(ax));
  // Taylor series: (2/√π) Σ (−1)ⁿ x^{2n+1} / (n! (2n+1)).
  let term = x, sum = x;
  const x2 = x * x;
  for (let n = 1; n < 100; n++) {
    term *= -x2 / n;
    const add = term / (2 * n + 1);
    sum += add;
    if (Math.abs(add) < 1e-17 * Math.abs(sum)) break;
  }
  return (2 / Math.sqrt(Math.PI)) * sum;
}

/** erfc(x) = 1 − erf(x), keeping its digits for large x. */
export function erfc(x: number): number {
  if (Number.isNaN(x)) return NaN;
  if (x >= 2.5) return erfcLarge(x);
  if (x <= -2.5) return 2 - erfcLarge(-x);
  return 1 - erf(x);
}
