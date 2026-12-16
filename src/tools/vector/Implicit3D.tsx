import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { Line } from '@react-three/drei';
import { implicitSegments } from '../../shared/plot2d/implicit';
import type { ImplicitItem } from './App';
import { boxPlanes } from './Graphs3D';
import type { MeshReply, MeshRequest } from './implicitWorker';

// Equations in the 3D box (scene units: (p − centre) / k, the box [−S, S]³). A surface F(x, y, z) = 0:
// surface nets on a grid filling the box (math/implicitMesh.ts, in a worker). A curve F(x, y) = 0: on the plane z = 0, or as a wall
// along z through the box (extend).

/** F(x, y, z) = 0: a shaded surface, meshed in a worker (implicitWorker.ts: coarse, then fine) so the
 *  page never waits for it. A mesh keeps the centre and scale it was made for: while the view moves
 *  or zooms it is moved and scaled to match (and cut at the box), until the worker sends one made
 *  for the new view. */
export function ImplicitSurface3D({ item, center, k, S }: { item: ImplicitItem; center: [number, number, number]; k: number; S: number }) {
  const [cx, cy, cz] = center;
  const worker = useRef<Worker | null>(null);
  const [mesh, setMesh] = useState<{ geo: THREE.BufferGeometry; center: [number, number, number]; k: number } | null>(null);
  useEffect(() => {
    const w = new Worker(new URL('./implicitWorker.ts', import.meta.url), { type: 'module' });
    w.onmessage = (e: MessageEvent<MeshReply>) => {
      const { pos, nrm, idx, center: c, k: mk } = e.data;
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      geo.setAttribute('normal', new THREE.BufferAttribute(nrm, 3));
      geo.setIndex(new THREE.BufferAttribute(idx, 1));
      setMesh({ geo, center: c, k: mk });
    };
    worker.current = w;
    return () => { w.terminate(); worker.current = null; };
  }, []);
  const { key, off, rangeKey, index } = item.source;
  useEffect(() => {
    const req: MeshRequest = { key, off, rangeKey, index, center: [cx, cy, cz], k, S };
    worker.current?.postMessage(req);
  }, [key, off, rangeKey, index, cx, cy, cz, k, S]);
  useEffect(() => () => mesh?.geo.dispose(), [mesh]);
  const planes = useMemo(() => boxPlanes(S), [S]);
  if (!mesh) return null;
  // Made for centre c₀ and scale k₀: a point p there is c₀ + k₀p, here (c₀ − c)/k + (k₀/k)p.
  const s = mesh.k / k;
  return (
    <mesh geometry={mesh.geo} position={[(mesh.center[0] - cx) / k, (mesh.center[1] - cy) / k, (mesh.center[2] - cz) / k]} scale={[s, s, s]}>
      <meshStandardMaterial color={item.color} side={THREE.DoubleSide} roughness={0.6} clippingPlanes={planes} />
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
