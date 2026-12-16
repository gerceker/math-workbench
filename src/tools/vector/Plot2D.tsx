import { useEffect, useMemo, useRef, useState } from 'react';
import { useStore } from './store';
import { useTheme } from '../../shared/theme';
import { SEQUENTIAL_LUT, lutCss, sequentialCss, sequentialIndex } from '../../shared/colormaps';
import { View2DCanvas, drawArrow, latticeK, viewScale, type Grab, type View2D } from '../../shared/plot2d/View2D';
import { vectorLatex } from './math/drag';
import { computeStreamlines, drawStreamlines, type Field2D } from '../../shared/plot2d/streamlines';
import { FlowLayer } from '../../shared/plot2d/FlowLayer';
import { magnitudeScale } from '../../shared/plot2d/magnitudeScale';
import { TracerBar, TracerLayer, tracerGrab } from '../../shared/plot2d/tracers';
import { SCENE } from '../../shared/palette';
import { fmtNum } from '../../shared/format';
import { divCurl, prettyName as pretty } from './math/compile';
import type { CurveItem, FieldItem, GraphItem, HeatItem, ImplicitItem, ProbeItem, SurfaceItem, VectorItem } from './App';
import { drawImplicit } from '../../shared/plot2d/implicit';
import { drawContours, drawGraph } from './graphs2d';
import { drawProbes, grabProbe } from '../../shared/plot2d/probes';
import { probeLatex } from './math/drag';
import { drawHeat } from '../../shared/plot2d/heat';
import { divergingCss } from '../../shared/colormaps';
import { curveArrow, sampleCurve } from './curves';
import { useCurveDrawing } from '../../shared/plot2d/drawCurve';
import { fitCurve } from '../../shared/plot2d/fourierFit';

type Probe = { x: number; y: number } | null;

/** A field on the plane: (u, v), or a 3D field's (u, v) on the plane z = zSlice. */
function planar(f: FieldItem, zSlice: number): Field2D {
  const t: [number, number, number] = [0, 0, 0];
  return (x, y, out) => {
    const ok = f.fn(x, y, zSlice, t);
    out[0] = t[0]; out[1] = t[1];
    return ok;
  };
}

/** The 2D view's half-width stays in [10⁻⁴, 10⁵], zoomed or typed in. */
export const clamp2d = (r: number) => Math.min(1e5, Math.max(1e-4, r));

/** The colour scale for |F|, picked from the fields over the view (see magnitudeScale). */
function fieldsScale(fields: FieldItem[], v: View2D, zSlice: number) {
  const t: [number, number, number] = [0, 0, 0];
  return magnitudeScale(fields.map((f) => (x: number, y: number) => (f.fn(x, y, zSlice, t) ? Math.hypot(t[0], t[1]) : NaN)), v);
}

