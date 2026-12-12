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

/** A round step for about `n` levels over a range: 1, 2 or 5 × 10ⁿ. */
function niceStep(range: number, n: number) {
  const raw = range / n, mag = Math.pow(10, Math.floor(Math.log10(raw))), r = raw / mag;
  return (r < 1.5 ? 1 : r < 3.5 ? 2 : r < 7.5 ? 5 : 10) * mag;
}

/** The level curves of z = f(x, y) over the view (marching squares on a grid of about 5 px), at a
 *  round step chosen from the values in view (2nd to 98th percentile, about 12 levels). Returns the
 *  step, or null when f is constant or undefined over the view. */
export function drawContours(g: CanvasRenderingContext2D, v: View2D, item: SurfaceItem): number | null {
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
  if (finite.length < 4) return null;
  finite.sort((a, b) => a - b);
  const lo = finite[Math.floor(finite.length * 0.02)], hi = finite[Math.ceil(finite.length * 0.98) - 1];
  if (!(hi - lo > 1e-12 * Math.max(1, Math.abs(hi)))) return null;
  const step = niceStep(hi - lo, 12);
  const levels: number[] = [];
  for (let L = Math.ceil(lo / step) * step; L <= hi && levels.length < 40; L += step) levels.push(Math.abs(L) < step * 1e-9 ? 0 : L);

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
  return step;
}
