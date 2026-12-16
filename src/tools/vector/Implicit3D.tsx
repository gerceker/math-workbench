import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { Line } from '@react-three/drei';
import { implicitSegments } from '../../shared/plot2d/implicit';
import type { ImplicitItem } from './App';

// Equations in the 3D box (scene units: (p − centre) / k, the box [−S, S]³). A surface F(x, y, z) = 0:
// marching tetrahedra on a grid filling the box. A curve F(x, y) = 0: on the plane z = 0, or as a wall
// along z through the box (extend).

const safe = (f: () => number) => { try { const v = f(); return Number.isFinite(v) ? v : NaN; } catch { return NaN; } };

// A cube's corners (as offsets) and its split into six tetrahedra around the diagonal 0–6, the same
// in every cube, so neighbouring cubes cut their shared faces the same way (no cracks).
const CORNER = [[0, 0, 0], [1, 0, 0], [1, 1, 0], [0, 1, 0], [0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]];
const TETS = [[0, 6, 1, 2], [0, 6, 2, 3], [0, 6, 3, 7], [0, 6, 7, 4], [0, 6, 4, 5], [0, 6, 5, 1]];

/** The surface F = 0 in the box as an indexed mesh (scene units), on an N³ grid. A crossing of an
 *  edge is placed by linear interpolation; one where |F| there is larger than at the edge's ends is a
 *  jump across a pole, not a zero, and its triangles are left out. Each triangle faces from F < 0
 *  to F > 0, so the shared vertices get smooth normals. */
export function implicitMesh(F: (x: number, y: number, z: number) => number, center: [number, number, number], k: number, S: number, N: number) {
  const [cx, cy, cz] = center, M = N + 1;
  const at = (i: number) => -S + (2 * S * i) / N; // grid index → scene coordinate
  const val = new Float64Array(M * M * M);
  for (let kz = 0; kz <= N; kz++) for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++) {
    val[(kz * M + j) * M + i] = safe(() => F(cx + at(i) * k, cy + at(j) * k, cz + at(kz) * k));
  }
  const pos: number[] = [], idx: number[] = [];
  const edgeVertex = new Map<number, number>(); // edge (its two grid points) → vertex, or −1: a pole
  const pt = (g: number): [number, number, number] => { const i = g % M, j = Math.floor(g / M) % M, kz = Math.floor(g / (M * M)); return [at(i), at(j), at(kz)]; };
  const vertexOn = (g1: number, g2: number): number => {
    const key = g1 < g2 ? g1 * M * M * M + g2 : g2 * M * M * M + g1;
    const hit = edgeVertex.get(key);
    if (hit !== undefined) return hit;
    const a = val[g1], b = val[g2], t = a / (a - b);
    const p = pt(g1), q = pt(g2);
    const x = p[0] + (q[0] - p[0]) * t, y = p[1] + (q[1] - p[1]) * t, z = p[2] + (q[2] - p[2]) * t;
    const m = safe(() => F(cx + x * k, cy + y * k, cz + z * k));
    const v = Math.abs(m) <= Math.max(Math.abs(a), Math.abs(b)) ? pos.push(x, y, z) / 3 - 1 : -1;
    edgeVertex.set(key, v);
    return v;
  };
  // A triangle (a, b, c), turned to face along out (from inside, F < 0, to outside).
  const tri = (a: number, b: number, c: number, from: number, to: number) => {
    if (a < 0 || b < 0 || c < 0) return;
    const P = (v: number) => [pos[3 * v], pos[3 * v + 1], pos[3 * v + 2]];
    const [A, B, C] = [P(a), P(b), P(c)];
    const u = [B[0] - A[0], B[1] - A[1], B[2] - A[2]], w = [C[0] - A[0], C[1] - A[1], C[2] - A[2]];
    const n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
    const p = pt(from), q = pt(to);
    const dot = n[0] * (q[0] - p[0]) + n[1] * (q[1] - p[1]) + n[2] * (q[2] - p[2]);
    if (dot >= 0) idx.push(a, b, c); else idx.push(a, c, b);
  };
  const g = new Array<number>(8);
  for (let kz = 0; kz < N; kz++) for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    for (let c = 0; c < 8; c++) g[c] = ((kz + CORNER[c][2]) * M + j + CORNER[c][1]) * M + i + CORNER[c][0];
    for (const T of TETS) {
      const v = T.map((c) => g[c]);
      if (!v.every((q) => Number.isFinite(val[q]))) continue;
      const ins = v.filter((q) => val[q] < 0), outs = v.filter((q) => val[q] >= 0);
      if (ins.length === 0 || outs.length === 0) continue;
      if (ins.length === 1) tri(vertexOn(ins[0], outs[0]), vertexOn(ins[0], outs[1]), vertexOn(ins[0], outs[2]), ins[0], outs[0]);
      else if (ins.length === 3) tri(vertexOn(outs[0], ins[0]), vertexOn(outs[0], ins[1]), vertexOn(outs[0], ins[2]), ins[0], outs[0]);
      else {
        // Two in, two out: the quad p–r, p–s, q–s, q–r, as two triangles.
        const [p, q] = ins, [r, s] = outs;
        const a = vertexOn(p, r), b = vertexOn(p, s), c = vertexOn(q, s), d = vertexOn(q, r);
        tri(a, b, c, p, r);
        tri(a, c, d, p, r);
      }
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return geo;
}