export function Plot2D({ fields, curves, vectors, heats, probes: allProbes, graphs, surfaces, implicits }: { fields: FieldItem[]; curves: CurveItem[]; vectors: VectorItem[]; heats: HeatItem[]; probes: ProbeItem[]; graphs: GraphItem[]; surfaces: SurfaceItem[]; implicits: ImplicitItem[] }) {
  const settings = useStore((s) => s.settings);
  const setSettings = useStore((s) => s.setSettings);
  const theme = useTheme((s) => s.theme);
  const lut = SEQUENTIAL_LUT[theme];
  const host = useRef<HTMLDivElement>(null);
  const [probe, setProbe] = useState<Probe>(null);
  // Draw mode: a stroke on the plane becomes a curve (x(t), y(t)) in sines and cosines of t.
  const drawingOn = useStore((s) => s.drawing);
  const draw = useCurveDrawing(drawingOn, (pts, scale) => {
    const fit = fitCurve(pts, scale, 'xy');
    if (fit) useStore.getState().addCurve(fit.latex, fit.tMin, fit.tMax);
  });
  const [H, setH] = useState(1);
  // div(F) or curl(F): the first one shown is a heat map under the field. Over it the arrows (or
  // streamlines) of a lone field are drawn in one plain colour, so the two colour scales don't mix.
  const heat = heats[0] ?? null;
  const [heatScale, setHeatScale] = useState(1);
  const plain = theme === 'dark' ? '#f2f2f2' : '#1d2333';
  const single = fields.length === 1 && !heat;
  const streams = settings.style2d === 'streams';
  const flow = settings.style2d === 'flow';
  // Streamlines and flow follow the first field shown (several would cross each other).
  const first = fields[0];
  const flowField = useMemo(() => (first ? planar(first, settings.zSlice) : null), [first?.fn, settings.zSlice]);
  const flowLut = useMemo(() => (single || !first ? lut : solidLut(heat && fields.length === 1 ? plain : first.color)), [single, first?.color, lut, heat, plain, fields.length]);

  // Streamlines are traced again only when the view or the field changes, and while the view moves
  // (drag, wheel) the last picture is moved along until it has been still for a moment.
  const cache = useRef<{ look: string; view: string; fn: unknown; scale: number; ox: number; oy: number; img: HTMLCanvasElement } | null>(null);
  const settle = useRef({ timer: 0, view: '' });
  const [version, setVersion] = useState(0);
  useEffect(() => () => clearTimeout(settle.current.timer), []);

  // Wheel and pinch zoom about the pointer (the view itself slides with one finger or the mouse).
  useEffect(() => {
    const el = host.current!;
    const zoomAt = (factor: number, clientX: number, clientY: number) => {
      const s = useStore.getState().settings;
      const r = el.getBoundingClientRect();
      const scale = viewScale(r.width, r.height, s.range);
      const px = s.centerX + (clientX - r.left - r.width / 2) / scale;
      const py = s.centerY - (clientY - r.top - r.height / 2) / scale;
      const f = clamp2d(s.range * factor) / s.range;
      setSettings({ range: s.range * f, centerX: px - (px - s.centerX) * f, centerY: py - (py - s.centerY) * f });
    };
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      zoomAt(Math.exp(e.deltaY * (e.deltaMode === 1 ? 0.05 : 0.0015)), e.clientX, e.clientY);
    };
    let pinch: { d: number; x: number; y: number } | null = null;
    const two = (e: TouchEvent) => {
      const [a, b] = [e.touches[0], e.touches[1]];
      return { d: Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY), x: (a.clientX + b.clientX) / 2, y: (a.clientY + b.clientY) / 2 };
    };
    const onTouchStart = (e: TouchEvent) => { if (e.touches.length === 2) pinch = two(e); };
    const onTouchMove = (e: TouchEvent) => {
      if (e.touches.length !== 2 || !pinch) return;
      e.preventDefault();
      const now = two(e);
      zoomAt(pinch.d / now.d, now.x, now.y);
      // Two fingers moving together slide the view.
      const s = useStore.getState().settings, r = el.getBoundingClientRect();
      const scale = viewScale(r.width, r.height, s.range);
      setSettings({ centerX: s.centerX - (now.x - pinch.x) / scale, centerY: s.centerY + (now.y - pinch.y) / scale });
      pinch = now;
    };
    const onTouchEnd = (e: TouchEvent) => { if (e.touches.length < 2) pinch = null; };
    el.addEventListener('wheel', onWheel, { passive: false });
    el.addEventListener('touchstart', onTouchStart, { passive: true });
    el.addEventListener('touchmove', onTouchMove, { passive: false });
    el.addEventListener('touchend', onTouchEnd);
    return () => {
      el.removeEventListener('wheel', onWheel);
      el.removeEventListener('touchstart', onTouchStart);
      el.removeEventListener('touchmove', onTouchMove);
      el.removeEventListener('touchend', onTouchEnd);
    };
  }, [setSettings]);

  const z0 = settings.zSlice;
  // Probes on this plane: in the plane z = zSlice when they have a z.
  const probes = allProbes.filter((p) => p.z === null || Math.abs(p.z - z0) < 1e-9);
  // Gradients at a point of space: on this plane only (as probes).
  const planeVectors = vectors.filter((a) => !a.from || a.from.length < 3 || Math.abs(a.from[2] - z0) < 1e-9);
  const any3D = fields.some((f) => f.dim === 3);

  return (
    <div className="vf-plot" ref={host}>
      {flow && (
        <FlowLayer
          className="vf-flow" field={flowField} view={settings} density={settings.density2d} H={H}
          lut={flowLut} bg={SCENE[theme].bg}
        />
      )}
      <View2DCanvas
        transparent={flow}
        settings={settings}
        onPan={setSettings}
        real
        names={['x', 'y']}
        marker={probe}
        deps={[fields, curves, vectors, graphs, surfaces, implicits, heat, probes, settings.vectorStyle, lut, settings.style2d, settings.scaled, settings.density2d, z0, version, settings.colorAuto, settings.colorMax, draw.version]}
        drawUnder={(g, v) => {
          if (heat) {
            const hs = drawHeat(g, v, heat.scalar, z0, flow ? 0.55 : 0.8);
            if (hs !== heatScale) queueMicrotask(() => setHeatScale(hs));
          }
          for (const s of surfaces) drawContours(g, v, s);
          if (!fields.length) return;
          const scaleH = settings.colorAuto ? fieldsScale(fields, v, z0) : settings.colorMax;
          if (Math.abs(scaleH - H) > 1e-12 * Math.max(1, H)) queueMicrotask(() => setH(scaleH));
          if (settings.colorAuto) queueMicrotask(() => useStore.getState().setAutoColorMax(scaleH));
          if (flow) return; // the particles are drawn by the flow layer below
          if (streams) {
            const f = fields[0];
            const dpr = g.getTransform().a || 1;
            const look = `${v.w}|${v.h}|${settings.density2d}|${dpr}|${theme}|${z0}|${single ? 'mag' : heat && fields.length === 1 ? plain : f.color}|${scaleH}`;
            const view = `${v.scale}|${v.ox}|${v.oy}`;
            const c = cache.current;
            const same = !!c && c.fn === f.fn && c.look === look;
            if (same && c.view === view) { g.drawImage(c.img, 0, 0, v.w, v.h); return; }
            if (same && settle.current.view !== view) {
              const k = v.scale / c.scale;
              g.drawImage(c.img, v.ox - c.ox * k, v.oy - c.oy * k, v.w * k, v.h * k);
              clearTimeout(settle.current.timer);
              settle.current.timer = window.setTimeout(() => { settle.current.view = view; setVersion((n) => n + 1); }, 150);
              return;
            }
            const lines = computeStreamlines(planar(f, z0), v, Math.max(6, settings.density2d * 0.7));
            const img = document.createElement('canvas');
            img.width = Math.max(1, Math.round(v.w * dpr)); img.height = Math.max(1, Math.round(v.h * dpr));
            const ig = img.getContext('2d')!;
            ig.setTransform(dpr, 0, 0, dpr, 0, 0);
            // Several fields: the first one's lines, in its colour (the others would cross them).
            drawStreamlines(ig, lines, single ? lut : solidLut(heat && fields.length === 1 ? plain : f.color), scaleH);
            cache.current = { look, view, fn: f.fn, scale: v.scale, ox: v.ox, oy: v.oy, img };
            settle.current.view = view;
            g.drawImage(img, 0, 0, v.w, v.h);
            return;
          }
          // Arrows on a fixed lattice of the plane, so they slide with it when dragging.
          const n = settings.density2d, cell = (2 * settings.range) / n;
          const i0 = latticeK(Math.floor(v.x0 / cell) - 1), i1 = Math.ceil(v.x1 / cell);
          const j0 = latticeK(Math.floor(v.y0 / cell) - 1), j1 = Math.ceil(v.y1 / cell);
          const t: [number, number, number] = [0, 0, 0];
          // Several fields: each on the lattice shifted a little along the diagonal, with shorter
          // arrows, so they sit side by side instead of on top of each other.
          const nf = fields.length, shrink = 1 / Math.sqrt(nf);
          fields.forEach((f, k) => {
            const shift = nf > 1 ? ((k + 0.5) / nf - 0.5) * cell * 0.8 : 0;
            for (let j = j0; j <= j1; j++) {
              const y = (j + 0.5) * cell + shift;
              for (let i = i0; i <= i1; i++) {
                const x = (i + 0.5) * cell + shift;
                let ok = false;
                try { ok = f.fn(x, y, z0, t); } catch { ok = false; }
                if (!ok) continue;
                const m = Math.hypot(t[0], t[1]);
                if (m === 0) continue;
                const len = cell * v.scale * shrink * (settings.scaled ? 0.92 * Math.min(1, m / scaleH) : 0.78);
                if (len < 1.5) continue;
                const color = single ? lutCss(lut, sequentialIndex(m, scaleH)) : heat && nf === 1 ? plain : f.color;
                drawArrow(g, v.px(x), v.py(y), Math.atan2(-t[1], t[0]), len, color);
              }
            }
          });
        }}
        drawOver={(g, v) => {
          for (const gr of graphs) drawGraph(g, v, gr);
          // A surface F(x, y, z) = 0: its cut by the plane z = c.
          for (const im of implicits) drawImplicit(g, v, (x, y) => im.fn(x, y, im.dim === 3 ? z0 : 0), im.color);
          drawCurves(g, v, curves, SCENE[theme].bg); drawProbes(g, v, probes); drawVectors(g, v, planeVectors, SCENE[theme].bg, settings.vectorStyle === 'point'); draw.paint(g, v); }}
        grab={(sx, sy, v, hover) => draw.grab(sx, sy, v, hover) ?? tracerGrab(sx, sy, v, hover) ?? grabProbe(probes, sx, sy, v, (p) => p.movable, (p, x, y, view) => {
          // Dragging a probe rewrites the point of its line; off the plane removes the line.
          const { rows, setLatex } = useStore.getState();
          const latex = rows.find((r) => r.id === p.row)?.latex;
          if (latex) setLatex(p.row, probeLatex(latex, x, y, p.z, view.scale));
        }, (p) => useStore.getState().remove(p.row)) ?? grabVector(planeVectors, sx, sy, v)}
        onHover={(at) => setProbe(at ? { x: at.x, y: at.y } : null)}
      />
      {/* Dropped points, carried by the field (the first one, as the flow view). */}
      <TracerLayer field={flowField} view={settings} />
      <TracerBar />

      <div className="vf-legend">
        {heat && (
          <div className="vf-legend-bar">
            <div className="bar" style={{ background: divergingCss() }} />
            <div className="ticks"><span>−{fmtNum(heatScale)}</span><span>{heat.label}</span><span>{fmtNum(heatScale)}</span></div>
          </div>
        )}
        {heats.length > 1 && <div className="vf-legend-note">heat map: {heat!.label} (hide it to see {heats[1].label})</div>}
        {fields.length > 0 && (single || ((streams || flow) && !heat)) ? (
          <div className="vf-legend-bar">
            <div className="bar" style={{ background: single ? sequentialCss(theme) : fields[0]?.color }} />
            <div className="ticks"><span>0</span><span>|F| {fmtNum(H)}</span></div>
          </div>
        ) : null}
        {!single && fields.length > 0 && (
          <div className="vf-legend-list">
            {fields.map((f) => <span key={f.key}><i style={{ background: heat && fields.length === 1 ? plain : f.color }} />{pretty(f.name)}</span>)}
            {(streams || flow) && <span className="vf-legend-note">{streams ? 'streamlines' : 'flow'} of {pretty(fields[0].name)}</span>}
          </div>
        )}
        {curves.length + vectors.length + graphs.length + surfaces.length + implicits.length > 0 && (
          <div className="vf-legend-list">
            {implicits.map((im) => <span key={im.key}><i className="curve" style={{ background: im.color }} />{im.dim === 3 ? `surface, line ${im.line}: cut at z = ${fmtNum(z0)}` : `curve, line ${im.line}`}</span>)}
            {graphs.map((gr) => <span key={gr.key}><i className="curve" style={{ background: gr.color }} />{gr.axis} = f({gr.axis === 'y' ? 'x' : 'y'})</span>)}
            {surfaces.map((s) => <span key={s.key}><i className="curve" style={{ background: s.color }} />z = f(x, y): level curves</span>)}
            {vectors.map((a) => <span key={a.key}><i className="vector" style={{ background: a.color }} />{a.name ? pretty(a.name) : `line ${a.line}`}</span>)}
            {curves.map((c) => <span key={c.key}><i className="curve" style={{ background: c.color }} />{pretty(c.name)}</span>)}
          </div>
        )}
        {any3D && <div className="vf-legend-note">3D fields: the plane z = {fmtNum(z0)}</div>}
        {curves.some((c) => c.dim === 3) && <div className="vf-legend-note">3D curves: seen from above (x, y)</div>}
        {!fields.length && !curves.length && !vectors.length && !graphs.length && !surfaces.length && !implicits.length && !heat && <div className="vf-legend-note">No field yet: type one in the list</div>}
      </div>

      <ProbeCard probe={probe} fields={fields} heats={heats} z={z0} scale={settings.range} polar={!!settings.polar} />
    </div>
  );
}


