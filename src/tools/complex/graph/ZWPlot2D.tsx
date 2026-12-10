import { useMemo, useState } from 'react';
import Complex from 'complex.js';
import { useStore, type Settings } from '../store';
import type { CurveItem } from './Parametric3D';
import { grabNumber, type NumberItem } from './PlanePlot2D';
import { useCurveDrawing } from './drawCurve';
import { View2DCanvas, drawArrow, outlined, viewScale, type View2D } from './View2D';

// z → w mode: two planes side by side. The left one is the z plane with the curves z(t) (and
// the numbers of the list); the right one is the w plane with their images f(z(t)) under every
// visible function. A curve and its images share a colour; a curve keeps its name (C, C₁, … by
// default, or its own) and its image under f is labelled f(C₁). With several functions, each one's images get their own
// dash pattern. Hovering a point of a curve (or of an image) marks it in both planes.

type Fn = (x: number, y: number) => Complex;
export type ZWFunction = { key: string; label: string; line: number; fn: Fn };
export type ZWProbe = { label: string; t?: number; z: Complex; w: Complex | null; wLabel: string };

const SAMPLES = 2400;
const HIT_PX = 10;
const DASHES: number[][] = [[], [9, 6], [2, 5], [12, 4, 2, 4]];
const SUB = '₀₁₂₃₄₅₆₇₈₉';
const sub = (n: number) => String(n).replace(/\d/g, (d) => SUB[+d]);

type Track = { xs: Float64Array; ys: Float64Array };
type Sampled = {
  c: CurveItem; name: string; ts: Float64Array; z: Track;
  images: { f: ZWFunction; name: string; w: Track; dash: number[] }[];
};

