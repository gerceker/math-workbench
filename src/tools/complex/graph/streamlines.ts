import type Complex from 'complex.js';
import { computeStreamlines as compute, type Stream } from '../../../shared/plot2d/streamlines';
import type { View2D } from './View2D';

// Streamlines moved to src/shared/plot2d/streamlines.ts (shared by every tool). Here the field is
// w = f(z) as (Re w, Im w), or the Pólya field (Re w, −Im w).
export { drawStreamlines, type Stream } from '../../../shared/plot2d/streamlines';

export function computeStreamlines(fn: (x: number, y: number) => Complex, v: View2D, density: number, polya: boolean): Stream[] {
  return compute((x, y, out) => {
    const w = fn(x, y);
    out[0] = w.re;
    out[1] = polya ? -w.im : w.im;
    return true;
  }, v, density);
}
