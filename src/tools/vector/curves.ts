import type { CurveItem } from './App';

// Points along a curve, for drawing it (the 2D and 3D views) and, later, integrating along it.

export type P3 = [number, number, number];

/** r(t) at `n` + 1 evenly spaced t, split into runs where it is defined (an undefined point, or a
 *  jump of more than a quarter of the view, `jump`, ends a run). */
export function sampleCurve(c: CurveItem, n: number, jump = Infinity): P3[][] {
  const runs: P3[][] = [];
  let run: P3[] = [];
  const out: P3 = [0, 0, 0];
  for (let k = 0; k <= n; k++) {
    const t = c.tMin + ((c.tMax - c.tMin) * k) / n;
    let ok = false;
    try { ok = c.fn(t, out); } catch { ok = false; }
    const prev = run[run.length - 1];
    if (!ok || (prev && Math.hypot(out[0] - prev[0], out[1] - prev[1], out[2] - prev[2]) > jump)) {
      if (run.length > 1) runs.push(run);
      run = ok ? [[out[0], out[1], out[2]]] : [];
      continue;
    }
    run.push([out[0], out[1], out[2]]);
  }
  if (run.length > 1) runs.push(run);
  return runs;
}

/** Where to put the arrowhead that shows the direction of increasing t: the point halfway along
 *  the curve's t interval, and the direction of r'(t) there (null if it is not defined). */
export function curveArrow(c: CurveItem): { at: P3; dir: P3 } | null {
  const tm = (c.tMin + c.tMax) / 2;
  const h = (c.tMax - c.tMin) * 1e-4;
  const a: P3 = [0, 0, 0], b: P3 = [0, 0, 0], m: P3 = [0, 0, 0];
  try {
    if (!c.fn(tm, m) || !c.fn(tm - h, a) || !c.fn(tm + h, b)) return null;
  } catch { return null; }
  const d: P3 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  const len = Math.hypot(...d);
  if (!(len > 0)) return null;
  return { at: m, dir: [d[0] / len, d[1] / len, d[2] / len] };
}