/** Curves over the field, each with an arrowhead halfway along showing which way t increases. A 3D
 *  curve is drawn from above: its (x, y). */
function drawCurves(g: CanvasRenderingContext2D, v: View2D, curves: CurveItem[], bg: string) {
  const jump = (v.x1 - v.x0) / 4;
  for (const c of curves) {
    g.lineJoin = 'round';
    g.lineCap = 'round';
    for (const run of sampleCurve(c, 800, jump)) {
      g.beginPath();
      run.forEach(([x, y], k) => (k ? g.lineTo(v.px(x), v.py(y)) : g.moveTo(v.px(x), v.py(y))));
      // A thin outline in the background colour keeps the curve readable over arrows.
      g.strokeStyle = bg;
      g.lineWidth = 5.5;
      g.stroke();
      g.strokeStyle = c.color;
      g.lineWidth = 2.6;
      g.stroke();
    }
    const a = curveArrow(c);
    if (!a || Math.hypot(a.dir[0], a.dir[1]) < 1e-6) continue;
    const ang = Math.atan2(-a.dir[1], a.dir[0]);
    const x = v.px(a.at[0]), y = v.py(a.at[1]);
    const L = 13, W = 6.5;
    const cs = Math.cos(ang), sn = Math.sin(ang);
    g.beginPath();
    g.moveTo(x + cs * L * 0.6, y + sn * L * 0.6);
    g.lineTo(x - cs * L * 0.4 - sn * W, y - sn * L * 0.4 + cs * W);
    g.lineTo(x - cs * L * 0.4 + sn * W, y - sn * L * 0.4 - cs * W);
    g.closePath();
    g.lineWidth = 2;
    g.strokeStyle = bg;
    g.stroke();
    g.fillStyle = c.color;
    g.fill();
  }
}

