import { sequentialIndex } from '../colormaps';
import type { View2D } from './View2D';

// Streamlines of a 2D vector field: evenly spaced curves tangent to the field, coloured by |F|, each
// with an arrowhead, in the manner of matplotlib's streamplot. The view is cut into square cells;
// starting from the edges and spiralling inwards, a line is traced from every cell no line has
// passed through yet, forwards and backwards along the field, until it leaves the view, meets a
// zero or a pole, or enters a cell another line (or itself, earlier) already went through. So
// lines keep about one cell apart. Lines shorter than a couple of cells are dropped.

/** A 2D field: writes F(x, y) = (u, v) into out[0], out[1] (no allocation per point). Returns false
 *  where it is not defined. */
export type Field2D = (x: number, y: number, out: [number, number]) => boolean;
export type Stream = { xs: Float32Array; ys: Float32Array; ms: Float32Array }; // screen px, |F|

const STEP_PX = 1.6; // integration step along the line, in pixels
const MIN_CELLS = 1.6; // shorter lines are dropped

/** Cells of a grid of nx × ny, from the border inwards (a spiral), so lines start at the edges. */
function spiral(nx: number, ny: number): number[] {
  const out: number[] = [];
  let x0 = 0, y0 = 0, x1 = nx - 1, y1 = ny - 1;
  while (x0 <= x1 && y0 <= y1) {
    for (let x = x0; x <= x1; x++) out.push(y0 * nx + x);
    for (let y = y0 + 1; y <= y1; y++) out.push(y * nx + x1);
    if (y0 < y1) for (let x = x1 - 1; x >= x0; x--) out.push(y1 * nx + x);
    if (x0 < x1) for (let y = y1 - 1; y > y0; y--) out.push(y * nx + x0);
    x0++; y0++; x1--; y1--;
  }
  return out;
}

/** density: the lines are about (shorter side of the view) / (1.3 · density) apart. */
export function computeStreamlines(field: Field2D, v: View2D, density: number): Stream[] {
  const { w, h, scale, ox, oy } = v;
  if (!w || !h) return [];
  const cell = Math.max(8, Math.min(w, h) / (1.3 * density));
  const nx = Math.ceil(w / cell), ny = Math.ceil(h / cell);
  const owner = new Int32Array(nx * ny); // 0: free, else the id of the line through it
  const maxSteps = Math.ceil((4 * (w + h)) / STEP_PX);

  // Unit direction of the field at screen point (X, Y), in screen axes (y down), and |F|.
  let du = 0, dv = 0, dm = 0;
  const uv: [number, number] = [0, 0];
  const dir = (X: number, Y: number): boolean => {
    try { if (!field((X - ox) / scale, (oy - Y) / scale, uv)) return false; } catch { return false; }
    const re = uv[0], im = uv[1];
    const m = Math.hypot(re, im);
    if (!isFinite(m) || m < 1e-300) return false;
    du = re / m; dv = -im / m; dm = m;
    return true;
  };
  const cellOf = (X: number, Y: number) => Math.min(ny - 1, Math.floor(Y / cell)) * nx + Math.min(nx - 1, Math.floor(X / cell));

  // Traces one way from (X, Y) (sign +1 along the field, −1 against it), marking cells with id.
  const trace = (X: number, Y: number, sign: number, id: number, xs: number[], ys: number[], ms: number[]) => {
    let c = cellOf(X, Y);
    const H = STEP_PX * sign;
    for (let s = 0; s < maxSteps; s++) {
      // Midpoint (RK2) step on the normalised field.
      if (!dir(X, Y)) return;
      const au = du, av = dv, am = dm;
      if (!dir(X + (au * H) / 2, Y + (av * H) / 2)) return;
      if (au * du + av * dv < 0) return; // the direction flips: a zero (source / sink) here
      const nX = X + du * H, nY = Y + dv * H;
      if (nX < 0 || nY < 0 || nX >= w || nY >= h) return;
      const nc = cellOf(nX, nY);
      if (nc !== c) {
        if (owner[nc] !== 0) return; // another line, or this one earlier (a closed orbit)
        owner[nc] = id;
        c = nc;
      }
      X = nX; Y = nY;
      xs.push(X); ys.push(Y); ms.push(am);
    }
  };

  const streams: Stream[] = [];
  let id = 0;
  for (const c of spiral(nx, ny)) {
    if (owner[c] !== 0) continue;
    const X = ((c % nx) + 0.5) * cell, Y = (Math.floor(c / nx) + 0.5) * cell;
    if (X >= w || Y >= h || !dir(X, Y)) continue;
    const m0 = dm;
    id++;
    owner[c] = id;
    const fx: number[] = [], fy: number[] = [], fm: number[] = [];
    const bx: number[] = [], by: number[] = [], bm: number[] = [];
    trace(X, Y, 1, id, fx, fy, fm);
    trace(X, Y, -1, id, bx, by, bm);
    const n = bx.length + 1 + fx.length;
    if (n * STEP_PX < MIN_CELLS * cell) {
      // Too short: give its cells back (except the seed's, so it isn't tried again).
      for (let k = 0; k < owner.length; k++) if (owner[k] === id) owner[k] = -1;
      continue;
    }
    // Backward part reversed, the seed, then the forward part: increasing index = along the flow.
    const xs = new Float32Array(n), ys = new Float32Array(n), ms = new Float32Array(n);
    let k = 0;
    for (let j = bx.length - 1; j >= 0; j--, k++) { xs[k] = bx[j]; ys[k] = by[j]; ms[k] = bm[j]; }
    xs[k] = X; ys[k] = Y; ms[k] = m0; k++;
    for (let j = 0; j < fx.length; j++, k++) { xs[k] = fx[j]; ys[k] = fy[j]; ms[k] = fm[j]; }
    streams.push({ xs, ys, ms });
  }
  for (let k = 0; k < owner.length; k++) if (owner[k] === -1) owner[k] = 0;
  return streams;
}

