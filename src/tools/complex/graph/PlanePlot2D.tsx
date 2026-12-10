import { useMemo } from 'react';
import type Complex from 'complex.js';
import { useStore, type Settings } from '../store';
import type { CurveItem } from './Parametric3D';
import { useCurveDrawing } from './drawCurve';
import { View2DCanvas, drawArrow, outlined, type View2D } from './View2D';
import { drawGraphs, type GraphItem } from './RealPlot2D';

/** A complex number from the expression list, drawn as a point or as a vector from 0. */
/** drag: set when the number is a constant on its line (a = 2 + i), so it can be dragged; the
 *  line is then rewritten as lhs = the new value. */
export type NumberItem = { key: string; label: string; value: Complex; color: string; drag?: { lhsLatex?: string } };

/** t is set when hovering a curve; a number has none. */
export type PlaneProbe = { label: string; x: number; y: number; w: Complex; t?: number; kind: 'curve' | 'number' };

/** Picks up the draggable number under the pointer (screen sx, sy), if any: returns the mover
 *  that rewrites its line as the pointer moves (keeping the offset at which it was grabbed). */
export function grabNumber(numbers: NumberItem[], sx: number, sy: number, v: View2D) {
  let best: NumberItem | null = null, bestD = HIT_PX + 2;
  for (const n of numbers) {
    if (!n.drag) continue;
    const d = Math.hypot(v.px(n.value.re) - sx, v.py(n.value.im) - sy);
    if (d < bestD) { bestD = d; best = n; }
  }
  if (!best) return null;
  const { key, drag } = best;
  const dx = best.value.re - (sx - v.ox) / v.scale, dy = best.value.im + (sy - v.oy) / v.scale;
  return {
    move: (x: number, y: number, view: View2D) => {
      const value = complexLatex(x + dx, y + dy, view.scale);
      useStore.getState().setLatex(key, drag!.lhsLatex !== undefined ? `${drag!.lhsLatex}=${value}` : value);
    },
  };
}

/** re + im·i as LaTeX, rounded to a tidy step for the zoom (about a pixel or two). */
export function complexLatex(re: number, im: number, scale: number) {
  const unit = Math.pow(10, Math.floor(Math.log10(6 / scale)));
  const d = Math.max(0, -Math.floor(Math.log10(unit) + 1e-9));
  const r = (t: number) => +(Math.round(t / unit) * unit).toFixed(d) || 0;
  const a = r(re), b = r(im);
  const imPart = b === 1 ? 'i' : b === -1 ? '-i' : `${b}i`;
  if (b === 0) return `${a}`;
  if (a === 0) return imPart;
  return `${a}${b < 0 ? '' : '+'}${imPart}`;
}

const SAMPLES = 2000;

export type SampledCurve = { c: CurveItem; ts: Float64Array; xs: Float64Array; ys: Float64Array };

/** Curves sampled once each (over its own t interval), independent of panning and zooming. */
export function useSampledCurves(curves: CurveItem[]): SampledCurve[] {
  return useMemo(
    () =>
      curves.map((c) => {
        const { tMin, tMax } = c;
        const ts = new Float64Array(SAMPLES + 1), xs = new Float64Array(SAMPLES + 1), ys = new Float64Array(SAMPLES + 1);
        for (let i = 0; i <= SAMPLES; i++) {
          const t = tMin + ((tMax - tMin) * i) / SAMPLES;
          let z: Complex | null = null;
          try { z = c.fn(t); } catch { /* a gap */ }
          ts[i] = t; xs[i] = z ? z.re : NaN; ys[i] = z ? z.im : NaN;
        }
        return { c, ts, xs, ys };
      }),
    [curves]
  );
}

/** Draws the curves, breaking the line where z(t) is undefined or jumps across the screen (poles).
 *  halo: a light outline under each, to keep it visible on a coloured background. */
export function drawCurveLines(g: CanvasRenderingContext2D, v: View2D, sampled: SampledCurve[], halo = false) {
  g.save();
  g.lineJoin = 'round';
  g.lineCap = 'round';
  const jump = Math.max(v.w, v.h) * 0.6;
  for (const { c, xs, ys } of sampled) {
    g.beginPath();
    let pen = false, lx = 0, ly = 0;
    for (let i = 0; i <= SAMPLES; i++) {
      if (!isFinite(xs[i]) || !isFinite(ys[i])) { pen = false; continue; }
      const X = v.px(xs[i]), Y = v.py(ys[i]);
      if (pen && Math.hypot(X - lx, Y - ly) < jump) g.lineTo(X, Y);
      else g.moveTo(X, Y);
      pen = true; lx = X; ly = Y;
    }
    if (halo) {
      g.strokeStyle = 'rgba(255,255,255,0.85)';
      g.lineWidth = 5;
      g.stroke();
    }
    g.strokeStyle = c.color;
    g.lineWidth = 2.6;
    g.stroke();
  }
  g.restore();
}
const HIT_PX = 10; // how close the pointer must be to pick something

