// A polar grid on a rectangle of a plane: circles r = const and rays θ = const around a centre,
// clipped to the rectangle. The 3D views draw it on their floor (or on the complex plane) in place
// of the square grid when the grid switch is on polar; the 2D view draws its own on the canvas and
// shares the angle labels.

export const RAY_MINOR = Math.PI / 12; // rays every 15°,
export const RAY_MAJOR = Math.PI / 6; // stronger every 30°

/** θ as a multiple of π: π/6, 2π/3, … (θ in [0, 2π), k a count of π/6). */
export function angleLabel(k: number) {
  if (k === 0) return '0';
  const d = 6, gcd = (a: number, b: number): number => (b ? gcd(b, a % b) : a);
  const q = gcd(k, d), n = k / q, m = d / q;
  return `${n === 1 ? '' : n}π${m === 1 ? '' : `/${m}`}`;
}

type Rect = { u0: number; u1: number; v0: number; v1: number };

/** The part of the segment a → b inside the rectangle (Liang–Barsky), or null. */
function clip(r: Rect, au: number, av: number, bu: number, bv: number): [number, number, number, number] | null {
  let t0 = 0, t1 = 1;
  const du = bu - au, dv = bv - av;
  for (const [p, q] of [[-du, au - r.u0], [du, r.u1 - au], [-dv, av - r.v0], [dv, r.v1 - av]] as const) {
    if (p === 0) { if (q < 0) return null; continue; }
    const t = q / p;
    if (p < 0) { if (t > t1) return null; if (t > t0) t0 = t; } else { if (t < t0) return null; if (t < t1) t1 = t; }
  }
  return [au + t0 * du, av + t0 * dv, au + t1 * du, av + t1 * dv];
}

/** Segments (u, v, u, v, … flat) of the polar grid around (cu, cv): circles every `minor`, those at a
 *  multiple of `step` among the major ones, and rays every 15° (major every 30°), all clipped to the
 *  rectangle; and labels: θ near the end of each major ray, a little inside the rectangle (where the
 *  ray is long enough to carry one). */
export function polarGrid(r: Rect, cu: number, cv: number, step: number, minor: number) {
  const minorPts: number[] = [], majorPts: number[] = [];
  const labels: { u: number; v: number; text: string }[] = [];
  const corners = [[r.u0, r.v0], [r.u0, r.v1], [r.u1, r.v0], [r.u1, r.v1]];
  const rMax = Math.max(...corners.map(([u, v]) => Math.hypot(u - cu, v - cv)));
  const du = cu < r.u0 ? r.u0 - cu : cu > r.u1 ? cu - r.u1 : 0;
  const dv = cv < r.v0 ? r.v0 - cv : cv > r.v1 ? cv - r.v1 : 0;
  const rMin = Math.hypot(du, dv);
  if (!(minor > 0) || !(rMax > 0)) return { minor: minorPts, major: majorPts, labels };

  // Circles, as 128-gons, each side clipped.
  const isMajor = (x: number) => Math.abs(x / step - Math.round(x / step)) < 1e-6;
  const N = 128;
  const k0 = Math.max(1, Math.ceil(rMin / minor)), k1 = Math.floor(rMax / minor);
  for (let k = k0; k <= k1 && k - k0 < 400; k++) {
    const rad = k * minor, out = isMajor(rad) ? majorPts : minorPts;
    for (let i = 0; i < N; i++) {
      const a = (i / N) * Math.PI * 2, b = ((i + 1) / N) * Math.PI * 2;
      const s = clip(r, cu + rad * Math.cos(a), cv + rad * Math.sin(a), cu + rad * Math.cos(b), cv + rad * Math.sin(b));
      if (s) out.push(...s);
    }
  }

  // Rays, and θ labels on the major ones.
  const size = Math.min(r.u1 - r.u0, r.v1 - r.v0);
  for (let k = 0; k < 24; k++) {
    const a = k * RAY_MINOR, c = Math.cos(a), sn = Math.sin(a);
    const s = clip(r, cu + c * rMin, cv + sn * rMin, cu + c * rMax, cv + sn * rMax);
    if (!s) continue;
    const major = k % 2 === 0;
    (major ? majorPts : minorPts).push(...s);
    if (!major) continue;
    // From the centre to where the ray leaves the rectangle.
    const len = Math.hypot(s[2] - cu, s[3] - cv);
    if (len < size * 0.3) continue;
    const at = len - size * 0.06;
    labels.push({ u: cu + c * at, v: cv + sn * at, text: angleLabel(k / 2) });
  }
  return { minor: minorPts, major: majorPts, labels };
}
