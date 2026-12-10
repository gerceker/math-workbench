import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { Canvas } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { useStore } from './store';
import { useTheme } from '../../shared/theme';
import { SCENE } from '../../shared/palette';
import { SEQUENTIAL_LUT, sequentialCss, sequentialIndex } from '../../shared/colormaps';
import { Labels, type LabelItem } from '../../shared/plot3d/Labels';
import { fmtNum } from '../../shared/format';
import type { FieldItem } from './App';
import { prettyName } from './math/compile';

// The 3D view: arrows on a lattice filling the box [−R, R]³ (a 2D field: on the plane z = 0),
// coloured by |F| when one field is shown, else each field in its own colour.

/** An arrow of length 1 along +y, tail at the origin: a shaft and a cone. */
function arrowGeometry() {
  const shaft = new THREE.CylinderGeometry(0.06, 0.06, 0.68, 10, 1, false);
  shaft.translate(0, 0.34, 0);
  const head = new THREE.ConeGeometry(0.17, 0.32, 14, 1, false);
  head.translate(0, 0.84, 0);
  const g = mergeGeometries([shaft.toNonIndexed(), head.toNonIndexed()])!;
  g.computeVertexNormals();
  return g;
}

export function Plot3D({ fields }: { fields: FieldItem[] }) {
  const settings = useStore((s) => s.settings);
  const theme = useTheme((s) => s.theme);
  const C = SCENE[theme];
  const R = settings.range3d;
  const n = settings.density3d;
  const single = fields.length === 1;
  const geometry = useMemo(arrowGeometry, []);
  useEffect(() => () => geometry.dispose(), [geometry]);

  // Samples of every field on the lattice, and a colour scale for |F| (95th percentile).
  const samples = useMemo(() => {
    const cell = (2 * R) / n;
    const out = fields.map((f) => {
      const layers = f.dim === 3 ? n : 1;
      const pts: number[] = [], vec: number[] = [];
      const t: [number, number, number] = [0, 0, 0];
      for (let k = 0; k < layers; k++) {
        const z = f.dim === 3 ? -R + (k + 0.5) * cell : 0;
        for (let j = 0; j < n; j++) {
          for (let i = 0; i < n; i++) {
            const x = -R + (i + 0.5) * cell, y = -R + (j + 0.5) * cell;
            let ok = false;
            try { ok = f.fn(x, y, z, t); } catch { ok = false; }
            if (!ok) continue;
            pts.push(x, y, z);
            vec.push(t[0], t[1], f.dim === 3 ? t[2] : 0);
          }
        }
      }
      return { f, pts, vec };
    });
    const ms: number[] = [];
    for (const s of out) for (let k = 0; k < s.vec.length; k += 3) ms.push(Math.hypot(s.vec[k], s.vec[k + 1], s.vec[k + 2]));
    ms.sort((a, b) => a - b);
    let H = ms.length ? ms[Math.min(ms.length - 1, Math.floor(ms.length * 0.95))] : 1;
    if (!(H > 0)) H = 1;
    const mag = Math.pow(10, Math.floor(Math.log10(H))), q = H / mag;
    H = (q <= 1 ? 1 : q <= 2 ? 2 : q <= 5 ? 5 : 10) * mag;
    return { out, H, cell };
  }, [fields, R, n]);

  const labels = useMemo<LabelItem[]>(() => {
    const e = R * 1.13;
    return [
      { p: [e, 0, 0], text: 'x', cls: 'axis-name' },
      { p: [0, e, 0], text: 'y', cls: 'axis-name' },
      { p: [0, 0, e], text: 'z', cls: 'axis-name' },
      { p: [R, -R * 1.08, -R], text: fmtNum(R), cls: 'tick' },
      { p: [-R, -R * 1.08, -R], text: fmtNum(-R), cls: 'tick' },
      { p: [R * 1.08, R, -R], text: fmtNum(R), cls: 'tick' },
      { p: [R * 1.08, -R, -R], text: fmtNum(-R), cls: 'tick' },
      { p: [-R * 1.08, -R * 1.08, R], text: fmtNum(R), cls: 'tick' },
    ];
  }, [R]);

  return (
    <div className="vf-plot vf-plot3d">
      <Canvas
        className="vf-canvas3d"
        dpr={[1, 2]}
        camera={{ position: [R * 2.4, -R * 2.9, R * 2.0], fov: 38, near: 0.01, far: 1000, up: [0, 0, 1] }}
        onContextMenu={(e) => e.preventDefault()}
      >
        <color attach="background" args={[C.bg]} />
        <ambientLight intensity={0.85} />
        <directionalLight position={[4, -6, 9]} intensity={1.7} />
        <directionalLight position={[-6, 5, -3]} intensity={0.45} />
        <Frame R={R} color={C.frame} axis={C.axis} grid={C.gridMajor} />
        {samples.out.map(({ f, pts, vec }) => (
          <Arrows
            key={f.key} geometry={geometry} pts={pts} vec={vec} H={samples.H} cell={samples.cell}
            scaled={settings.scaled} color={single ? null : f.color} lut={SEQUENTIAL_LUT[theme]}
          />
        ))}
        <Labels items={labels} />
        <OrbitControls makeDefault enableDamping dampingFactor={0.12} zoomToCursor minDistance={R * 0.3} maxDistance={R * 20} />
      </Canvas>

      <div className="vf-legend">
        {single && (
          <div className="vf-legend-bar">
            <div className="bar" style={{ background: sequentialCss(theme) }} />
            <div className="ticks"><span>0</span><span>|F| {fmtNum(samples.H)}</span></div>
          </div>
        )}
        {!single && fields.length > 0 && (
          <div className="vf-legend-list">
            {fields.map((f) => <span key={f.key}><i style={{ background: f.color }} />{prettyName(f.name)}</span>)}
          </div>
        )}
        {fields.some((f) => f.dim === 2) && <div className="vf-legend-note">2D fields: on the plane z = 0</div>}
        {!fields.length && <div className="vf-legend-note">No field yet: type one in the list</div>}
      </div>
      <div className="vf-probe idle">box [−{fmtNum(R)}, {fmtNum(R)}]³ · {n}³ arrows</div>
    </div>
  );
}