/** The numbers of the list: a dot (or an arrow from 0), with the name next to it. */
export function drawNumbers(g: CanvasRenderingContext2D, v: View2D, numbers: NumberItem[], asVectors = false) {
  g.save();
  g.font = '600 12px "Space Grotesk Variable", sans-serif';
  g.textBaseline = 'bottom';
  for (const n of numbers) {
    const X = v.px(n.value.re), Y = v.py(n.value.im);
    if (asVectors) {
      const len = Math.hypot(X - v.ox, Y - v.oy);
      if (len > 0.5) drawArrow(g, v.ox, v.oy, Math.atan2(Y - v.oy, X - v.ox), len, n.color, { fromTail: true, width: 2.4, head: Math.min(12, len * 0.5) });
    }
    if (!asVectors || Math.hypot(X - v.ox, Y - v.oy) <= 0.5) {
      g.beginPath();
      g.arc(X, Y, 6.5, 0, Math.PI * 2);
      g.fillStyle = n.color;
      g.fill();
      g.lineWidth = 2;
      g.strokeStyle = v.C.bg;
      g.stroke();
    }
    // Label on the side away from the origin, so it doesn't sit on the arrow.
    const right = n.value.re >= 0;
    g.textAlign = right ? 'left' : 'right';
    g.fillStyle = n.color;
    outlined(g, v.C, n.label, X + (right ? 9 : -9), Y - 6);
  }
  g.restore();
}

/** The number closest to screen point (sx, sy), within reach of the pointer. */
export function numberAt(numbers: NumberItem[], sx: number, sy: number, v: View2D, reach = HIT_PX) {
  let best: NumberItem | null = null, bestD = reach;
  for (const n of numbers) {
    const d = Math.hypot(v.px(n.value.re) - sx, v.py(n.value.im) - sy);
    if (d < bestD) { bestD = d; best = n; }
  }
  return best;
}

export function PlanePlot2D({ curves, numbers, graphs, settings, probe, onProbe }: {
  curves: CurveItem[];
  graphs: GraphItem[];
  numbers: NumberItem[];
  settings: Settings;
  probe: { x: number; y: number } | null;
  onProbe: (p: PlaneProbe | null) => void;
}) {
  const sampled = useSampledCurves(curves);
  const asVectors = settings.numberStyle === 'vector';
  const draw = useCurveDrawing();

  return (
    <View2DCanvas
      settings={settings}
      marker={probe}
      deps={[sampled, numbers, asVectors, draw.version, graphs]}
      grab={(sx, sy, v, hover) => grabNumber(numbers, sx, sy, v) ?? draw.grab(sx, sy, v, hover)}
      drawTop={draw.paint}
      drawOver={(g, v) => {
        drawGraphs(g, v, graphs);
        drawCurveLines(g, v, sampled);

        drawNumbers(g, v, numbers, asVectors);
      }}
      onHover={(at) => {
        if (!at) return onProbe(null);
        const { v, sx, sy } = at;
        let best: PlaneProbe | null = null, bestD = HIT_PX;
        // Numbers first: the point itself (or the arrow tip).
        for (const n of numbers) {
          const d = Math.hypot(v.px(n.value.re) - sx, v.py(n.value.im) - sy);
          if (d < bestD) {
            bestD = d;
            best = { kind: 'number', label: n.label, x: n.value.re, y: n.value.im, w: n.value };
          }
        }
        if (!best) {
          for (const { c, ts, xs, ys } of sampled) {
            for (let i = 0; i <= SAMPLES; i++) {
              const d = Math.hypot(v.px(xs[i]) - sx, v.py(ys[i]) - sy);
              if (d < bestD) {
                bestD = d;
                best = { kind: 'curve', label: c.label, x: xs[i], y: ys[i], w: c.fn(ts[i]), t: ts[i] };
              }
            }
          }
        }
        onProbe(best);
      }}
    />
  );
}
