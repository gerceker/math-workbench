import type { View2D } from '../../shared/plot2d/View2D';
import type { GraphItem, SurfaceItem } from './App';

// Graphs y = f(x), x = f(y) and the level curves of surfaces z = f(x, y), on the 2D view.

/** A graph as a line across the view, one sample per pixel; broken where f is undefined or jumps by
 *  more than twice the view's height (an asymptote, as of tan x). */
export function drawGraph(g: CanvasRenderingContext2D, v: View2D, item: GraphItem) {
  const along = item.axis === 'y' ? v.w : v.h;
  const span = item.axis === 'y' ? v.h : v.w;
  g.save();
  g.strokeStyle = item.color;
  g.lineWidth = 2.5;
  g.lineJoin = 'round';
  g.lineCap = 'round';
  g.beginPath();
  let prev: number | null = null;
  for (let s = 0; s <= along; s++) {
    // The free coordinate at this pixel, and where f puts the other one, in pixels.
    const u = item.axis === 'y' ? v.x0 + ((v.x1 - v.x0) * s) / along : v.y1 - ((v.y1 - v.y0) * s) / along;
    let w = NaN;
    try { w = item.fn(u); } catch { w = NaN; }
    const p = Number.isFinite(w) ? (item.axis === 'y' ? v.py(w) : v.px(w)) : NaN;
    if (!Number.isFinite(p) || (prev !== null && Math.abs(p - prev) > 2 * span)) { prev = Number.isFinite(p) ? p : null; if (prev !== null) moveTo(s, prev); continue; }
    const q = Math.max(-10 * span, Math.min(11 * span, p));
    if (prev === null) moveTo(s, q); else lineTo(s, q);
    prev = p;
  }
  g.stroke();
  g.restore();

  function moveTo(s: number, p: number) { if (item.axis === 'y') g.moveTo(s, p); else g.moveTo(p, s); }
  function lineTo(s: number, p: number) { if (item.axis === 'y') g.lineTo(s, p); else g.lineTo(p, s); }
}

/** A round number near `x`: 1, 2 or 5 × 10ⁿ. */
function nice(x: number) {
  const mag = Math.pow(10, Math.floor(Math.log10(x))), r = x / mag;
  return (r < 1.5 ? 1 : r < 3.5 ? 2 : r < 7.5 ? 5 : 10) * mag;
}

/** The shares of the view between neighbouring levels (and past the first and last): the largest,
 *  and how many times the median share it is. */
function gaps(sorted: number[], levels: number[]) {
  const below = (L: number) => { let a = 0, b = sorted.length; while (a < b) { const m = (a + b) >> 1; if (sorted[m] < L) a = m + 1; else b = m; } return a / sorted.length; };
  const shares: number[] = [];
  let prev = 0;
  for (const L of levels) { const f = below(L); shares.push(f - prev); prev = f; }
  shares.push(1 - prev);
  const most = Math.max(...shares), median = [...shares].sort((a, b) => a - b)[shares.length >> 1];
  return { most, ratio: most / Math.max(median, 1e-9) };
}

/** Levels for the values in view (sorted). First evenly spaced round levels, about 12 over the 2nd to
 *  98th percentile, which also show where f is steep. When those leave one large part of the view
 *  without a curve (x² + y zoomed far out: huge at the sides, small in the middle), the levels are the
 *  values at 14 evenly spaced fractions of the area instead (quantiles), each rounded to a round step
 *  near half its gap to its neighbours. */
