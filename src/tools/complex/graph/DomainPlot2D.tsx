import { useEffect, useRef, useState } from 'react';
import type Complex from 'complex.js';
import type { Settings } from '../store';
import { View2DCanvas, type View2D } from './View2D';
import { drawGraphs, type GraphItem } from './RealPlot2D';
import { drawCurveLines, useSampledCurves } from './PlanePlot2D';
import type { CurveItem } from './Parametric3D';
import { useCurveDrawing } from './drawCurve';

type Fn = (x: number, y: number) => Complex;
export type DomainProbe = { label: string; x: number; y: number; w: Complex };

// Domain colouring of w = f(z): every point of the plane is painted by its value.
//   hue        = arg w (the same colour wheel as the Mod · Arg surfaces)
//   brightness = (2/π)·atan(|w|^¼): zeros black, |w| = 1 full colour, poles white; the ¼ power
//                spreads it over many orders of magnitude, so it doesn't wash out right away
//   contours   = optional bands at powers of 2 of |w| (the settings' contour toggle)
// f is evaluated per pixel, so the image is built progressively: a coarse pass first, then
// sharper ones, in time-sliced chunks so slow functions (ζ, Γ) keep the page responsive.

const PASSES = [6, 3, 1]; // pixel step of each pass
const BUDGET_MS = 14; // work per chunk before yielding

type Img = { canvas: HTMLCanvasElement; x0: number; y1: number; wData: number; hData: number; fn: Fn; contours: boolean };
type Job = { key: string; fn: Fn; contours: boolean; cancel: () => void };

export function DomainPlot2D({ plot, graphs, curves, settings, probe, onProbe }: {
  graphs: GraphItem[];
  curves: CurveItem[];
  plot: { label: string; fn: Fn } | null;
  settings: Settings;
  probe: { x: number; y: number } | null;
  onProbe: (p: DomainProbe | null) => void;
}) {
  const [version, setVersion] = useState(0); // bumped when a pass finishes, to redraw
  const img = useRef<Img | null>(null);
  const job = useRef<Job | null>(null);
  const contours = settings.contours;
  useEffect(() => () => job.current?.cancel(), []);

  const start = (v: View2D, fn: Fn, key: string) => {
    job.current?.cancel();
    let cancelled = false, timer = 0;
    job.current = { key, fn, contours, cancel: () => { cancelled = true; clearTimeout(timer); } };
    let pass = 0, row = 0;
    let W = 0, H = 0, data: ImageData | null = null;
    let logRow = new Float64Array(0), logPrev = new Float64Array(0); // log2|w| of this and the last row
    const step = () => {
      if (cancelled) return;
      const s = PASSES[pass];
      if (!data) {
        W = Math.ceil(v.w / s); H = Math.ceil(v.h / s);
        data = new ImageData(W, H);
        logRow = new Float64Array(W); logPrev = new Float64Array(W);
        row = 0;
      }
      const t0 = performance.now();
      const d = data.data, k = s / v.scale; // data units per image pixel
      while (row < H && performance.now() - t0 < BUDGET_MS) {
        const y = v.y1 - (row + 0.5) * k;
        for (let i = 0; i < W; i++) {
          const x = v.x0 + (i + 0.5) * k;
          let w: Complex | null = null;
          try { w = fn(x, y); } catch { /* leave transparent */ }
          const o = 4 * (row * W + i);
          // log2|w| changes this much per screen pixel (from the left and upper neighbours):
          // where contour bands would be closer than about a dozen pixels they fade out, so
          // fast-growing functions (ζ for Re z < 0) don't turn into a moiré of stripes.
          const L = w ? Math.log2(Math.hypot(w.re, w.im)) : NaN;
          let contrast = 0;
          if (contours) {
            const dl = i > 0 ? Math.abs(L - logRow[i - 1]) : 0;
            const du = row > 0 ? Math.abs(L - logPrev[i]) : 0;
            const perPx = Math.max(Number.isFinite(dl) ? dl : 0, Number.isFinite(du) ? du : 0) / s;
            contrast = Math.max(0, Math.min(1, 1 - (perPx - 0.04) / 0.08)); // full below 1 band / 25 px, none above 1 / 8 px
          }
          logRow[i] = L;
          if (w && colour(w, contrast, d, o)) d[o + 3] = 255;
        }
        const t = logPrev; logPrev = logRow; logRow = t;
        row++;
      }
      if (row < H) { timer = window.setTimeout(step); return; }
      const canvas = document.createElement('canvas');
      canvas.width = W; canvas.height = H;
      canvas.getContext('2d')!.putImageData(data, 0, 0);
      img.current = { canvas, x0: v.x0, y1: v.y1, wData: (W * s) / v.scale, hData: (H * s) / v.scale, fn, contours };
      setVersion((n) => n + 1);
      if (++pass < PASSES.length) { data = null; timer = window.setTimeout(step); }
    };
    timer = window.setTimeout(step);
  };

  const sampled = useSampledCurves(curves);
  const draw = useCurveDrawing();

  return (
    <View2DCanvas
      settings={settings}
      marker={probe}
      deps={[plot, contours, version, graphs, sampled, draw.version]}
      drawOver={(g, v) => { drawGraphs(g, v, graphs, true); drawCurveLines(g, v, sampled, true); }}
      grab={draw.grab}
      drawTop={draw.paint}
      drawUnder={(g, v) => {
        if (!plot) return;
        // Show the latest image (moved and scaled to the current view while a newer one builds).
        const im = img.current;
        if (im && im.fn === plot.fn && im.contours === contours) {
          g.imageSmoothingEnabled = im.canvas.width < v.w * 0.9; // smooth the coarse passes only
          g.drawImage(im.canvas, v.px(im.x0), v.py(im.y1), im.wData * v.scale, im.hData * v.scale);
        }
        const key = `${v.w}|${v.h}|${v.x0}|${v.y1}|${v.scale}`;
        const j = job.current;
        if (!j || j.key !== key || j.fn !== plot.fn || j.contours !== contours) start(v, plot.fn, key);
      }}
      onHover={(at) => {
        if (!at || !plot) return onProbe(null);
        const w = plot.fn(at.x, at.y);
        onProbe(isFinite(w.re) && isFinite(w.im) ? { label: plot.label, x: at.x, y: at.y, w } : null);
      }}
    />
  );
}