/** Constant vectors: an arrow from the origin to (a₁, a₂), or a point there, its name by the tip.
 *  A 3D vector is drawn from above. */
function drawVectors(g: CanvasRenderingContext2D, v: View2D, vectors: VectorItem[], bg: string, points: boolean) {
  for (const a of vectors) {
    // From the origin; a gradient at a point from that point, always as an arrow, its point a dot.
    const ox = v.px(a.from ? a.from[0] : 0), oy = v.py(a.from ? a.from[1] : 0);
    const dx = a.value[0] * v.scale, dy = -a.value[1] * v.scale;
    if (!Number.isFinite(dx) || !Number.isFinite(dy)) continue;
    const len = Math.hypot(dx, dy);
    if (a.from) {
      g.beginPath();
      g.arc(ox, oy, 4.5, 0, 2 * Math.PI);
      g.fillStyle = a.color;
      g.lineWidth = 2.5;
      g.strokeStyle = bg;
      g.stroke();
      g.fill();
    }
    if (!(points && !a.from) && len < 1) continue;
    // The name goes on past the tip (up and to the right for a point at the origin).
    const ang = len < 1 ? -Math.PI / 4 : Math.atan2(dy, dx);
    if (points && !a.from) {
      g.beginPath();
      g.arc(ox + dx, oy + dy, 5.5, 0, 2 * Math.PI);
      g.fillStyle = a.color;
      g.lineWidth = 2.5;
      g.strokeStyle = bg;
      g.stroke();
      g.fill();
    } else {
      drawArrow(g, ox, oy, ang, len, bg, { fromTail: true, width: 6, head: Math.min(16, len * 0.5) + 2 });
      drawArrow(g, ox, oy, ang, len, a.color, { fromTail: true, width: 3, head: Math.min(16, len * 0.5) });
    }
    g.font = 'italic 600 15px "Times New Roman", serif';
    g.fillStyle = a.color;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    const tx = ox + dx + Math.cos(ang) * 14, ty = oy + dy + Math.sin(ang) * 14;
    g.lineWidth = 3;
    g.strokeStyle = bg;
    g.strokeText(pretty(a.name), tx, ty); // (nothing for a vector with no name)
    g.fillText(pretty(a.name), tx, ty);
  }
}