/** F(x, y, z) = 0: a shaded surface. */
export function ImplicitSurface3D({ item, center, k, S }: { item: ImplicitItem; center: [number, number, number]; k: number; S: number }) {
  const [cx, cy, cz] = center;
  const geometry = useMemo(() => implicitMesh(item.fn, [cx, cy, cz], k, S, 56), [item.fn, cx, cy, cz, k, S]);
  useEffect(() => () => geometry.dispose(), [geometry]);
  return (
    <mesh geometry={geometry}>
      <meshStandardMaterial color={item.color} side={THREE.DoubleSide} roughness={0.55} />
    </mesh>
  );
}

/** F(x, y) = 0: a curve on the plane z = 0 (when it is in the box), and with extend a see-through
 *  wall along z through it. */
export function ImplicitCurve3D({ item, center, k, S }: { item: ImplicitItem; center: [number, number, number]; k: number; S: number }) {
  const [cx, cy, cz] = center;
  const segs = useMemo(
    () => implicitSegments((x, y) => item.fn(x, y, 0), cx - S * k, cx + S * k, cy - S * k, cy + S * k, 220, 220).map((v, i) => (v - (i % 2 ? cy : cx)) / k),
    [item.fn, cx, cy, k, S],
  );
  const z0 = -cz / k;
  const points = useMemo(() => {
    const out: [number, number, number][] = [];
    for (let i = 0; i < segs.length; i += 4) out.push([segs[i], segs[i + 1], z0], [segs[i + 2], segs[i + 3], z0]);
    return out;
  }, [segs, z0]);
  const wall = useMemo(() => {
    if (!item.extend) return null;
    const pos: number[] = [];
    for (let i = 0; i < segs.length; i += 4) {
      const [x1, y1, x2, y2] = [segs[i], segs[i + 1], segs[i + 2], segs[i + 3]];
      pos.push(x1, y1, -S, x2, y2, -S, x2, y2, S, x1, y1, -S, x2, y2, S, x1, y1, S);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.computeVertexNormals();
    return geo;
  }, [segs, item.extend, S]);
  useEffect(() => () => wall?.dispose(), [wall]);
  return (
    <group>
      {Math.abs(z0) <= S && points.length > 1 && <Line points={points} segments color={item.color} lineWidth={2.8} />}
      {wall && (
        <mesh geometry={wall} renderOrder={2}>
          <meshStandardMaterial color={item.color} side={THREE.DoubleSide} transparent opacity={0.5} depthWrite={false} roughness={0.7} />
        </mesh>
      )}
    </group>
  );
}
