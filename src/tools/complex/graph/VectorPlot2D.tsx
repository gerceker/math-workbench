import { useEffect, useRef, useState } from 'react';
import type Complex from 'complex.js';
import type { Settings } from '../store';
import { useTheme } from '../../../shared/theme';
import { SCENE } from '../theme';
import { SEQUENTIAL_LUT, sequentialIndex } from '../modes';
import { View2DCanvas, drawArrow, latticeK } from './View2D';
import { drawGraphs, type GraphItem } from './RealPlot2D';
import { drawCurveLines, drawNumbers, grabNumber, numberAt, useSampledCurves, type NumberItem } from './PlanePlot2D';
import type { CurveItem } from './Parametric3D';
import { useCurveDrawing } from './drawCurve';
import { FlowLayer, useVectorField } from './FlowLayer';
import { TracerBar, TracerLayer, tracerGrab } from '../../../shared/plot2d/tracers';
import { computeStreamlines, drawStreamlines } from './streamlines';
import { drawOps, grabOp, opValue, type OpField, type OpItem } from './vectorOps';
import { drawHeat } from '../../../shared/plot2d/heat';
import { magnitudeScale } from '../../../shared/plot2d/magnitudeScale';
import { useStore } from '../store';

type Fn = (x: number, y: number) => Complex;
export type Probe2D = { label: string; x: number; y: number; w: Complex; kind?: 'number' };