/** The draggable vector whose tip (or point) is under screen point (sx, sy), if any: moving the
 *  pointer rewrites its line with the new value (keeping the offset at which it was grabbed, and a 3D
 *  vector's z). */
function grabVector(vectors: VectorItem[], sx: number, sy: number, v: View2D): Grab | null {
  // A gradient's point, written in numbers: dragged, its line gets the new point.
  for (const a of vectors) {
    if (!a.from || !a.movable || Math.hypot(v.px(a.from[0]) - sx, v.py(a.from[1]) - sy) > 12) continue;
    const { key, from } = a;
    return {
      move: (x, y, view) => {
        const { rows, setLatex } = useStore.getState();
        const latex = rows.find((r) => r.id === key)?.latex;
        if (latex) setLatex(key, probeLatex(latex, x, y, from.length === 3 ? from[2] : null, view.scale));
      },
    };
  }
  let best: VectorItem | null = null, bestD = 14;
  for (const a of vectors) {
    if (!a.drag) continue;
    const d = Math.hypot(v.px(a.value[0]) - sx, v.py(a.value[1]) - sy);
    if (d <= bestD) { bestD = d; best = a; }
  }
  if (!best) return null;
  const { key, drag, value, dim } = best;
  const dx = value[0] - (sx - v.ox) / v.scale, dy = value[1] + (sy - v.oy) / v.scale;
  return {
    move: (x, y, view) => useStore.getState().setLatex(key, vectorLatex(drag!, x + dx, y + dy, dim === 3 ? value[2] : null, view.scale)),
  };
}

