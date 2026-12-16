import type { View2D } from './View2D';

// Curves given by an equation, f(x, y) = g(x, y), as the zero set of F = f − g: marching squares on a
// grid, each crossing of an edge placed by linear interpolation and one step of regula falsi. A sign
// change across a pole (1/x = 1/y near x = 0) is no crossing: there |F| at the interpolated point is
// larger than at the edge's ends, and the edge is skipped. Shared by the multivariable calculator
// and the complex grapher.

/** F(x, y): NaN where it is not defined. */
export type Implicit2D = (x: number, y: number) => number;

const safe = (F: Implicit2D, x: number, y: number) => {
  try { const v = F(x, y); return Number.isFinite(v) ? v : NaN; } catch { return NaN; }
};

/** Where F = 0 crosses the segment p → q (values a at p, b at q, of opposite signs), or null when
 *  the sign change is a jump (a pole) and not a zero. */
function crossing(F: Implicit2D, px: number, py: number, qx: number, qy: number, a: number, b: number): [number, number] | null {
  let t = a / (a - b);
  let x = px + (qx - px) * t, y = py + (qy - py) * t;
  const m = safe(F, x, y);
  if (!(Math.abs(m) <= Math.max(Math.abs(a), Math.abs(b)))) return null;
  // One step of regula falsi on the side where the sign changes.
  if (m !== 0) {
    const t2 = (m > 0) === (a > 0) ? t + (1 - t) * (m / (m - b)) : t * (a / (a - m));
    if (Number.isFinite(t2) && t2 >= 0 && t2 <= 1) { t = t2; x = px + (qx - px) * t; y = py + (qy - py) * t; }
  }
  return [x, y];
}

/** The curve F = 0 over the rectangle [x0, x1] × [y0, y1] on a cols × rows grid, as segments
 *  (x₁, y₁, x₂, y₂ in data coordinates, four numbers each). */
export function implicitSegments(F: Implicit2D, x0: number, x1: number, y0: number, y1: number, cols: number, rows: number): number[] {
  const W = cols + 1;
  const vals = new Float64Array(W * (rows + 1));
  const X = (i: number) => x0 + ((x1 - x0) * i) / cols, Y = (j: number) => y0 + ((y1 - y0) * j) / rows;
  for (let j = 0; j <= rows; j++) for (let i = 0; i <= cols; i++) vals[j * W + i] = safe(F, X(i), Y(j));
  const out: number[] = [];
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < cols; i++) {
      // Corners: a (i, j), b (i+1, j), c (i+1, j+1), d (i, j+1).
      const a = vals[j * W + i], b = vals[j * W + i + 1], c = vals[(j + 1) * W + i + 1], d = vals[(j + 1) * W + i];
      if (!(Number.isFinite(a) && Number.isFinite(b) && Number.isFinite(c) && Number.isFinite(d))) continue;
      const A = a > 0, B = b > 0, C = c > 0, D = d > 0;
      if (A === B && B === C && C === D) continue;
      const e = [
        A !== B ? crossing(F, X(i), Y(j), X(i + 1), Y(j), a, b) : null,
        B !== C ? crossing(F, X(i + 1), Y(j), X(i + 1), Y(j + 1), b, c) : null,
        C !== D ? crossing(F, X(i + 1), Y(j + 1), X(i), Y(j + 1), c, d) : null,
        D !== A ? crossing(F, X(i), Y(j + 1), X(i), Y(j), d, a) : null,
      ];
      const seg = (p: [number, number] | null, q: [number, number] | null) => { if (p && q) out.push(p[0], p[1], q[0], q[1]); };
      const changes = Number(A !== B) + Number(B !== C) + Number(C !== D) + Number(D !== A);
      if (changes === 2) {
        const [p, q] = e.filter((_, k) => [A !== B, B !== C, C !== D, D !== A][k]);
        seg(p, q);
        continue;
      }
      // A saddle: the centre's sign decides which corners the curve cuts off.
      const centre = safe(F, X(i + 0.5), Y(j + 0.5)) > 0;
      if (centre === A) { seg(e[0], e[1]); seg(e[2], e[3]); } else { seg(e[3], e[0]); seg(e[1], e[2]); }
    }
  }
  return out;
}

/** Draws F = 0 over the view: a grid of about `cell` pixels. */
export function drawImplicit(g: CanvasRenderingContext2D, v: View2D, F: Implicit2D, color: string, { width = 2.5, cell = 4, halo }: { width?: number; cell?: number; halo?: string } = {}) {
  if (v.w <= 0 || v.h <= 0) return;
  const segs = implicitSegments(F, v.x0, v.x1, v.y0, v.y1, Math.ceil(v.w / cell), Math.ceil(v.h / cell));
  if (!segs.length) return;
  g.save();
  g.lineJoin = 'round';
  g.lineCap = 'round';
  g.beginPath();
  for (let k = 0; k < segs.length; k += 4) {
    g.moveTo(v.px(segs[k]), v.py(segs[k + 1]));
    g.lineTo(v.px(segs[k + 2]), v.py(segs[k + 3]));
  }
  if (halo) { g.strokeStyle = halo; g.lineWidth = width + 3; g.stroke(); }
  g.strokeStyle = color;
  g.lineWidth = width;
  g.stroke();
  g.restore();
}