/** The box's edges, the axes through the origin and a grid on the floor. */
function Frame({ R, color, axis, grid }: { R: number; color: string; axis: string; grid: string }) {
  const edges = useMemo(() => new THREE.EdgesGeometry(new THREE.BoxGeometry(2 * R, 2 * R, 2 * R)), [R]);
  const axes = useMemo(() => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([-R, 0, 0, R, 0, 0, 0, -R, 0, 0, R, 0, 0, 0, -R, 0, 0, R], 3));
    return g;
  }, [R]);
  const floor = useMemo(() => {
    const p: number[] = [];
    const k = 8;
    for (let i = 0; i <= k; i++) {
      const t = -R + (2 * R * i) / k;
      p.push(t, -R, -R, t, R, -R, -R, t, -R, R, t, -R);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
    return g;
  }, [R]);
  return (
    <group>
      <lineSegments geometry={floor}><lineBasicMaterial color={grid} /></lineSegments>
      <lineSegments geometry={edges}><lineBasicMaterial color={color} /></lineSegments>
      <lineSegments geometry={axes}><lineBasicMaterial color={axis} /></lineSegments>
    </group>
  );
}

const UP = new THREE.Vector3(0, 1, 0);

/** One field's arrows, as one instanced mesh. */
function Arrows({ geometry, pts, vec, H, cell, scaled, color, lut }: {
  geometry: THREE.BufferGeometry; pts: number[]; vec: number[]; H: number; cell: number; scaled: boolean;
  color: string | null; lut: Float32Array;
}) {
  const ref = useRef<THREE.InstancedMesh>(null);
  const count = pts.length / 3;
  const [material] = useState(() => new THREE.MeshStandardMaterial({ roughness: 0.55, metalness: 0.05 }));
  useEffect(() => () => material.dispose(), [material]);

  useEffect(() => {
    const mesh = ref.current;
    if (!mesh) return;
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), d = new THREE.Vector3(), p = new THREE.Vector3(), s = new THREE.Vector3();
    const c = new THREE.Color();
    const solid = color ? new THREE.Color(color) : null;
    let shown = 0;
    for (let k = 0; k < count; k++) {
      d.set(vec[3 * k], vec[3 * k + 1], vec[3 * k + 2]);
      const mag = d.length();
      if (!(mag > 0)) continue;
      d.divideScalar(mag);
      const len = cell * (scaled ? 0.95 * Math.min(1, mag / H) : 0.8);
      if (len < cell * 0.04) continue;
      q.setFromUnitVectors(UP, d);
      // Centred on its lattice point.
      p.set(pts[3 * k], pts[3 * k + 1], pts[3 * k + 2]).addScaledVector(d, -len / 2);
      const thick = cell * 0.55 * (scaled ? Math.max(0.45, Math.min(1, mag / H)) : 1);
      s.set(thick, len, thick);
      m.compose(p, q, s);
      mesh.setMatrixAt(shown, m);
      if (solid) c.copy(solid);
      else {
        const li = 3 * sequentialIndex(mag, H);
        c.setRGB(lut[li], lut[li + 1], lut[li + 2], THREE.SRGBColorSpace);
      }
      mesh.setColorAt(shown, c);
      shown++;
    }
    mesh.count = shown;
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.computeBoundingSphere();
  }, [pts, vec, H, cell, scaled, color, lut, count]);

  return <instancedMesh key={count} ref={ref} args={[geometry, material, Math.max(1, count)]} frustumCulled={false} />;
}
