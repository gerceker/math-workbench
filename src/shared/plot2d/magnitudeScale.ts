import type { View2D } from './View2D';

/** A colour scale for the length of a field's vectors: about the 95th percentile of the lengths over
 *  the view, on an N × N lattice (a few outliers near a singularity don't wash everything out),
 *  rounded up to 1, 2 or 5 × 10ⁿ. Each of `lengths` (one per field, all pooled) gives the length at a
 *  point, or NaN where there is none; 1 when nothing is defined. */
export function magnitudeScale(lengths: ((x: number, y: number) => number)[], v: View2D, N = 24): number {
  const ms: number[] = [];
  for (const length of lengths) for (let j = 0; j < N; j++) {
    for (let i = 0; i < N; i++) {
      const m = length(v.x0 + ((i + 0.5) / N) * (v.x1 - v.x0), v.y0 + ((j + 0.5) / N) * (v.y1 - v.y0));
      if (isFinite(m)) ms.push(m);
    }
  }
  if (!ms.length) return 1;
  ms.sort((a, b) => a - b);
  const m = ms[Math.min(ms.length - 1, Math.floor(ms.length * 0.95))];
  if (!(m > 0)) return 1;
  const mag = Math.pow(10, Math.floor(Math.log10(m)));
  const k = m / mag;
  return (k <= 1 ? 1 : k <= 2 ? 2 : k <= 5 ? 5 : 10) * mag;
}
