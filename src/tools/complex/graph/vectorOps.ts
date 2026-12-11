import type Complex from 'complex.js';
import { useStore } from '../store';
import { outlined, type Grab, type View2D } from './View2D';
import { complexLatex } from './PlanePlot2D';

type Fn = (x: number, y: number) => Complex;

/** A probe: the line div(w)(p) or curl(w)(p) at the point (x, y) of the field of w (`fn`). `line`:
 *  its row, and the line up to the point, div(w), as typed, when p is a number the probe can rewrite
 *  (null when p is a name: curl(w)(a)). */
export type OpItem = { id: string; kind: 'div' | 'curl'; x: number; y: number; fn: Fn | undefined; line: { key: string; head: string | null } };

/** The surface a probe's field name stands for: the first line with that name; w is also the first
 *  surface shown when no line is called w (a surface typed without a name, 1/z, is w). */
export function fieldOf<T extends { kind: string }>(name: string, results: T[], shown: (i: number) => boolean): Fn | undefined {
  const plots = results.flatMap((r, i) => (r.kind === 'plot' ? [{ r: r as unknown as { label: string; fn: Fn }, i }] : []));
  const named = plots.find(({ r }) => r.label.replace(/\(.*$/, '') === name);
  if (named) return named.r.fn;
  return name === 'w' ? plots.find(({ i }) => shown(i))?.r.fn : undefined;
}

// Divergence and curl probes of Vector mode. The field is F = (Re w, Im w), or the Pólya field
// (Re w, −Im w) when that option is on: the same field the arrows show.
//   ∇·F = ∂Fx/∂x + ∂Fy/∂y      ∇×F = ∂Fy/∂x − ∂Fx/∂y   (the z component; positive = anticlockwise)

export const OP_COLOR = { div: '#0e9f8a', curl: '#d6457a' } as const;
export const OP_SYMBOL = { div: '∇·F', curl: '∇×F' } as const;
const R = 13; // radius of the drawn marker, px
const OFF_X = 30, OFF_Y = 28; // the marker's offset from its point, px

function field(fn: Fn, polya: boolean, x: number, y: number): [number, number] {
  const w = fn(x, y);
  return [w.re, polya ? -w.im : w.im];
}

/** ∇·F or ∇×F at (x, y) by central differences; NaN where the field is not defined. */
export function opValue(kind: OpItem['kind'], fn: Fn, polya: boolean, x: number, y: number, range: number) {
  const h = Math.max(1e-7, range * 1e-5) * Math.max(1, Math.hypot(x, y) / range);
  try {
    const [ax, ay] = field(fn, polya, x + h, y), [bx, by] = field(fn, polya, x - h, y);
    const [cx, cy] = field(fn, polya, x, y + h), [dx, dy] = field(fn, polya, x, y - h);
    const v = kind === 'div' ? (ax - bx + cy - dy) / (2 * h) : (ay - by - (cx - dx)) / (2 * h);
    return isFinite(v) ? v : NaN;
  } catch {
    return NaN;
  }
}

export function fmtOp(v: number) {
  if (!isFinite(v)) return 'undefined';
  if (Math.abs(v) < 1e-6) return '0';
  const a = Math.abs(v);
  return a >= 1e4 || a < 1e-3 ? v.toExponential(2) : (+v.toPrecision(4)).toString();
}

/** Where each probe is drawn: a dot at its point, and its marker up and to the right of it (up and to
 *  the left near the right edge), so a point of the list there stays visible. Markers that would
 *  overlap are moved up, one above the other. */
function layout(ops: OpItem[], v: View2D) {
  const out: { op: OpItem; X: number; Y: number; cx: number; cy: number; side: 1 | -1 }[] = [];
  for (const op of ops) {
    const X = v.px(op.x), Y = v.py(op.y);
    const side: 1 | -1 = X > v.w - 170 ? -1 : 1;
    let cx = X + side * OFF_X, cy = Y - OFF_Y;
    for (let k = 0; k < 12 && out.some((o) => Math.hypot(o.cx - cx, o.cy - cy) < 2 * R + 4); k++) cy -= 2 * R + 6;
    out.push({ op, X, Y, cx, cy, side });
  }
  return out;
}

/** Each probe: a dot at its point, a leader to its marker (a ring showing the sign: arrows out / in,
 *  or turning), and its value beside the marker. */
export function drawOps(g: CanvasRenderingContext2D, v: View2D, ops: OpItem[], polya: boolean, range: number) {
  if (!ops.length) return;
  g.save();
  g.font = '600 12px "JetBrains Mono Variable", ui-monospace, monospace';
  g.textBaseline = 'middle';
  for (const { op, X, Y, cx, cy, side } of layout(ops, v)) {
    if (X < -80 || X > v.w + 80 || Y < -80 || Y > v.h + 120) continue;
    const val = op.fn ? opValue(op.kind, op.fn, polya, op.x, op.y, range) : NaN;
    const col = OP_COLOR[op.kind];

    // Leader from the point to the ring, and the point itself.
    const d = Math.hypot(cx - X, cy - Y);
    g.strokeStyle = col;
    g.lineWidth = 1.3;
    g.globalAlpha = 0.8;
    g.beginPath();
    g.moveTo(X, Y);
    g.lineTo(cx - ((cx - X) / d) * R, cy - ((cy - Y) / d) * R);
    g.stroke();
    g.globalAlpha = 1;
    g.beginPath();
    g.arc(X, Y, 3.5, 0, Math.PI * 2);
    g.fillStyle = col;
    g.fill();
    g.lineWidth = 1.5;
    g.strokeStyle = v.C.bg;
    g.stroke();

    g.beginPath();
    g.arc(cx, cy, R, 0, Math.PI * 2);
    g.fillStyle = v.C.bg;
    g.globalAlpha = 0.9;
    g.fill();
    g.globalAlpha = 1;
    g.lineWidth = 2;
    g.strokeStyle = col;
    g.stroke();

    g.strokeStyle = col;
    g.fillStyle = col;
    g.lineWidth = 1.7;
    const small = !isFinite(val) || Math.abs(val) < 1e-6;
    if (small) dot(g, cx, cy);
    else if (op.kind === 'div') {
      // Four arrows pointing out (source, ∇·F > 0) or in (sink, ∇·F < 0).
      for (let k = 0; k < 4; k++) {
        const a = Math.PI / 4 + (k * Math.PI) / 2, c = Math.cos(a), sn = Math.sin(a);
        const [r0, r1] = val > 0 ? [2.5, 9.5] : [9.5, 2.5];
        arrowSeg(g, cx + c * r0, cy + sn * r0, cx + c * r1, cy + sn * r1);
      }
    } else {
      // A turning arrow, anticlockwise for ∇×F > 0. Screen y points down, so anticlockwise in the
      // plane is decreasing canvas angle.
      const dir = val > 0 ? -1 : 1, r = 7, a0 = Math.PI / 2, a1 = a0 + dir * Math.PI * 1.5;
      g.beginPath();
      g.arc(cx, cy, r, a0, a1, dir < 0);
      g.stroke();
      head(g, cx + r * Math.cos(a1), cy + r * Math.sin(a1), a1 + dir * Math.PI / 2);
    }

    g.textAlign = side > 0 ? 'left' : 'right';
    g.fillStyle = col;
    outlined(g, v.C, `${OP_SYMBOL[op.kind]} = ${fmtOp(val)}`, cx + side * (R + 6), cy);
  }
  g.restore();
}

function dot(g: CanvasRenderingContext2D, x: number, y: number) {
  g.beginPath();
  g.arc(x, y, 2.5, 0, Math.PI * 2);
  g.fill();
}
function arrowSeg(g: CanvasRenderingContext2D, x0: number, y0: number, x1: number, y1: number) {
  g.beginPath();
  g.moveTo(x0, y0);
  g.lineTo(x1, y1);
  g.stroke();
  head(g, x1, y1, Math.atan2(y1 - y0, x1 - x0));
}
function head(g: CanvasRenderingContext2D, x: number, y: number, a: number) {
  const L = 5, W = 3.2, c = Math.cos(a), s = Math.sin(a);
  g.beginPath();
  g.moveTo(x + c * 1.5, y + s * 1.5);
  g.lineTo(x - c * L - s * W, y - s * L + c * W);
  g.lineTo(x - c * L + s * W, y - s * L - c * W);
  g.closePath();
  g.fill();
}

/** The probe whose marker or dot is under screen point (sx, sy), if any (the last drawn wins). */
export function opAt(ops: OpItem[], sx: number, sy: number, v: View2D) {
  const all = layout(ops, v);
  for (let i = all.length - 1; i >= 0; i--) {
    const o = all[i];
    if (Math.hypot(o.cx - sx, o.cy - sy) <= R + 4 || Math.hypot(o.X - sx, o.Y - sy) <= 7) return o.op;
  }
  return null;
}

/** Picks a probe up by its marker or dot: its line, div(p), is rewritten with the new p as it moves,
 *  and removed if it is let go off the plot. A probe at a name, curl(a), moves with a: not here. */
export function grabOp(ops: OpItem[], sx: number, sy: number, v: View2D): Grab | null {
  const op = opAt(ops, sx, sy, v);
  if (!op || op.line.head === null) return null;
  const { key, head } = op.line;
  const dx = op.x - (sx - v.ox) / v.scale, dy = op.y + (sy - v.oy) / v.scale;
  let out = false;
  return {
    cursor: 'grab',
    move: (x, y, view) => {
      out = x < view.x0 || x > view.x1 || y < view.y0 || y > view.y1;
      useStore.getState().setLatex(key, opLatex(head!, x + dx, y + dy, view.scale));
    },
    end: () => { if (out) useStore.getState().remove(key); },
  };
}

/** The line of a probe at re + im·i, rounded to a tidy step for the zoom. */
export function opLatex(head: string, re: number, im: number, scale: number) {
  return `${head}\\left(${complexLatex(re, im, scale)}\\right)`;
}
