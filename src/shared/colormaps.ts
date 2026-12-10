import { interpolatePlasma, interpolateRdYlBu } from 'd3-scale-chromatic';
import type { ThemeKey } from './theme';

// Colour scales as lookup tables (sRGB, 0..1), so per-vertex colouring stays cheap.
export const LUT_SIZE = 256;
export function makeLut(interp: (t: number) => string) {
  const lut = new Float32Array(LUT_SIZE * 3);
  for (let k = 0; k < LUT_SIZE; k++) {
    const [r, g, b] = parseColor(interp(k / (LUT_SIZE - 1)));
    lut[3 * k] = r / 255;
    lut[3 * k + 1] = g / 255;
    lut[3 * k + 2] = b / 255;
  }
  return lut;
}
// d3 schemes return either "rgb(r, g, b)" or "#rrggbb".
function parseColor(s: string): [number, number, number] {
  const m = /rgb\((\d+),\s*(\d+),\s*(\d+)\)/.exec(s);
  if (m) return [+m[1], +m[2], +m[3]];
  const n = parseInt(s.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
const cssGradient = (interp: (t: number) => string, stops = 9) =>
  `linear-gradient(to right, ${Array.from({ length: stops }, (_, k) => interp(k / (stops - 1))).join(', ')})`;

// Diverging (negative = blue, 0 = pale yellow, positive = red).
const diverging = (t: number) => interpolateRdYlBu(1 - t);
export const DIVERGING_LUT = makeLut(diverging);
export const divergingIndex = (c: number, scale: number) => {
  const t = Math.max(-1, Math.min(1, c / scale));
  return Math.round(((t + 1) / 2) * (LUT_SIZE - 1));
};
export const divergingCss = () => cssGradient(diverging);

// Sequential for magnitudes (plasma). Each theme drops the end that would vanish into
// its background: dark skips the near-black purple, light skips the pale yellow.
const SEQ_RANGE: Record<ThemeKey, [number, number]> = { dark: [0.15, 1], light: [0, 0.85] };
const sequential = (theme: ThemeKey) => (t: number) => {
  const [a, b] = SEQ_RANGE[theme];
  return interpolatePlasma(a + (b - a) * t);
};
export const SEQUENTIAL_LUT: Record<ThemeKey, Float32Array> = {
  dark: makeLut(sequential('dark')),
  light: makeLut(sequential('light')),
};
export const sequentialIndex = (c: number, scale: number) =>
  Math.round(Math.max(0, Math.min(1, c / scale)) * (LUT_SIZE - 1));
export const sequentialCss = (theme: ThemeKey) => cssGradient(sequential(theme));

/** The colour of a LUT entry, as CSS. */
export const lutCss = (lut: ArrayLike<number>, index: number) =>
  `rgb(${(lut[3 * index] * 255) | 0},${(lut[3 * index + 1] * 255) | 0},${(lut[3 * index + 2] * 255) | 0})`;