// Flat 2D vector field of w = f(z): one arrow per grid cell, direction = arg w, colour = |w|.
export function VectorPlot2D({ plots, graphs, curves, numbers, typedOps, heat, onHeatScale, settings, probe, onProbe }: {
  typedOps: OpItem[];
  /** div(w) or curl(w): a heat map under the arrows, its scale reported to onHeatScale. */
  heat: OpField | null;
  onHeatScale: (s: number) => void;
  graphs: GraphItem[];
  curves: CurveItem[];
  numbers: NumberItem[];
  plots: { label: string; fn: Fn }[];
  settings: Settings;
  probe: { x: number; y: number } | null;
  onProbe: (p: Probe2D | null) => void;
}) {
  const theme = useTheme((s) => s.theme);
  // Over a heat map the arrows (lines, particles) are one plain colour, so the two scales don't mix.
  const plain = theme === 'dark' ? '#f2f2f2' : '#1d2333';
  const lut = heat?.fn ? solidLut(plain) : SEQUENTIAL_LUT[theme];
  const lastScale = useRef(0);
  // The colour scale for |w|: picked from the field in view (as in the vector field tool), or the
  // fixed "Colour scale max |w|" of the settings.
  const [autoH, setAutoH] = useState(1);
  const H = settings.colorAuto ? autoH : settings.maxHeight;

  const sampled = useSampledCurves(curves);
  const ops = typedOps;
  const draw = useCurveDrawing();

  const flow = settings.vectorStyle === 'flow';
  // Dropped points move with the first plot's field, as the flow view's particles do.
  const tracerField = useVectorField(plots[0]?.fn ?? null, settings.polya);
  const streams = settings.vectorStyle === 'streams';
  // Streamlines depend on the view, not on the hover marker: kept until the view or field changes.
  // The drawn picture is kept too, so a redraw for the hover marker only copies it.
  // While the view moves (drag, wheel) the last picture is shown moved along, and the lines are
  // traced again once it has been still for a moment.
  const streamCache = useRef<{ look: string; view: string; fn: unknown; scale: number; ox: number; oy: number; img: HTMLCanvasElement } | null>(null);
  const settle = useRef({ timer: 0, view: '' });
  const [streamVersion, setStreamVersion] = useState(0);
  useEffect(() => () => clearTimeout(settle.current.timer), []);

  return (
    <>
    {/* The particles go under the plane's canvas, which is then transparent: grid, curves and
        points stay on top of the trails. */}
    {flow && <FlowLayer fn={plots[0]?.fn ?? null} settings={settings} H={H} lut={lut} bg={SCENE[theme].bg} />}
    <View2DCanvas
      transparent={flow}
      settings={settings}
      marker={probe}
      deps={[plots, lut, graphs, sampled, draw.version, numbers, streamVersion, typedOps, settings.polya, heat, H]}
      drawOver={(g, v) => {
        drawGraphs(g, v, graphs, true); drawCurveLines(g, v, sampled, true);
        drawOps(g, v, ops, settings.polya, settings.range);
        drawNumbers(g, v, numbers); // over the probes: curl(a) rings the point a
      }}
      grab={(sx, sy, v, hover) => tracerGrab(sx, sy, v, hover) ?? grabOp(ops, sx, sy, v) ?? grabNumber(numbers, sx, sy, v) ?? draw.grab(sx, sy, v, hover)}
      drawTop={draw.paint}
      drawUnder={(g, v) => {
        if (heat?.fn) {
          const fn = heat.fn;
          const s = drawHeat(g, v, (x, y) => opValue(heat.op, fn, settings.polya, x, y, settings.range), 0, flow ? 0.55 : 0.8);
          if (s !== lastScale.current) { lastScale.current = s; queueMicrotask(() => onHeatScale(s)); }
        }
        if (settings.colorAuto && plots.length) {
          const h = magnitudeScale(plots.map((p) => (x: number, y: number) => {
            try { const w = p.fn(x, y); return Math.hypot(w.re, w.im); } catch { return NaN; }
          }), v);
          if (h !== autoH) queueMicrotask(() => setAutoH(h));
          queueMicrotask(() => useStore.getState().setAutoColorMax(h));
        }
        if (flow) return; // the particles are drawn by the flow layer below
        if (streams) {
          const p = plots[0];
          if (!p) return;
          const dpr = g.getTransform().a || 1;
          // The colour range is part of the view here: with "Zoom scales colour" it changes on every
          // wheel step, and the moved picture keeps its old colours until it is traced again.
          const look = `${v.w}|${v.h}|${settings.arrowDensity}|${settings.polya}|${dpr}|${theme}|${heat?.fn ? 'plain' : 'mag'}`;
          const view = `${v.scale}|${v.ox}|${v.oy}|${H}`;
          const c = streamCache.current;
          const same = !!c && c.fn === p.fn && c.look === look;
          if (same && c.view === view) { g.drawImage(c.img, 0, 0, v.w, v.h); return; }
          if (same && settle.current.view !== view) {
            // Moving: the old picture, scaled and shifted to the new view; trace when it stops.
            const k = v.scale / c.scale;
            g.drawImage(c.img, v.ox - c.ox * k, v.oy - c.oy * k, v.w * k, v.h * k);
            clearTimeout(settle.current.timer);
            settle.current.timer = window.setTimeout(() => {
              settle.current.view = view;
              setStreamVersion((n) => n + 1);
            }, 150);
            return;
          }
          const lines = computeStreamlines(p.fn, v, settings.arrowDensity, settings.polya);
          const img = document.createElement('canvas');
          img.width = Math.max(1, Math.round(v.w * dpr)); img.height = Math.max(1, Math.round(v.h * dpr));
          const ig = img.getContext('2d')!;
          ig.setTransform(dpr, 0, 0, dpr, 0, 0);
          drawStreamlines(ig, lines, lut, H);
          streamCache.current = { look, view, fn: p.fn, scale: v.scale, ox: v.ox, oy: v.oy, img };
          g.drawImage(img, 0, 0, v.w, v.h);
          return;
        }
        const R = settings.range, n = settings.arrowDensity;
        const cell = (2 * R) / n;
        // Arrows sit on a fixed lattice in the plane, so they slide with it when dragging.
        const i0 = latticeK(Math.floor(v.x0 / cell) - 1), i1 = Math.ceil(v.x1 / cell);
        const j0 = latticeK(Math.floor(v.y0 / cell) - 1), j1 = Math.ceil(v.y1 / cell);
        for (const p of plots) {
          for (let j = j0; j <= j1; j++) {
            const y = (j + 0.5) * cell;
            for (let i = i0; i <= i1; i++) {
              const x = (i + 0.5) * cell;
              let w: Complex;
              try { w = p.fn(x, y); } catch { continue; }
              const im = settings.polya ? -w.im : w.im;
              const m = Math.hypot(w.re, im);
              if (!isFinite(m) || m === 0) continue;
              const len = cell * v.scale * (settings.arrowScale ? 0.9 * Math.min(1, m / H) : 0.78);
              if (len < 1.5) continue;
              const li = 3 * sequentialIndex(m, H); // (one colour over a heat map: lut is plain)
              const color = `rgb(${lut[li] * 255 | 0},${lut[li + 1] * 255 | 0},${lut[li + 2] * 255 | 0})`;
              drawArrow(g, v.px(x), v.py(y), Math.atan2(-im, w.re), len, color); // screen y points down
            }
          }
        }
      }}
      onHover={(at) => {
        // Over a number of the list: probe the number.
        const n = at && numberAt(numbers, at.sx, at.sy, at.v);
        if (n) return onProbe({ kind: 'number', label: n.label, x: n.value.re, y: n.value.im, w: n.value });
        const p = plots[0];
        if (!at || !p) return onProbe(null);
        const w = p.fn(at.x, at.y);
        onProbe(isFinite(w.re) && isFinite(w.im) ? { label: p.label, x: at.x, y: at.y, w } : null);
      }}
    />
    <TracerLayer field={tracerField} view={settings} />
    <TracerBar />
    </>
  );
}

/** A colour table of one colour (#rrggbb): lines and particles drawn plain over a heat map. */
function solidLut(css: string): Float32Array {
  const n = parseInt(css.slice(1), 16);
  const lut = new Float32Array(256 * 3);
  for (let k = 0; k < 256; k++) {
    lut[3 * k] = ((n >> 16) & 255) / 255; lut[3 * k + 1] = ((n >> 8) & 255) / 255; lut[3 * k + 2] = (n & 255) / 255;
  }
  return lut;
}
