// Turns a freehand stroke on the plane into a parametric curve by trigonometric interpolation:
// z(t) = Σ c_k e^{ikt}, k = −N … N (a Fourier series, the natural form of a closed curve in C), written
// as z = … for the complex grapher or as (x(t), y(t)) with sines and cosines for the vector tool. The stroke is resampled at equal arc length, its discrete Fourier transform is
// taken, and the smallest band of frequencies that stays within about a pixel and a half of the
// stroke is kept.
//
// A closed stroke (it ends near its start) runs once around for t in [0, 2π], at constant speed.
// An open stroke is run over t in [0, π] at arc length s = L(1 − cos t)/2: it slows to a stop at
// each end and t in [π, 2π] runs it back, so z(t) is smooth and even, and the series is a cosine
// series z(t) = Σ a_k cos(kt) (a Chebyshev expansion), with no ringing at the ends.

type P = { x: number; y: number };

const M = 512; // resampled points
const MAX_N = 30; // at most 2·30 + 1 terms
const TOL_PX = 2.5; // fitting tolerance, in screen pixels (looser than the mouse's jitter)
const CLOSE_PX = 24; // ends closer than this (and a long enough stroke) make a closed curve

export type FittedCurve = { latex: string; tMin: number; tMax: number; terms: number; closed: boolean };

/** How the curve is written: z = Σ c_k e^{ikt} (complex), or (x(t), y(t)) in cos kt and sin kt (xy). */
export type CurveForm = 'complex' | 'xy';

/** Fits a stroke given in data coordinates; scale = pixels per data unit. Null if too short. */
export function fitCurve(stroke: P[], scale: number, form: CurveForm = 'complex'): FittedCurve | null {
  // Drop repeated points.
  const pts: P[] = [];
  for (const p of stroke) {
    const q = pts[pts.length - 1];
    if (!q || Math.hypot(p.x - q.x, p.y - q.y) * scale > 0.5) pts.push(p);
  }
  if (pts.length < 3) return null;
  let length = 0;
  for (let i = 1; i < pts.length; i++) length += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
  if (length * scale < 15) return null;

  const a = pts[0], b = pts[pts.length - 1];
  const closed = Math.hypot(a.x - b.x, a.y - b.y) * scale < CLOSE_PX && length * scale > 4 * CLOSE_PX;
  // The path (closed: back to the start) and its arc length; then z at t = 2πj/M.
  const path = closed ? [...pts, a] : pts;
  const cum = [0];
  for (let i = 1; i < path.length; i++) cum.push(cum[i - 1] + Math.hypot(path[i].x - path[i - 1].x, path[i].y - path[i - 1].y));
  const total = cum[cum.length - 1];
  const xs = new Float64Array(M), ys = new Float64Array(M);
  for (let j = 0; j < M; j++) {
    const t = (2 * Math.PI * j) / M;
    const s = closed ? (total * j) / M : (total * (1 - Math.cos(t))) / 2;
    let lo = 0, hi = path.length - 1; // the segment holding arc length s
    while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (cum[mid] <= s) lo = mid; else hi = mid; }
    const f = (s - cum[lo]) / (cum[hi] - cum[lo] || 1);
    xs[j] = path[lo].x + (path[hi].x - path[lo].x) * f;
    ys[j] = path[lo].y + (path[hi].y - path[lo].y) * f;
  }

  // c_k = (1/M) Σ z_j e^{−2πi kj/M}
  const coef = (k: number) => {
    let re = 0, im = 0;
    for (let j = 0; j < M; j++) {
      const th = (-2 * Math.PI * k * j) / M, c = Math.cos(th), s = Math.sin(th);
      re += xs[j] * c - ys[j] * s;
      im += xs[j] * s + ys[j] * c;
    }
    return { re: re / M, im: im / M };
  };

  // Add the frequencies ±1, ±2, … until the series is within tolerance everywhere.
  const tol = TOL_PX / scale;
  const terms = new Map<number, { re: number; im: number }>([[0, coef(0)]]);
  const rx = new Float64Array(M).fill(terms.get(0)!.re), ry = new Float64Array(M).fill(terms.get(0)!.im);
  const add = (k: number) => {
    const c = coef(k);
    terms.set(k, c);
    for (let j = 0; j < M; j++) {
      const th = (2 * Math.PI * k * j) / M, cs = Math.cos(th), sn = Math.sin(th);
      rx[j] += c.re * cs - c.im * sn;
      ry[j] += c.re * sn + c.im * cs;
    }
  };
  for (let n = 1; n <= MAX_N; n++) {
    add(n); add(-n);
    let err = 0;
    for (let j = 0; j < M; j++) err = Math.max(err, Math.hypot(rx[j] - xs[j], ry[j] - ys[j]));
    if (err < tol) break;
  }

  // Round the coefficients to a step well under a pixel; drop the ones that round to nothing.
  const unit = Math.pow(10, Math.floor(Math.log10(0.25 / scale / Math.sqrt(terms.size))));
  const digits = Math.max(0, -Math.floor(Math.log10(unit) + 1e-9));
  const round = (v: number) => +(Math.round(v / unit) * unit).toFixed(digits) || 0;
  if (form === 'xy') return xyCurve(terms, closed, round);
  const parts: string[] = [];
  if (closed) {
    const order = [...terms.keys()].sort((p, q) => Math.abs(p) - Math.abs(q) || q - p); // 0, 1, −1, 2, −2 …
    for (const k of order) {
      const c = terms.get(k)!;
      const t = term(round(c.re), round(c.im), k);
      if (t) parts.push(t);
    }
  } else {
    // Even in t: c_k = c_−k, so c_k e^{ikt} + c_−k e^{−ikt} = 2c_k cos(kt).
    for (const k of [...terms.keys()].filter((k) => k >= 0).sort((p, q) => p - q)) {
      const c = terms.get(k)!, m = k === 0 ? 1 : 2;
      const t = cosTerm(round(m * c.re), round(m * c.im), k);
      if (t) parts.push(t);
    }
  }
  if (!parts.length) return null;
  const latex = 'z=' + parts.map((p, i) => (i === 0 || p.startsWith('-') ? p : '+' + p)).join('');
  return { latex, tMin: 0, tMax: closed ? 2 * Math.PI : Math.PI, terms: parts.length, closed };
}