export function contourLevels(sorted: number[]): number[] {
  const q = (f: number) => sorted[Math.min(sorted.length - 1, Math.max(0, Math.round(f * (sorted.length - 1))))];
  const lo = q(0.02), hi = q(0.98);
  if (!(hi - lo > 1e-12 * Math.max(1, Math.abs(hi)))) return [];
  const clean = (r: number, s: number) => (Math.abs(r) < s * 1e-9 ? 0 : +r.toPrecision(12));

  const step = nice((hi - lo) / 12), even: number[] = [];
  for (let L = Math.ceil(lo / step) * step; L <= hi && even.length < 40; L += step) even.push(clean(L, step));
  // Uneven (sin x, whose troughs take a fifth of the view) is fine; one share far larger than the
  // rest is a blank patch.
  const g = gaps(sorted, even);
  if (g.most <= 0.15 || g.ratio <= 4) return even;

  const count = 14, out: number[] = [];
  const raw = Array.from({ length: count }, (_, i) => q((i + 0.5) / count));
  raw.forEach((L, i) => {
    // Half the gap to the neighbours; never zero where values repeat.
    const gap = Math.max((raw[Math.min(i + 1, count - 1)] - raw[Math.max(i - 1, 0)]) / 2, Math.abs(L) * 1e-6, (hi - lo) * 1e-12);
    let s = nice(gap / 2);
    // Values growing tenfold from level to level (eˣ) round on their own scale, not to 0.
    if (Math.round(L / s) === 0 && Math.abs(L) > gap / 8) s = nice(Math.abs(L) / 2);
    const r = clean(Math.round(L / s) * s, s);
    if (r > q(0) && r < q(1) && out[out.length - 1] !== r) out.push(r);
  });
  return out.length ? out : even;
}

/** The level curves of z = f(x, y) over the view (marching squares on a grid of about 5 px), at the
 *  levels of contourLevels. Draws nothing when f is constant or undefined over the view. */
export function drawContours(g: CanvasRenderingContext2D, v: View2D, item: SurfaceItem) {
  const cols = Math.max(8, Math.ceil(v.w / 5)), rows = Math.max(8, Math.ceil(v.h / 5));
  const vals = new Float64Array((cols + 1) * (rows + 1));
  const finite: number[] = [];
  for (let j = 0; j <= rows; j++) {
    const y = v.y1 - ((v.y1 - v.y0) * j) / rows;
    for (let i = 0; i <= cols; i++) {
      const x = v.x0 + ((v.x1 - v.x0) * i) / cols;
      let z = NaN;
      try { z = item.fn(x, y); } catch { z = NaN; }
      vals[j * (cols + 1) + i] = z;
      if (Number.isFinite(z)) finite.push(z);
    }
  }
  if (finite.length < 4) return;
  finite.sort((a, b) => a - b);
  const levels = contourLevels(finite);
  if (!levels.length) return;

  const sx = (i: number) => (v.w * i) / cols, sy = (j: number) => (v.h * j) / rows;
  g.save();
  g.strokeStyle = item.color;
  g.lineWidth = 1.3;
  g.globalAlpha = 0.9;
  g.beginPath();
  for (const L of levels) {
    for (let j = 0; j < rows; j++) {
      for (let i = 0; i < cols; i++) {
        const a = vals[j * (cols + 1) + i], b = vals[j * (cols + 1) + i + 1];
        const c = vals[(j + 1) * (cols + 1) + i + 1], d = vals[(j + 1) * (cols + 1) + i];
        if (!(Number.isFinite(a) && Number.isFinite(b) && Number.isFinite(c) && Number.isFinite(d))) continue;
        const A = a > L, B = b > L, Cc = c > L, D = d > L;
        if (A === B && B === Cc && Cc === D) continue;
        // Where L crosses each edge: top a–b, right b–c, bottom c–d, left d–a.
        const t = (p: number, q: number) => (L - p) / (q - p);
        const e: ([number, number] | null)[] = [
          A !== B ? [sx(i + t(a, b)), sy(j)] : null,
          B !== Cc ? [sx(i + 1), sy(j + t(b, c))] : null,
          Cc !== D ? [sx(i + 1 - t(c, d)), sy(j + 1)] : null,
          D !== A ? [sx(i), sy(j + 1 - t(d, a))] : null,
        ];
        const seg = (p: [number, number] | null, q: [number, number] | null) => { if (p && q) { g.moveTo(p[0], p[1]); g.lineTo(q[0], q[1]); } };
        const n = e.filter(Boolean).length;
        if (n === 2) { const [p, q] = e.filter(Boolean); seg(p, q); continue; }
        // A saddle: the centre's side decides which corners the curves cut off.
        const centre = (a + b + c + d) / 4 > L;
        if (centre === A) { seg(e[0], e[1]); seg(e[2], e[3]); } else { seg(e[3], e[0]); seg(e[1], e[2]); }
      }
    }
  }
  g.stroke();
  g.restore();
}
