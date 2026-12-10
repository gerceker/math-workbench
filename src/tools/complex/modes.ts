import type Complex from 'complex.js';

// A plot mode maps w = f(z) to a surface height and a colour value.
//  - cyclic colour:    c is a hue in [0, 1)         (an angle, e.g. arg w)
//  - diverging colour: c is a signed real number    (e.g. Im w), scaled by the height cap
//  - sequential colour: c is a magnitude in [0, cap]
// signed: heights can be negative, so the box spans [-cap, cap] instead of [0, cap].
// kind 'vector': no surface; arrows on the plane show w (direction = arg w, colour = |w|).
// kind 'curve': parametric curves z(t) drawn in 3D as (t, Re z, Im z) or (Re z, Im z, t).
// kind 'plane': the flat complex plane with the curves z(t) and the numbers of the list.
// kind 'real': ordinary 2D graphs y = f(x) of a real variable.
// kind 'domain': flat domain colouring of w (hue = arg w, brightness = |w|).
// kind 'zw': two planes side by side, curves z(t) on the left and their images f(z(t)) on the right.
export type ModeKey = 'modarg' | 'reim' | 'imre' | 'domain' | 'vector' | 'parametric' | 'plane' | 'zw' | 'real';

export type Sample = { ok: boolean; height: number; c: number; mod: number };

export type Mode = {
  key: ModeKey;
  name: string;
  heightLabel: string;
  colorLabel: string;
  kind: 'surface' | 'domain' | 'vector' | 'curve' | 'plane' | 'zw' | 'real';
  signed: boolean;
  colorKind: 'cyclic' | 'diverging' | 'sequential' | 'categorical';
  sample: (w: Complex) => Sample;
};

const TAU = Math.PI * 2;

export const MODES: Record<ModeKey, Mode> = {
  modarg: {
    key: 'modarg', name: 'Mod · Arg', heightLabel: '|w|', colorLabel: 'arg w',
    kind: 'surface', signed: false, colorKind: 'cyclic',
    sample: (w) => {
      const m = Math.hypot(w.re, w.im);
      const hue = (((Math.atan2(w.im, w.re) / TAU) % 1) + 1) % 1;
      return { ok: isFinite(m), height: m, c: hue, mod: m };
    },
  },
  reim: {
    key: 'reim', name: 'Re · Im', heightLabel: 'Re w', colorLabel: 'Im w',
    kind: 'surface', signed: true, colorKind: 'diverging',
    sample: (w) => ({ ok: isFinite(w.re) && isFinite(w.im), height: w.re, c: w.im, mod: Math.hypot(w.re, w.im) }),
  },
  imre: {
    key: 'imre', name: 'Im · Re', heightLabel: 'Im w', colorLabel: 'Re w',
    kind: 'surface', signed: true, colorKind: 'diverging',
    sample: (w) => ({ ok: isFinite(w.re) && isFinite(w.im), height: w.im, c: w.re, mod: Math.hypot(w.re, w.im) }),
  },
  domain: {
    key: 'domain', name: 'Domain', heightLabel: '', colorLabel: 'arg w',
    kind: 'domain', signed: false, colorKind: 'cyclic',
    sample: (w) => ({ ok: isFinite(w.re) && isFinite(w.im), height: 0, c: 0, mod: Math.hypot(w.re, w.im) }),
  },
  vector: {
    key: 'vector', name: 'Vector', heightLabel: '', colorLabel: '|w|',
    kind: 'vector', signed: false, colorKind: 'sequential',
    sample: (w) => {
      const m = Math.hypot(w.re, w.im);
      return { ok: isFinite(m), height: 0, c: m, mod: m };
    },
  },
  parametric: {
    key: 'parametric', name: 'Parametric', heightLabel: '', colorLabel: '',
    kind: 'curve', signed: true, colorKind: 'categorical',
    sample: (w) => ({ ok: isFinite(w.re) && isFinite(w.im), height: 0, c: 0, mod: Math.hypot(w.re, w.im) }),
  },
  plane: {
    key: 'plane', name: 'Plane', heightLabel: '', colorLabel: '',
    kind: 'plane', signed: false, colorKind: 'categorical',
    sample: (w) => ({ ok: isFinite(w.re) && isFinite(w.im), height: 0, c: 0, mod: Math.hypot(w.re, w.im) }),
  },
  zw: {
    key: 'zw', name: 'z → w', heightLabel: '', colorLabel: '',
    kind: 'zw', signed: false, colorKind: 'categorical',
    sample: (w) => ({ ok: isFinite(w.re) && isFinite(w.im), height: 0, c: 0, mod: Math.hypot(w.re, w.im) }),
  },
  real: {
    key: 'real', name: 'Real', heightLabel: '', colorLabel: '',
    kind: 'real', signed: false, colorKind: 'categorical',
    sample: (w) => ({ ok: isFinite(w.re) && isFinite(w.im), height: 0, c: 0, mod: Math.hypot(w.re, w.im) }),
  },
};

// The colour scales moved to src/shared/colormaps.ts (shared by every tool).
export { DIVERGING_LUT, divergingIndex, divergingCss, SEQUENTIAL_LUT, sequentialIndex, sequentialCss } from '../../shared/colormaps';

