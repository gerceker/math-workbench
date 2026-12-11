import { DIVERGING_LUT, divergingIndex } from '../colormaps';
import type { View2D } from './View2D';
/** A number at each point of space; NaN where it is not defined. */
type ScalarFn = (x: number, y: number, z: number) => number;

// div(F) and curl(F) as heat maps: blue where negative, pale at 0, red where positive, on a scale
// symmetric about 0.

/** A tidy colour scale from samples: about the 99th percentile of |value| (a few huge values near a
 *  singularity don't wash the rest out, and a small hot spot still gets its own colours), rounded up
 *  to a tidy number: 1, 1.5, 2, 3, 4, 5, 6 or 8 × 10ⁿ. */
export function heatScale(values: ArrayLike<number>) {
  const a: number[] = [];
  for (let k = 0; k < values.length; k++) if (Number.isFinite(values[k])) a.push(Math.abs(values[k]));
  if (!a.length) return 1;
  a.sort((p, q) => p - q);
  const m = a[Math.min(a.length - 1, Math.floor(a.length * 0.99))];
  if (!(m > 1e-9)) return 1; // all (nearly) 0: a scale of 1 shows it pale
  const mag = Math.pow(10, Math.floor(Math.log10(m))), k = m / mag;
  return ([1, 1.5, 2, 3, 4, 5, 6, 8, 10].find((t) => k <= t + 1e-9) ?? 10) * mag;
}

/** The colour of a value on the scale, sRGB 0..1. */
export function heatColor(value: number, scale: number, out: [number, number, number]) {
  const i = 3 * divergingIndex(value, scale);
  out[0] = DIVERGING_LUT[i]; out[1] = DIVERGING_LUT[i + 1]; out[2] = DIVERGING_LUT[i + 2];
  return out;
}

const CELL = 4; // screen pixels per sample

/** The heat map of f on the plane z = z0 over the view, drawn into g (under the arrows). Returns its
 *  scale, picked from the values in view. */
export function drawHeat(g: CanvasRenderingContext2D, v: View2D, f: ScalarFn, z0: number, alpha: number) {
  const W = Math.max(1, Math.ceil(v.w / CELL)), H = Math.max(1, Math.ceil(v.h / CELL));
  const vals = new Float64Array(W * H);
  for (let j = 0; j < H; j++) {
    const y = v.y1 - (((j + 0.5) * CELL) / v.h) * (v.y1 - v.y0);
    for (let i = 0; i < W; i++) {
      const x = v.x0 + (((i + 0.5) * CELL) / v.w) * (v.x1 - v.x0);
      let s = NaN;
      try { s = f(x, y, z0); } catch { s = NaN; }
      vals[j * W + i] = s;
    }
  }
  const scale = heatScale(vals);
  const img = new ImageData(W, H);
  const c: [number, number, number] = [0, 0, 0];
  for (let k = 0; k < vals.length; k++) {
    if (!Number.isFinite(vals[k])) continue; // not defined there: left clear
    heatColor(vals[k], scale, c);
    img.data[4 * k] = c[0] * 255; img.data[4 * k + 1] = c[1] * 255; img.data[4 * k + 2] = c[2] * 255;
    // Near 0 the plane shows through, so the places where the value is large stand out.
    img.data[4 * k + 3] = 255 * (0.12 + 0.88 * Math.pow(Math.min(1, Math.abs(vals[k]) / scale), 0.7));
  }
  const tmp = document.createElement('canvas');
  tmp.width = W; tmp.height = H;
  tmp.getContext('2d')!.putImageData(img, 0, 0);
  g.save();
  g.globalAlpha = alpha;
  g.imageSmoothingEnabled = true;
  g.drawImage(tmp, 0, 0, W * CELL, H * CELL);
  g.restore();
  return scale;
}