/** The curve as (x(t), y(t)): z(t) = Σ c_k e^{ikt} taken apart into real and imaginary parts,
 *  x = Σ (a_k cos kt + b_k sin kt), y likewise; an open stroke's series is even, cosines only. */
function xyCurve(terms: Map<number, { re: number; im: number }>, closed: boolean, round: (v: number) => number): FittedCurve | null {
  const zero = { re: 0, im: 0 };
  const xs: string[] = [], ys: string[] = [];
  const ks = [...terms.keys()].filter((k) => k >= 0).sort((p, q) => p - q);
  for (const k of ks) {
    const c = terms.get(k)!, d = terms.get(-k) ?? zero;
    if (k === 0) { xs.push(realTerm(round(c.re), '')); ys.push(realTerm(round(c.im), '')); continue; }
    const cos = `\\cos\\left(${k === 1 ? '' : k}t\\right)`, sin = `\\sin\\left(${k === 1 ? '' : k}t\\right)`;
    if (!closed) { xs.push(realTerm(round(2 * c.re), cos)); ys.push(realTerm(round(2 * c.im), cos)); continue; }
    xs.push(realTerm(round(c.re + d.re), cos), realTerm(round(d.im - c.im), sin));
    ys.push(realTerm(round(c.im + d.im), cos), realTerm(round(c.re - d.re), sin));
  }
  const sum = (ps: string[]) => {
    const kept = ps.filter(Boolean);
    return kept.length ? kept.map((q, i) => (i === 0 || q.startsWith('-') ? q : '+' + q)).join('') : '0';
  };
  const x = sum(xs), y = sum(ys);
  if (x === '0' && y === '0') return null;
  return { latex: `\\left(${x},${y}\\right)`, tMin: 0, tMax: closed ? 2 * Math.PI : Math.PI, terms: xs.length + ys.length, closed };
}

/** a·f as LaTeX (f a cos or sin, '' for a constant), or '' when a = 0. */
function realTerm(a: number, f: string): string {
  if (a === 0) return '';
  if (!f) return `${a}`;
  return a === 1 ? f : a === -1 ? `-${f}` : `${a}${f}`;
}

/** c·cos(kt) as LaTeX, or '' when c = 0. */
function cosTerm(re: number, im: number, k: number): string {
  if (re === 0 && im === 0) return '';
  const f = k === 0 ? '' : `\\cos\\left(${k === 1 ? '' : k}t\\right)`;
  const imPart = im === 1 ? 'i' : im === -1 ? '-i' : `${im}i`;
  if (im === 0) return k !== 0 && re === 1 ? f : k !== 0 && re === -1 ? `-${f}` : `${re}${f}`;
  if (re === 0) return `${imPart}${f}`;
  const both = `${re}${im < 0 ? '' : '+'}${imPart}`;
  return k === 0 ? both : `\\left(${both}\\right)${f}`;
}

/** c·e^{ikt} as LaTeX, or '' when c = 0. */
function term(re: number, im: number, k: number): string {
  if (re === 0 && im === 0) return '';
  const exp = k === 0 ? '' : `e^{${k === 1 ? '' : k === -1 ? '-' : k}it}`;
  const imPart = im === 1 ? 'i' : im === -1 ? '-i' : `${im}i`;
  if (im === 0) return k !== 0 && re === 1 ? exp : k !== 0 && re === -1 ? `-${exp}` : `${re}${exp}`;
  if (re === 0) return `${imPart}${exp}`;
  const both = `${re}${im < 0 ? '' : '+'}${imPart}`;
  return k === 0 ? both : `\\left(${both}\\right)${exp}`;
}
