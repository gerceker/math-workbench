import type Complex from 'complex.js';
import { useStore } from '../store';
import type { Grab, View2D } from './View2D';
import { drawProbes, grabProbe } from '../../../shared/plot2d/probes';
export { OP_COLOR, OP_SYMBOL, fmtOp } from '../../../shared/plot2d/probes';
import { complexLatex } from './PlanePlot2D';

type Fn = (x: number, y: number) => Complex;

/** A probe: the line div(w)(p) or curl(w)(p) at the point (x, y) of the field of w (`fn`). `line`:
 *  its row, and the line up to the point, div(w), as typed, when p is a number the probe can rewrite
 *  (null when p is a name: curl(w)(a)). */
export type OpItem = { id: string; kind: 'div' | 'curl'; x: number; y: number; fn: Fn | undefined; line: { key: string; head: string | null } };

/** div(w) or curl(w) over the whole plane: a heat map in Vector mode, of the field of w (`fn`). */
export type OpField = { key: string; op: 'div' | 'curl'; label: string; fn: Fn | undefined };

/** The surface a probe's field name stands for: the first line with that name; w is also the first
 *  surface shown when no line is called w (a surface typed without a name, 1/z, is w). */
export function fieldOf<T extends { kind: string }>(name: string, results: T[], shown: (i: number) => boolean): Fn | undefined {
  const plots = results.flatMap((r, i) => (r.kind === 'plot' ? [{ r: r as unknown as { label: string; fn: Fn }, i }] : []));
  const named = plots.find(({ r }) => r.label.replace(/\(.*$/, '') === name);
  if (named) return named.r.fn;
  return name === 'w' ? plots.find(({ i }) => shown(i))?.r.fn : undefined;
}

// Divergence and curl probes of Vector mode (drawn by shared/plot2d/probes.ts). The field is
// F = (Re w, Im w), or the Pólya field (Re w, −Im w) when that option is on: the same field the arrows show.
//   ∇·F = ∂Fx/∂x + ∂Fy/∂y      ∇×F = ∂Fy/∂x − ∂Fx/∂y   (the z component; positive = anticlockwise)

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

/** Each probe of Vector mode, with its value worked out from its field. */
export function drawOps(g: CanvasRenderingContext2D, v: View2D, ops: OpItem[], polya: boolean, range: number) {
  drawProbes(g, v, ops.map((o) => ({ ...o, value: o.fn ? opValue(o.kind, o.fn, polya, o.x, o.y, range) : NaN })));
}

/** Picks a probe up by its marker or dot: its line, div(w)(p), is rewritten with the new p as it
 *  moves, and removed if it is let go off the plot. A probe at a name, curl(w)(a), moves with a: not here. */
export function grabOp(ops: OpItem[], sx: number, sy: number, v: View2D): Grab | null {
  const ps = ops.map((o) => ({ ...o, value: 0 }));
  return grabProbe(ps, sx, sy, v, (o) => o.line.head !== null,
    (o, x, y, view) => useStore.getState().setLatex(o.line.key, opLatex(o.line.head!, x, y, view.scale)),
    (o) => useStore.getState().remove(o.line.key));
}

/** The line of a probe at re + im·i, rounded to a tidy step for the zoom. */
export function opLatex(head: string, re: number, im: number, scale: number) {
  return `${head}\\left(${complexLatex(re, im, scale)}\\right)`;
}
