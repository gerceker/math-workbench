import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { useThree } from '@react-three/fiber';
import type { HeatItem } from './App';
import { heatColor, heatScale } from '../../shared/plot2d/heat';

// div(F) in the 3D view: a lattice of soft round dots filling the box, coloured by the value on the
// diverging scale. Each dot is clearer the nearer its value is to 0, so the box can be seen through
// and the sources (red) and sinks (blue) stand out. A 2D field's divergence: one layer, at z = 0.

const VERT = /* glsl */ `
  attribute vec4 rgba;
  uniform float size;
  uniform float pxPerUnit;
  varying vec4 vC;
  void main() {
    vC = rgba;
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_PointSize = size * pxPerUnit / -mv.z;
    gl_Position = projectionMatrix * mv;
  }
`;
const FRAG = /* glsl */ `
  varying vec4 vC;
  void main() {
    vec2 d = gl_PointCoord - 0.5;
    float r2 = dot(d, d) * 4.0;
    if (r2 > 1.0) discard;
    gl_FragColor = vec4(vC.rgb, vC.a * (1.0 - r2 * r2));
  }
`;

/** S: half-width of the box (scene units), k: world units per scene unit, z0: the plane z = 0 in
 *  scene units (null when outside the box). Calls onScale with the colour scale picked. */
export function HeatCloud({ heat, S, center, k, z0, density, onScale }: {
  heat: HeatItem; S: number; center: [number, number, number]; k: number; z0: number | null; density: number;
  onScale: (s: number) => void;
}) {
  const [cx, cy, cz] = center;
  const n = Math.round(Math.min(22, Math.max(10, density * 2.2)));
  const cell = (2 * S) / n;
  const { geometry, scale } = useMemo(() => {
    const layers = heat.dim === 3 ? n : z0 === null ? 0 : 1;
    const pos: number[] = [], vals: number[] = [];
    for (let l = 0; l < layers; l++) {
      const z = heat.dim === 3 ? -S + (l + 0.5) * cell : z0!;
      for (let j = 0; j < n; j++) {
        for (let i = 0; i < n; i++) {
          const x = -S + (i + 0.5) * cell, y = -S + (j + 0.5) * cell;
          let s = NaN;
          try { s = heat.scalar(cx + x * k, cy + y * k, heat.dim === 3 ? cz + z * k : 0); } catch { s = NaN; }
          if (!Number.isFinite(s)) continue;
          pos.push(x, y, z);
          vals.push(s);
        }
      }
    }
    const scale = heatScale(vals);
    const rgba = new Float32Array(vals.length * 4);
    const c: [number, number, number] = [0, 0, 0];
    vals.forEach((s, q) => {
      heatColor(s, scale, c);
      const t = Math.min(1, Math.abs(s) / scale);
      rgba.set([c[0], c[1], c[2], heat.dim === 3 ? 0.7 * Math.pow(t, 1.6) : 0.85], 4 * q);
    });
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('rgba', new THREE.BufferAttribute(rgba, 4));
    return { geometry: g, scale };
  }, [heat, S, cx, cy, cz, k, z0, n, cell]);
  useEffect(() => () => geometry.dispose(), [geometry]);
  useEffect(() => onScale(scale), [scale, onScale]);

  // Dot size in pixels: a world size times (pixels per unit at distance 1).
  const { size, camera } = useThree();
  const fov = (camera as THREE.PerspectiveCamera).fov ?? 38;
  const pxPerUnit = size.height / (2 * Math.tan((fov * Math.PI) / 360));
  const material = useMemo(() => new THREE.ShaderMaterial({
    vertexShader: VERT, fragmentShader: FRAG, transparent: true, depthWrite: false,
    uniforms: { size: { value: 1 }, pxPerUnit: { value: 1 } },
  }), []);
  useEffect(() => () => material.dispose(), [material]);
  material.uniforms.size.value = cell * (heat.dim === 3 ? 0.6 : 1.25);
  material.uniforms.pxPerUnit.value = pxPerUnit * (window.devicePixelRatio || 1);

  return <points geometry={geometry} material={material} frustumCulled={false} renderOrder={2} />;
}