const BINS = 32;

/** Draws the lines (each piece coloured by |F|, up to H) and an arrowhead at the middle of each. */
export function drawStreamlines(g: CanvasRenderingContext2D, streams: Stream[], lut: ArrayLike<number>, H: number) {
  const colours = Array.from({ length: BINS }, (_, b) => {
    const li = 3 * sequentialIndex(((b + 0.5) / BINS) * H, H);
    return `rgb(${(lut[li] * 255) | 0},${(lut[li + 1] * 255) | 0},${(lut[li + 2] * 255) | 0})`;
  });
  const bin = (m: number) => Math.min(BINS - 1, Math.floor(Math.min(1, m / H) * BINS));
  const lines = Array.from({ length: BINS }, () => new Path2D());
  const heads = Array.from({ length: BINS }, () => new Path2D());
  for (const { xs, ys, ms } of streams) {
    // Pieces of a few steps, so the colour can change along the line.
    const PIECE = 4;
    for (let i = 0; i < xs.length - 1; i += PIECE) {
      const end = Math.min(xs.length - 1, i + PIECE);
      const p = lines[bin(ms[i])];
      p.moveTo(xs[i], ys[i]);
      for (let j = i + 1; j <= end; j++) p.lineTo(xs[j], ys[j]);
    }
    // Arrowhead at the middle, pointing along the flow.
    const mid = Math.floor(xs.length / 2);
    const a = Math.max(0, mid - 3), b = Math.min(xs.length - 1, mid + 3);
    const ang = Math.atan2(ys[b] - ys[a], xs[b] - xs[a]);
    if (b === a) continue;
    const L = 9, W = 4.2, cx = xs[mid], cy = ys[mid];
    const tipX = cx + Math.cos(ang) * L * 0.6, tipY = cy + Math.sin(ang) * L * 0.6;
    const baseX = cx - Math.cos(ang) * L * 0.4, baseY = cy - Math.sin(ang) * L * 0.4;
    const hp = heads[bin(ms[mid])];
    hp.moveTo(tipX, tipY);
    hp.lineTo(baseX - Math.sin(ang) * W, baseY + Math.cos(ang) * W);
    hp.lineTo(baseX + Math.sin(ang) * W, baseY - Math.cos(ang) * W);
    hp.closePath();
  }
  g.save();
  g.lineWidth = 1.5;
  g.lineJoin = 'round';
  g.lineCap = 'round';
  for (let b = 0; b < BINS; b++) {
    g.strokeStyle = colours[b];
    g.stroke(lines[b]);
    g.fillStyle = colours[b];
    g.fill(heads[b]);
  }
  g.restore();
}
