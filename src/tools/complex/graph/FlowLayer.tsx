import { useMemo } from 'react';
import type Complex from 'complex.js';
import type { Settings } from '../store';
import { FlowLayer as SharedFlowLayer } from '../../../shared/plot2d/FlowLayer';

// The flow layer moved to src/shared/plot2d/FlowLayer.tsx (shared by every tool). Here the field is
// w = f(z) as (Re w, Im w), or the Pólya field (Re w, −Im w): for an analytic f, the velocity of an
// ideal fluid.
/** H: |w| at which the colour and speed reach their top. */
export function FlowLayer({ fn, settings, H, lut, bg }: { fn: ((x: number, y: number) => Complex) | null; settings: Settings; H: number; lut: Float32Array | number[]; bg: string }) {
  const field = useVectorField(fn, settings.polya);
  return <SharedFlowLayer field={field} view={settings} density={settings.arrowDensity} H={H} lut={lut} bg={bg} />;
}

/** w = f(z) as a 2D field (Re w, Im w), or the Pólya field (Re w, −Im w): the same function while
 *  f and the choice stay the same. */
export function useVectorField(fn: ((x: number, y: number) => Complex) | null, polya: boolean) {
  return useMemo(() => (fn ? (x: number, y: number, out: [number, number]) => {
    const w = fn(x, y);
    out[0] = w.re;
    out[1] = polya ? -w.im : w.im;
    return true;
  } : null), [fn, polya]);
}