/** A one-colour table, for streamlines drawn in a field's own colour. */
function solidLut(css: string): Float32Array {
  const m = /^#?([0-9a-f]{6})$/i.exec(css);
  const n = m ? parseInt(m[1], 16) : 0x888888;
  const lut = new Float32Array(256 * 3);
  for (let k = 0; k < 256; k++) {
    lut[3 * k] = ((n >> 16) & 255) / 255; lut[3 * k + 1] = ((n >> 8) & 255) / 255; lut[3 * k + 2] = (n & 255) / 255;
  }
  return lut;
}

const fmtVec = (v: number[]) => `(${v.map(fmtNum).join(', ')})`;

/** The values at the pointer: F, |F|, ∇·F and ∇×F of each shown field. */
function ProbeCard({ probe, fields, heats, z, scale, polar }: { probe: Probe; fields: FieldItem[]; heats: HeatItem[]; z: number; scale: number; polar: boolean }) {
  if (!probe || !(fields.length || heats.length)) {
    return <div className="vf-probe idle">{fields.length || heats.length ? 'Hover the plane to read the field' : ''}</div>;
  }
  const t: [number, number, number] = [0, 0, 0];
  return (
    <div className="vf-probe">
      <div className="vf-probe-at">at ({fmtNum(probe.x)}, {fmtNum(probe.y)}{fields.some((f) => f.dim === 3) || heats.some((h) => h.dim === 3) ? `, ${fmtNum(z)}` : ''})</div>
      {polar && (
        <div className="vf-probe-at">r = {fmtNum(Math.hypot(probe.x, probe.y))}, θ = {fmtNum(Math.atan2(probe.y, probe.x) / Math.PI)}π</div>
      )}
      {heats.slice(0, 3).map((h) => {
        // ∇·F of a field shown is in that field's own rows below.
        if (fields.some((f) => h.label === `∇·${pretty(f.name)}` || (f.dim === 2 && h.label === `∇×${pretty(f.name)}`))) return null;
        let s = NaN;
        try { s = h.scalar(probe.x, probe.y, z); } catch { s = NaN; }
        return <Row key={h.key} k={h.label} v={Number.isFinite(s) ? fmtNum(s) : 'undefined'} />;
      })}
      {fields.slice(0, 3).map((f) => {
        const ok = f.fn(probe.x, probe.y, z, t);
        const dc = ok ? divCurl(f.fn, f.dim, probe.x, probe.y, z, scale) : null;
        const F = f.dim === 3 ? [t[0], t[1], t[2]] : [t[0], t[1]];
        return (
          <div key={f.key} className="vf-probe-field">
            {fields.length > 1 && <div className="vf-probe-name" style={{ color: f.color }}>{pretty(f.name)}</div>}
            <Row k={pretty(f.name)} v={ok ? fmtVec(F) : 'undefined'} />
            <Row k={`|${pretty(f.name)}|`} v={ok ? fmtNum(Math.hypot(...F)) : '—'} />
            <Row k="∇·F" v={dc ? fmtNum(dc.div) : '—'} />
            <Row k="∇×F" v={dc ? (f.dim === 3 ? fmtVec(dc.curl) : fmtNum(dc.curl[2])) : '—'} />
          </div>
        );
      })}
    </div>
  );
}

function Row({ k, v }: { k: string; v: string }) {
  return <div className="vf-probe-row"><span className="k">{k}</span><span className="v">{v}</span></div>;
}
