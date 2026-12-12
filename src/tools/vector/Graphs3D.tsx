import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import type { GraphItem, SurfaceItem } from './App';

// Graphs y = f(x), x = f(y) as walls along z, and surfaces z = f(x, y), in the 3D box. Scene units
// are (p − centre) / k, the box is [−S, S]³; meshes are cut at the box by clipping planes.

/** Clipping planes for the box [−S, S]³: each keeps the side its normal points to. */
export function boxPlanes(S: number) {
  return [
    new THREE.Plane(new THREE.Vector3(1, 0, 0), S), new THREE.Plane(new THREE.Vector3(-1, 0, 0), S),
    new THREE.Plane(new THREE.Vector3(0, 1, 0), S), new THREE.Plane(new THREE.Vector3(0, -1, 0), S),
    new THREE.Plane(new THREE.Vector3(0, 0, 1), S), new THREE.Plane(new THREE.Vector3(0, 0, -1), S),
  ];
}

const safe = (f: () => number) => { try { const v = f(); return Number.isFinite(v) ? v : NaN; } catch { return NaN; } };

/** y = f(x) (or x = f(y)) extended along z: the wall {(x, f(x), z)} through the whole box. Broken
 *  where f is undefined or jumps across the box (an asymptote). */
export function GraphWall({ graph, center, k, S }: { graph: GraphItem; center: [number, number, number]; k: number; S: number }) {
  const [cx, cy] = center;
  const planes = useMemo(() => boxPlanes(S), [S]);
  const geometry = useMemo(() => {
    const N = 600, pos: number[] = [], idx: number[] = [];
    const lim = 4 * S;
    let prev: [number, number] | null = null;
    for (let i = 0; i <= N; i++) {
      const s = -S + (2 * S * i) / N; // the free coordinate, in scene units
      const u = (graph.axis === 'y' ? cx : cy) + s * k;
      const w = safe(() => graph.fn(u));
      const t = Number.isFinite(w) ? (w - (graph.axis === 'y' ? cy : cx)) / k : NaN;
      if (!Number.isFinite(t) || (prev && Math.abs(t - prev[1]) > 2 * S && (Math.abs(t) > S || Math.abs(prev[1]) > S))) { prev = Number.isFinite(t) ? [s, t] : null; if (prev) push(prev, false); continue; }
      push([s, t], prev !== null);
      prev = [s, t];
    }
    function push([s, t]: [number, number], join: boolean) {
      const c = Math.max(-lim, Math.min(lim, t));
      const [x, y] = graph.axis === 'y' ? [s, c] : [c, s];
      const n = pos.length / 3;
      pos.push(x, y, -S, x, y, S);
      if (join) idx.push(n - 2, n - 1, n, n - 1, n + 1, n);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    return geo;
  }, [graph.fn, graph.axis, cx, cy, k, S]);
  useEffect(() => () => geometry.dispose(), [geometry]);
  return (
    <mesh geometry={geometry} renderOrder={2}>
      <meshStandardMaterial color={graph.color} side={THREE.DoubleSide} transparent opacity={0.5} depthWrite={false} roughness={0.7} clippingPlanes={planes} />
    </mesh>
  );
}

/** z = f(x, y) over the box's x, y square: a shaded sheet with a few grid lines on it. Squares where
 *  f is undefined at a corner are left out. */
export function Surface3D({ surface, center, k, S, lineColor }: { surface: SurfaceItem; center: [number, number, number]; k: number; S: number; lineColor: string }) {
  const [cx, cy, cz] = center;
  const planes = useMemo(() => boxPlanes(S), [S]);
  const { sheet, grid } = useMemo(() => {
    const N = 96, lim = 4 * S, row = N + 1;
    const pos = new Float32Array(row * row * 3), ok = new Uint8Array(row * row);
    for (let j = 0; j <= N; j++) {
      const y = -S + (2 * S * j) / N;
      for (let i = 0; i <= N; i++) {
        const x = -S + (2 * S * i) / N;
        const z = safe(() => surface.fn(cx + x * k, cy + y * k));
        const v = j * row + i;
        ok[v] = Number.isFinite(z) ? 1 : 0;
        pos.set([x, y, ok[v] ? Math.max(-lim, Math.min(lim, (z - cz) / k)) : 0], v * 3);
      }
    }
    const idx: number[] = [];
    for (let j = 0; j < N; j++) {
      for (let i = 0; i < N; i++) {
        const a = j * row + i, b = a + 1, c = a + row + 1, d = a + row;
        if (ok[a] && ok[b] && ok[c] && ok[d]) idx.push(a, b, c, a, c, d);
      }
    }
    const sheet = new THREE.BufferGeometry();
    sheet.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    sheet.setIndex(idx);
    sheet.computeVertexNormals();
    // Grid lines every eighth of the square, along x and along y.
    const lines: number[] = [];
    const every = N / 8;
    for (let m = 0; m <= N; m += every) {
      for (let s = 0; s < N; s++) {
        for (const [p, q] of [[m * row + s, m * row + s + 1], [s * row + m, (s + 1) * row + m]]) {
          if (ok[p] && ok[q]) lines.push(pos[p * 3], pos[p * 3 + 1], pos[p * 3 + 2], pos[q * 3], pos[q * 3 + 1], pos[q * 3 + 2]);
        }
      }
    }
    const grid = new THREE.BufferGeometry();
    grid.setAttribute('position', new THREE.Float32BufferAttribute(lines, 3));
    return { sheet, grid };
  }, [surface.fn, cx, cy, cz, k, S]);
  useEffect(() => () => { sheet.dispose(); grid.dispose(); }, [sheet, grid]);
  return (
    <group>
      <mesh geometry={sheet}>
        <meshStandardMaterial color={surface.color} side={THREE.DoubleSide} roughness={0.6} polygonOffset polygonOffsetFactor={1} polygonOffsetUnits={1} clippingPlanes={planes} />
      </mesh>
      <lineSegments geometry={grid}>
        <lineBasicMaterial color={lineColor} transparent opacity={0.45} clippingPlanes={planes} />
      </lineSegments>
    </group>
  );
}