/** A short name for each function: its own label, with the line number when two share one. */
function functionNames(fns: ZWFunction[]) {
  // A function defined as f(z) = … is labelled f(z): its name alone is the f.
  const base = (f: ZWFunction) => f.label.replace(/\(.*$/, '');
  return fns.map((f) => (fns.filter((g) => base(g) === base(f)).length > 1 ? `${base(f)}${sub(f.line)}` : base(f)));
}

function sample(curves: CurveItem[], fns: ZWFunction[]): Sampled[] {
  const fnames = functionNames(fns);
  return curves.map((c) => {
    const name = c.name ?? `z${sub(c.line ?? 0)}`;
    const ts = new Float64Array(SAMPLES + 1);
    const z: Track = { xs: new Float64Array(SAMPLES + 1), ys: new Float64Array(SAMPLES + 1) };
    for (let i = 0; i <= SAMPLES; i++) {
      const t = c.tMin + ((c.tMax - c.tMin) * i) / SAMPLES;
      let v: Complex | null = null;
      try { v = c.fn(t); } catch { /* a gap */ }
      ts[i] = t; z.xs[i] = v ? v.re : NaN; z.ys[i] = v ? v.im : NaN;
    }
    const images = fns.map((f, k) => {
      const w: Track = { xs: new Float64Array(SAMPLES + 1), ys: new Float64Array(SAMPLES + 1) };
      for (let i = 0; i <= SAMPLES; i++) {
        let v: Complex | null = null;
        if (isFinite(z.xs[i]) && isFinite(z.ys[i])) {
          try { v = f.fn(z.xs[i], z.ys[i]); } catch { /* a gap */ }
        }
        w.xs[i] = v ? v.re : NaN; w.ys[i] = v ? v.im : NaN;
      }
      return { f, name: `${fnames[k]}(${name})`, w, dash: DASHES[k % DASHES.length] };
    });
    return { c, name, ts, z, images };
  });
}

/** A view of the w plane that holds the images (ignoring the farthest few per cent: poles). */
export function fitWView(curves: CurveItem[], fns: ZWFunction[], numbers: NumberItem[]) {
  const xs: number[] = [], ys: number[] = [];
  for (const s of sample(curves, fns)) {
    for (const im of s.images) {
      for (let i = 0; i <= SAMPLES; i += 4) {
        if (isFinite(im.w.xs[i]) && isFinite(im.w.ys[i])) { xs.push(im.w.xs[i]); ys.push(im.w.ys[i]); }
      }
    }
  }
  for (const n of numbers) for (const f of fns) {
    const w = f.fn(n.value.re, n.value.im);
    if (isFinite(w.re) && isFinite(w.im)) { xs.push(w.re); ys.push(w.im); }
  }
  if (!xs.length) return null;
  const q = (a: number[], p: number) => a[Math.min(a.length - 1, Math.floor(p * (a.length - 1)))];
  xs.sort((a, b) => a - b); ys.sort((a, b) => a - b);
  const x0 = q(xs, 0.02), x1 = q(xs, 0.98), y0 = q(ys, 0.02), y1 = q(ys, 0.98);
  // Within the w plane's zoom limits (see Graph), so the wheel can carry on from here.
  const range = Math.min(1e15, Math.max(1e-9, (Math.max(x1 - x0, y1 - y0) / 2) * 1.2));
  return { wCenterX: (x0 + x1) / 2, wCenterY: (y0 + y1) / 2, wRange: range };
}

/** The point picked by hovering: sample i of a curve (or a number), seen in both planes. */
type Pick = { curve: number; i: number; image?: number } | { number: number; image?: number };

export function ZWPlot2D({ curves, fns, numbers, settings, onProbe }: {
  curves: CurveItem[];
  fns: ZWFunction[];
  numbers: NumberItem[];
  settings: Settings;
  onProbe: (p: ZWProbe | null) => void;
}) {
  const sampled = useMemo(() => sample(curves, fns), [curves, fns]);
  const fnames = useMemo(() => functionNames(fns), [fns]);
  const nums = useMemo(
    () => numbers.map((n) => ({ n, images: fns.map((f) => { try { return f.fn(n.value.re, n.value.im); } catch { return null; } }) })),
    [numbers, fns]
  );
  const [pick, setPick] = useState<Pick | null>(null);
  const asVectors = settings.numberStyle === 'vector';
  const draw = useCurveDrawing();

  const report = (p: Pick | null) => {
    setPick(p);
    if (!p) return onProbe(null);
    const k = p.image ?? 0;
    if ('curve' in p) {
      const s = sampled[p.curve];
      const im = s.images[k];
      const w = im ? new Complex(im.w.xs[p.i], im.w.ys[p.i]) : null;
      onProbe({ label: s.name, t: s.ts[p.i], z: new Complex(s.z.xs[p.i], s.z.ys[p.i]), w, wLabel: im?.name ?? '' });
    } else {
      const { n, images } = nums[p.number];
      onProbe({ label: n.label, z: n.value, w: images[k] ?? null, wLabel: fns.length ? `${fnames[k]}(${n.label})` : '' });
    }
  };

  // Marked points: in the z plane the picked point, in the w plane its image under each function.
  const markZ = pick && ('curve' in pick
    ? { x: sampled[pick.curve]?.z.xs[pick.i], y: sampled[pick.curve]?.z.ys[pick.i] }
    : { x: nums[pick.number]?.n.value.re, y: nums[pick.number]?.n.value.im });
  const markW = !pick ? [] : 'curve' in pick
    ? (sampled[pick.curve]?.images ?? []).map((im) => ({ x: im.w.xs[pick.i], y: im.w.ys[pick.i] }))
    : (nums[pick.number]?.images ?? []).map((w) => ({ x: w?.re ?? NaN, y: w?.im ?? NaN }));

  const fit = () => {
    const v = fitWView(curves, fns, numbers);
    if (v) useStore.getState().setSettings(v);
  };

  return (
    <div className="zw">
      <section className="zw-pane">
        <View2DCanvas
          settings={settings}
          names={['Re z', 'Im z']}
          marker={markZ && isFinite(markZ.x) && isFinite(markZ.y) ? markZ : null}
          deps={[sampled, nums, draw.version]}
          grab={(sx, sy, v, hover) => grabNumber(numbers, sx, sy, v) ?? draw.grab(sx, sy, v, hover)}
          drawTop={draw.paint}
          drawOver={(g, v) => {
            const placed: Box[] = [];
            for (const s of sampled) drawTrack(g, v, s.z, s.c.color, [], s.name, placed);
            for (const { n } of nums) drawPoint(g, v, n.value.re, n.value.im, n.color, n.label, asVectors);
          }}
          onHover={(at) => report(at && nearest(at, (each) => {
            sampled.forEach((s, c) => { for (let i = 0; i <= SAMPLES; i++) each(s.z.xs[i], s.z.ys[i], { curve: c, i }, true); });
            nums.forEach(({ n }, k) => each(n.value.re, n.value.im, { number: k }, false));
          }))}
        />
        <div className="zw-title"><i>z</i> plane</div>
      </section>
      <section className="zw-pane">
        <View2DCanvas
          settings={settings}
          pane="w"
          names={['Re w', 'Im w']}
          marker={null}
          deps={[sampled, nums, pick]}
          drawOver={(g, v) => {
            const placed: Box[] = [];
            for (const s of sampled) for (const im of s.images) drawTrack(g, v, im.w, s.c.color, im.dash, im.name, placed);
            for (const { n, images } of nums) {
              images.forEach((w, k) => w && drawPoint(g, v, w.re, w.im, n.color, `${fnames[k]}(${n.label})`, asVectors));
            }
            for (const m of markW) {
              if (!isFinite(m.x) || !isFinite(m.y)) continue;
              g.beginPath();
              g.arc(v.px(m.x), v.py(m.y), 4.5, 0, Math.PI * 2);
              g.fillStyle = v.C.marker;
              g.fill();
              g.lineWidth = 2;
              g.strokeStyle = v.C.bg;
              g.stroke();
            }
          }}
          onHover={(at) => report(at && nearest(at, (each) => {
            sampled.forEach((s, c) => s.images.forEach((im, k) => {
              for (let i = 0; i <= SAMPLES; i++) each(im.w.xs[i], im.w.ys[i], { curve: c, i, image: k }, true);
            }));
            nums.forEach(({ images }, j) => images.forEach((w, k) => w && each(w.re, w.im, { number: j, image: k }, false)));
          }))}
        />
        <div className="zw-title">
          <i>w</i> plane{fns.length ? <> · {fnames.map((f) => `${f}(z)`).join(', ')}</> : ' · no function'}
          <button onClick={fit} title="Fit the w plane to the images" disabled={!fns.length}>fit</button>
        </div>
      </section>
    </div>
  );
}

/** The candidate nearest to the pointer within HIT_PX; numbers win over curves. */
function nearest(
  at: { sx: number; sy: number; v: View2D },
  list: (each: (x: number, y: number, p: Pick, curve: boolean) => void) => void
): Pick | null {
  let best: Pick | null = null, bestD = HIT_PX, bestIsCurve = true;
  list((x, y, p, curve) => {
    if (!isFinite(x) || !isFinite(y)) return;
    const d = Math.hypot(at.v.px(x) - at.sx, at.v.py(y) - at.sy);
    if (d < bestD || (!curve && bestIsCurve && d < HIT_PX)) { bestD = d; best = p; bestIsCurve = curve; }
  });
  return best;
}

/** A sampled path, broken where it is undefined or jumps across the screen (a pole); with its
 *  name and a small arrow (the direction of increasing t) at a visible point. */
function drawTrack(g: CanvasRenderingContext2D, v: View2D, tr: Track, color: string, dash: number[], name: string, placed: Box[]) {
  const { xs, ys } = tr;
  const jump = Math.max(v.w, v.h) * 0.6;
  g.lineWidth = 2.6;
  g.lineJoin = 'round';
  g.lineCap = dash.length ? 'butt' : 'round';
  g.strokeStyle = color;
  g.setLineDash(dash);
  g.beginPath();
  let pen = false, lx = 0, ly = 0;
  for (let i = 0; i <= SAMPLES; i++) {
    if (!isFinite(xs[i]) || !isFinite(ys[i])) { pen = false; continue; }
    const X = Math.max(-1e5, Math.min(1e5, v.px(xs[i]))), Y = Math.max(-1e5, Math.min(1e5, v.py(ys[i])));
    if (pen && Math.hypot(X - lx, Y - ly) < jump) g.lineTo(X, Y);
    else g.moveTo(X, Y);
    pen = true; lx = X; ly = Y;
  }
  g.stroke();
  g.setLineDash([]);

  // The label and the arrow go at the first point on screen from about a third of the way
  // along that is clear of the labels already placed (or, failing that, the first on screen).
  const inside = (i: number) => {
    const X = v.px(xs[i]), Y = v.py(ys[i]);
    return isFinite(X) && isFinite(Y) && X > 40 && X < v.w - 60 && Y > 70 && Y < v.h - 40;
  };
  g.font = '600 13px "Space Grotesk Variable", sans-serif';
  const tw = g.measureText(name).width;
  const start = Math.round(SAMPLES * 0.35);
  for (const strict of [true, false]) {
    for (let n = 0; n <= SAMPLES; n += 6) {
      const i = (start + n) % SAMPLES;
      if (!inside(i)) continue;
      const X = v.px(xs[i]), Y = v.py(ys[i]);
      // Direction of motion from a few samples on (screen pixels).
      let j = i + 1;
      while (j < SAMPLES && Math.hypot(v.px(xs[j]) - X, v.py(ys[j]) - Y) < 6) j++;
      const dx = v.px(xs[j]) - X, dy = v.py(ys[j]) - Y;
      const len = Math.hypot(dx, dy) || 1;
      // Beside the curve, on its left-hand side as it moves.
      const nx = dy / len, ny = -dx / len;
      const tx = X + nx * 12 + (nx < 0 ? -tw : 0);
      const ty = Y + ny * 12 + (ny > 0 ? 13 : 0);
      const box = { x0: Math.min(tx, X) - 4, x1: Math.max(tx + tw, X) + 4, y0: Math.min(ty - 15, Y - 8), y1: Math.max(ty, Y + 8) };
      const P = 10; // keep labels at least this far apart
      if (strict && placed.some((b) => box.x0 < b.x1 + P && b.x0 < box.x1 + P && box.y0 < b.y1 + P && b.y0 < box.y1 + P)) continue;
      placed.push(box);
      if (isFinite(dx) && isFinite(dy) && Math.hypot(dx, dy) > 0.5) {
        drawArrow(g, X, Y, Math.atan2(dy, dx), 13, color, { width: 2.6, head: 10 });
      }
      g.textAlign = 'left';
      g.textBaseline = 'bottom';
      g.fillStyle = color;
      outlined(g, v.C, name, tx, ty);
      return;
    }
  }
}

type Box = { x0: number; x1: number; y0: number; y1: number };

/** A number as a dot, or (asVector) as an arrow from 0 to it, with its label beyond the tip. */
function drawPoint(g: CanvasRenderingContext2D, v: View2D, x: number, y: number, color: string, label: string, asVector: boolean) {
  if (!isFinite(x) || !isFinite(y)) return;
  const X = v.px(x), Y = v.py(y);
  const len = Math.hypot(X - v.ox, Y - v.oy);
  if (asVector && len > 0.5) {
    drawArrow(g, v.ox, v.oy, Math.atan2(Y - v.oy, X - v.ox), len, color, { fromTail: true, width: 2.4, head: Math.min(12, len * 0.5) });
    // Label on the side away from the origin, so it doesn't sit on the arrow.
    const right = x >= 0;
    g.font = '600 12px "Space Grotesk Variable", sans-serif';
    g.textAlign = right ? 'left' : 'right';
    g.textBaseline = 'bottom';
    g.fillStyle = color;
    outlined(g, v.C, label, X + (right ? 8 : -8), Y - 5);
    return;
  }
  g.beginPath();
  g.arc(X, Y, 6.5, 0, Math.PI * 2);
  g.fillStyle = color;
  g.fill();
  g.lineWidth = 2;
  g.strokeStyle = v.C.bg;
  g.stroke();
  g.font = '600 12px "Space Grotesk Variable", sans-serif';
  g.textAlign = 'left';
  g.textBaseline = 'bottom';
  g.fillStyle = color;
  outlined(g, v.C, label, X + 9, Y - 6);
}

/** Which pane of z → w the pointer is over, and the data point under it (for zooming at it). */
export function zwPaneAt(stage: HTMLElement, clientX: number, clientY: number, s: Settings) {
  // The two panes are side by side, or stacked on a narrow screen: use their boxes.
  const boxes = [...stage.querySelectorAll('.zw-pane')].map((e) => e.getBoundingClientRect());
  const inside = (r: DOMRect) => clientX >= r.left && clientX <= r.right && clientY >= r.top && clientY <= r.bottom;
  const k = boxes.length === 2 && inside(boxes[1]) ? 1 : 0;
  const pane: 'z' | 'w' = k === 0 ? 'z' : 'w';
  const r = boxes[k] ?? stage.getBoundingClientRect();
  const range = pane === 'z' ? s.range : s.wRange;
  const cx = pane === 'z' ? s.centerX : s.wCenterX, cy = pane === 'z' ? s.centerY : s.wCenterY;
  const scale = viewScale(r.width, r.height, range);
  return { pane, scale, at: { x: cx + (clientX - r.left - r.width / 2) / scale, y: cy - (clientY - r.top - r.height / 2) / scale } };
}
