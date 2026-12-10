import * as THREE from 'three';
import type Complex from 'complex.js';
import { DIVERGING_LUT, divergingIndex, type Mode } from '../modes';
import type { Settings } from '../store';

const tmp = new THREE.Color();

// Samples w = fn(x + iy) on a grid over the view square (centre ± range) and builds the coloured
// surface geometry, in data coordinates.
export function buildSurface(fn: (x: number, y: number) => Complex, s: Settings, mode: Mode) {
  const N = s.resolution, R = s.range, H = s.maxHeight, cx = s.centerX, cy = s.centerY;
  const n = N + 1;
  const cap = H * 2 + 1; // beyond the clip planes, so steep walls are cut cleanly
  const lo = mode.signed ? -cap : 0;
  const pos = new Float32Array(n * n * 3);
  const col = new Float32Array(n * n * 3);
  const valid = new Uint8Array(n * n);

  for (let j = 0; j < n; j++) {
    const y = cy - R + (2 * R * j) / N;
    for (let i = 0; i < n; i++) {
      const x = cx - R + (2 * R * i) / N;
      const k = j * n + i;
      pos[3 * k] = x;
      pos[3 * k + 1] = y;
      let v;
      try { v = mode.sample(fn(x, y)); } catch { continue; }
      if (!v.ok) continue;
      valid[k] = 1;
      pos[3 * k + 2] = Math.max(lo, Math.min(v.height, cap));
      if (mode.colorKind === 'cyclic') {
        tmp.setHSL(v.c, 0.95, 0.52, THREE.SRGBColorSpace);
      } else {
        const li = 3 * divergingIndex(v.c, H);
        tmp.setRGB(DIVERGING_LUT[li], DIVERGING_LUT[li + 1], DIVERGING_LUT[li + 2], THREE.SRGBColorSpace);
      }
      let shade = 1;
      if (s.contours && v.mod > 0) {
        const f = Math.log2(v.mod);
        shade = 0.62 + 0.38 * (f - Math.floor(f));
      }
      col[3 * k] = tmp.r * shade;
      col[3 * k + 1] = tmp.g * shade;
      col[3 * k + 2] = tmp.b * shade;
    }
  }

  const idx: number[] = [];
  for (let j = 0; j < N; j++) {
    for (let i = 0; i < N; i++) {
      const a = j * n + i, b = a + 1, c = a + n, d = c + 1;
      if (valid[a] && valid[b] && valid[d]) idx.push(a, b, d);
      if (valid[a] && valid[d] && valid[c]) idx.push(a, d, c);
    }
  }

  const surface = new THREE.BufferGeometry();
  surface.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  surface.setAttribute('color', new THREE.BufferAttribute(col, 3));
  surface.setIndex(idx);
  surface.computeVertexNormals();

  return surface;
}
