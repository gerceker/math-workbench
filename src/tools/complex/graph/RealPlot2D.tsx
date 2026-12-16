import type Complex from 'complex.js';
import type { Settings } from '../store';
import { View2DCanvas, type View2D } from './View2D';
import { drawImplicit } from '../../../shared/plot2d/implicit';

/** A real graph y = f(x) (axis 'y') or x = f(y) (axis 'x'); f may go through complex numbers
 *  but is drawn only where it is real. Or an equation, |z| = 1 (axis 'implicit'): the curve where
 *  fn(x, y), the difference of its sides, is 0. In the complex-plane modes x = Re z and y = Im z. */
export type GraphItem = { key: string; label: string; color: string } & (
  | { axis: 'x' | 'y'; fn: (u: number) => Complex }
  | { axis: 'implicit'; fn: (x: number, y: number) => number }
);
export type RealProbe = { label: string; x: number; y: number };

const HIT_PX = 12;

/** f(x) as a real number, or null where it is undefined or not real (e.g. √x for x < 0). */
export function realValue(fn: (x: number) => Complex, x: number): number | null {
  let w: Complex;
  try { w = fn(x); } catch { return null; }
  if (!isFinite(w.re) || !isFinite(w.im)) return null;
  // Complex arithmetic leaves round-off in the imaginary part (x^2 at x < 0): ignore that.
  return Math.abs(w.im) <= 1e-9 * Math.max(1, Math.abs(w.re)) ? w.re : null;
}

/** Draws the graphs: one sample per pixel column (y = f(x)) or row (x = f(y)) of the view. The
 *  line breaks where the value is not real, and where it jumps by more than the screen (a pole).
 *  halo: a light outline under each line, to keep it visible on a coloured background. */
export function drawGraphs(g: CanvasRenderingContext2D, v: View2D, graphs: GraphItem[], halo = false) {
  g.save();
  g.lineJoin = 'round';
  g.lineCap = 'round';
  const clamp = (P: number) => Math.max(-1e5, Math.min(1e5, P));
  for (const gr of graphs) {
    if (gr.axis === 'implicit') {
      drawImplicit(g, v, gr.fn, gr.color, { width: 2.6, halo: halo ? 'rgba(255,255,255,0.85)' : undefined });
      continue;
    }
    const vertical = gr.axis === 'x';
    const n = Math.ceil(vertical ? v.h : v.w) + 1;
    const span = vertical ? v.h : v.w;
    g.beginPath();
    let pen = false, last = 0;
    for (let i = 0; i <= n; i++) {
      const S = (i / n) * span; // screen position along the free axis
      const u = vertical ? v.y1 - (S / v.h) * (v.y1 - v.y0) : v.x0 + (S / v.w) * (v.x1 - v.x0);
      const val = realValue(gr.fn, u);
      if (val === null) { pen = false; continue; }
      const P = clamp(vertical ? v.px(val) : v.py(val));
      const [X, Y] = vertical ? [P, S] : [S, P];
      if (pen && Math.abs(P - last) < span) g.lineTo(X, Y);
      else g.moveTo(X, Y);
      pen = true; last = P;
    }
    if (halo) {
      g.strokeStyle = 'rgba(255,255,255,0.85)';
      g.lineWidth = 5;
      g.stroke();
    }
    g.strokeStyle = gr.color;
    g.lineWidth = 2.6;
    g.stroke();
  }
  g.restore();
}

export function RealPlot2D({ graphs, settings, probe, onProbe }: {
  graphs: GraphItem[];
  settings: Settings;
  probe: { x: number; y: number } | null;
  onProbe: (p: RealProbe | null) => void;
}) {
  return (
    <View2DCanvas
      real
      settings={settings}
      marker={probe}
      deps={[graphs]}
      drawOver={(g, v) => drawGraphs(g, v, graphs)}
      onHover={(at) => {
        if (!at) return onProbe(null);
        // The graph passing closest to the pointer: above or below it (y = f(x)), or beside it (x = f(y)).
        let best: RealProbe | null = null, bestD = HIT_PX;
        for (const gr of graphs) {
          if (gr.axis === 'implicit') continue;
          const vertical = gr.axis === 'x';
          const val = realValue(gr.fn, vertical ? at.y : at.x);
          if (val === null) continue;
          const d = vertical ? Math.abs(at.v.px(val) - at.sx) : Math.abs(at.v.py(val) - at.sy);
          if (d < bestD) { bestD = d; best = vertical ? { label: gr.label, x: val, y: at.y } : { label: gr.label, x: at.x, y: val }; }
        }
        onProbe(best);
      }}
    />
  );
}