/** Writes the colour of w into d[o..o+2]; false where w is undefined. contrast: 0 = no contour
 *  bands, 1 = full bands (faded in between). */
function colour(w: Complex, contrast: number, d: Uint8ClampedArray, o: number): boolean {
  const m = Math.hypot(w.re, w.im);
  if (Number.isNaN(m)) return false;
  if (m === Infinity) { d[o] = d[o + 1] = d[o + 2] = 255; return true; } // a pole: white
  const hue = Math.atan2(w.im, w.re) / (2 * Math.PI) + 1; // turns, any offset is fine
  const light = (2 / Math.PI) * Math.atan(Math.sqrt(Math.sqrt(m))); // |w| = 16 → 0.70, 10⁴ → 0.94
  let shade = 1;
  if (contrast > 0 && m > 0) {
    const f = Math.log2(m);
    // Faded bands blend towards their average shade, so the brightness stays even.
    shade = 0.81 + contrast * 0.38 * (f - Math.floor(f) - 0.5);
  }
  // HSL -> RGB with saturation 0.95, as on the surfaces.
  const s = 0.95;
  const q = light < 0.5 ? light * (1 + s) : light + s - light * s;
  const p = 2 * light - q;
  d[o] = 255 * shade * hue2rgb(p, q, hue + 1 / 3);
  d[o + 1] = 255 * shade * hue2rgb(p, q, hue);
  d[o + 2] = 255 * shade * hue2rgb(p, q, hue - 1 / 3);
  return true;
}

function hue2rgb(p: number, q: number, t: number) {
  t -= Math.floor(t);
  if (t < 1 / 6) return p + (q - p) * 6 * t;
  if (t < 1 / 2) return q;
  if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
  return p;
}
