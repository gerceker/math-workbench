import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { Line, OrbitControls } from '@react-three/drei';
import { ProjectionRig } from '../../shared/plot3d/Projection';
import { polarGrid } from '../../shared/polarGrid';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { useStore } from './store';
import { useTheme } from '../../shared/theme';
import { SCENE } from '../../shared/palette';
import { SEQUENTIAL_LUT, divergingCss, sequentialCss, sequentialIndex } from '../../shared/colormaps';
import { Labels, type LabelItem } from '../../shared/plot3d/Labels';
import { fmtNum } from '../../shared/format';
import type { CurveItem, FieldItem, GraphItem, HeatItem, ImplicitItem, SurfaceItem, VectorItem } from './App';
import { ImplicitCurve3D, ImplicitSurface3D } from './Implicit3D';
import { GraphWall, Surface3D } from './Graphs3D';
import { HeatCloud } from './HeatCloud';
import { curveArrow, sampleCurve, type P3 } from './curves';
import { prettyName } from './math/compile';

// The 3D view: arrows on a lattice filling a box (a 2D field: on the plane z = 0), coloured by |F|
// when one field is shown, else each field in its own colour. The box is a window onto space: it
// always has the same size in the scene, [−S, S]³, and shows centre ± R of the field. Zooming changes
// R and dragging moves the centre, so the field outside comes into view; the camera only orbits.

/** Half-width of the box in scene units. */
const S = 3;

/** Keep the box's half-width in a range the numbers can handle. */
export const clamp3d = (r: number) => Math.min(1e6, Math.max(1e-4, r));

/** A coordinate rounded to about a hundredth of the box (so dragging doesn't print 13.4451). */
/** The step of the numbers on the axes: about a third of the half-width, rounded to 1, 2 or 5 × 10ⁿ. */
function tickStep(R: number) {
  const raw = R / 3, mag = Math.pow(10, Math.floor(Math.log10(raw))), n = raw / mag;
  return (n < 1.5 ? 1 : n < 3.5 ? 2 : n < 7.5 ? 5 : 10) * mag;
}

function roundTo(v: number, R: number) {
  const step = Math.pow(10, Math.floor(Math.log10(R)) - 2);
  const r = Math.round(v / step) * step;
  return fmtNum(Math.abs(r) < step / 2 ? 0 : +r.toPrecision(8));
}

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

export function Plot3D({ fields, curves, vectors, heats, graphs, surfaces, implicits }: { fields: FieldItem[]; curves: CurveItem[]; vectors: VectorItem[]; heats: HeatItem[]; graphs: GraphItem[]; surfaces: SurfaceItem[]; implicits: ImplicitItem[] }) {
  // div(F): the first one shown fills the box with coloured dots.
  const heat = heats[0] ?? null;
  const [heatScale, setHeatScale] = useState(1);
  const settings = useStore((s) => s.settings);
  const theme = useTheme((s) => s.theme);
  const C = SCENE[theme];
  const R = settings.range3d;
  const [cx, cy, cz] = settings.center3d;
  const k = R / S; // world units per scene unit
  const n = settings.density3d;
  // The plane z = 0, for 2D fields, in scene units (null when it is outside the box).
  const z0 = Math.abs(cz) <= R ? -cz / k : null;
  const single = fields.length === 1;
  const flow = settings.style3d === 'flow';
  const geometry = useMemo(arrowGeometry, []);
  useEffect(() => () => geometry.dispose(), [geometry]);

  // Samples of every field on the lattice, and a colour scale for |F| (95th percentile).
  const samples = useMemo(() => {
    const cell = (2 * S) / n; // in scene units
    const out = fields.map((f) => {
      const layers = f.dim === 3 ? n : z0 === null ? 0 : 1;
      const pts: number[] = [], vec: number[] = [];
      const t: [number, number, number] = [0, 0, 0];
      for (let l = 0; l < layers; l++) {
        const z = f.dim === 3 ? -S + (l + 0.5) * cell : z0!;
        for (let j = 0; j < n; j++) {
          for (let i = 0; i < n; i++) {
            const x = -S + (i + 0.5) * cell, y = -S + (j + 0.5) * cell;
            let ok = false;
            try { ok = f.fn(cx + x * k, cy + y * k, f.dim === 3 ? cz + z * k : 0, t); } catch { ok = false; }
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
  }, [fields, R, cx, cy, cz, n]); // eslint-disable-line
  // The colour scale: the one picked from the box, or the fixed one of the settings.
  const H = settings.colorAuto ? samples.H : settings.colorMax;
  useEffect(() => { if (settings.colorAuto) useStore.getState().setAutoColorMax(samples.H); }, [settings.colorAuto, samples.H]);

  // Axis names at the ends of the axes that pass through the box; the box's bounds at its corners.
  const labels = useMemo<LabelItem[]>(() => {
    const e = S * 1.13;
    const ax = -cx / k, ay = -cy / k, az = -cz / k; // the origin, in scene units
    const inside = (a: number, b: number) => Math.abs(a) <= S && Math.abs(b) <= S;
    const items: LabelItem[] = [];
    if (inside(ay, az)) items.push({ p: [e, ay, az], text: 'x', cls: 'axis-name' });
    if (inside(ax, az)) items.push({ p: [ax, e, az], text: 'y', cls: 'axis-name' });
    if (inside(ax, ay)) items.push({ p: [ax, ay, e], text: 'z', cls: 'axis-name' });
    // Numbers along each axis that passes through the box, as in the complex grapher's 3D views (the
    // tick marks across the axes are drawn by Frame, from the same steps).
    const step = tickStep(R), off = S * 0.07;
    const along = (c: number, f: (s: number, t: number) => void) => {
      for (let j = Math.ceil((c - R) / step - 1e-9); j * step <= c + R + 1e-9; j++) {
        const t = +(j * step).toPrecision(12);
        if (t !== 0) f((t - c) / k, t);
      }
    };
    if (inside(ay, az)) along(cx, (s, t) => items.push({ p: [s, ay - off, az], text: fmtNum(t), cls: 'tick' }));
    if (inside(ax, az)) along(cy, (s, t) => items.push({ p: [ax + off, s, az], text: fmtNum(t), cls: 'tick' }));
    if (inside(ax, ay)) along(cz, (s, t) => items.push({ p: [ax + off, ay - off, s], text: fmtNum(t), cls: 'tick' }));
    if (inside(ay, az) && inside(ax, az)) items.push({ p: [ax + off * 0.7, ay - off * 0.7, az], text: '0', cls: 'tick' });
    items.push(
      { p: [S, -S * 1.08, -S], text: roundTo(cx + R, R), cls: 'tick' },
      { p: [-S, -S * 1.08, -S], text: roundTo(cx - R, R), cls: 'tick' },
      { p: [S * 1.08, S, -S], text: roundTo(cy + R, R), cls: 'tick' },
      { p: [S * 1.08, -S, -S], text: roundTo(cy - R, R), cls: 'tick' },
      { p: [-S * 1.08, -S * 1.08, S], text: roundTo(cz + R, R), cls: 'tick' },
    );
    // Each constant vector's name, a little past its tip (when the tip is in the box).
    for (const a of vectors) {
      const len = Math.hypot(...a.value);
      const tip = [ax + a.value[0] / k, ay + a.value[1] / k, az + a.value[2] / k];
      if (!tip.every((c) => Math.abs(c) <= S)) continue;
      const f = len > 0 ? (S * 0.12 * k) / len : 0;
      const p: [number, number, number] = len > 0
        ? [tip[0] + (a.value[0] * f) / k, tip[1] + (a.value[1] * f) / k, tip[2] + (a.value[2] * f) / k]
        : [tip[0] + S * 0.08, tip[1] + S * 0.08, tip[2] + S * 0.08];
      if (a.name) items.push({ p, text: prettyName(a.name), cls: 'axis-name', color: a.color });
    }
    return items;
  }, [R, cx, cy, cz, k, vectors]);

  return (
    <div className="vf-plot vf-plot3d">
      <Canvas
        className="vf-canvas3d"
        dpr={[1, 2]}
        camera={{ position: [S * 2.4, -S * 2.9, S * 2.0], fov: 38, near: 0.01, far: 1000, up: [0, 0, 1] }}
        onContextMenu={(e) => e.preventDefault()}
        // Clipping planes in materials (surfaces cut at the box), before any shader is compiled.
        onCreated={({ gl }) => { gl.localClippingEnabled = true; }}
      >
        <color attach="background" args={[C.bg]} />
        <ambientLight intensity={0.85} />
        <directionalLight position={[4, -6, 9]} intensity={1.7} />
        <directionalLight position={[-6, 5, -3]} intensity={0.45} />
        <Frame origin={[-cx / k, -cy / k, -cz / k]} step={tickStep(R) / k} color={C.frame} axis={C.axis3d} grid={C.gridMajor} box={settings.grid} polar={!!settings.polar} />
        {flow
          ? fields[0] && (fields[0].dim === 3 || z0 !== null) && (
            <Flow3D
              key={fields[0].key} field={fields[0]} center={[cx, cy, cz]} k={k} z0={z0} density={n} H={H}
              color={single ? null : fields[0].color} lut={SEQUENTIAL_LUT[theme]}
            />
          )
          : samples.out.map(({ f, pts, vec }) => (
            <Arrows
              key={f.key} geometry={geometry} pts={pts} vec={vec} H={H} cell={samples.cell}
              scaled={settings.scaled} color={single ? null : f.color} lut={SEQUENTIAL_LUT[theme]}
            />
          ))}
        {heat && <HeatCloud heat={heat} S={S} center={[cx, cy, cz]} k={k} z0={z0} density={n} onScale={setHeatScale} />}
        {curves.map((c) => <Curve3D key={c.key} curve={c} center={[cx, cy, cz]} k={k} />)}
        {graphs.map((g) => <GraphTrace key={g.key} graph={g} center={[cx, cy, cz]} k={k} R={R} />)}
        {graphs.map((g) => g.extend && <GraphWall key={g.key} graph={g} center={[cx, cy, cz]} k={k} S={S} />)}
        {implicits.map((im) => (im.dim === 3
          ? <ImplicitSurface3D key={im.key} item={im} center={[cx, cy, cz]} k={k} S={S} />
          : <ImplicitCurve3D key={im.key} item={im} center={[cx, cy, cz]} k={k} S={S} />))}
        {surfaces.map((s) => <Surface3D key={s.key} surface={s} center={[cx, cy, cz]} k={k} S={S} lineColor={C.frame} />)}
        {vectors.map((a) => <Vector3D key={a.key} vector={a} center={[cx, cy, cz]} k={k} point={settings.vectorStyle === 'point'} />)}
        <Labels items={labels} />
        <OrbitControls makeDefault enableDamping dampingFactor={0.12} enableZoom={false} enablePan={false} />
        <WindowControls />
        <ProjectionRig t={settings.perspective} />
      </Canvas>

      <div className="vf-legend">
        {heat && (
          <div className="vf-legend-bar">
            <div className="bar" style={{ background: divergingCss() }} />
            <div className="ticks"><span>−{fmtNum(heatScale)}</span><span>{heat.label}</span><span>{fmtNum(heatScale)}</span></div>
          </div>
        )}
        {heat && <div className="vf-legend-note">{heat.dim === 2 ? `${heat.label} on the plane z = 0${z0 === null ? ', outside the box' : ''}` : 'dots near 0 are clear: drag to look through'}</div>}
        {(single || (flow && fields.length > 0)) && (
          <div className="vf-legend-bar">
            <div className="bar" style={{ background: single ? sequentialCss(theme) : fields[0].color }} />
            <div className="ticks"><span>0</span><span>|F| {fmtNum(H)}</span></div>
          </div>
        )}
        {!single && fields.length > 0 && (
          <div className="vf-legend-list">
            {fields.map((f) => <span key={f.key}><i style={{ background: f.color }} />{prettyName(f.name)}</span>)}
            {flow && <span className="vf-legend-note">flow of {prettyName(fields[0].name)}</span>}
          </div>
        )}
        {curves.length + vectors.length + graphs.length + surfaces.length + implicits.length > 0 && (
          <div className="vf-legend-list">
            {implicits.map((im) => <span key={im.key}><i className="curve" style={{ background: im.color }} />{im.dim === 3 ? `surface, line ${im.line}` : `curve, line ${im.line}${im.extend ? ', along z' : ''}`}</span>)}
            {graphs.map((g) => <span key={g.key}><i className="curve" style={{ background: g.color }} />{g.axis} = f({g.axis === 'y' ? 'x' : 'y'}){g.extend ? ', along z' : ''}</span>)}
            {surfaces.map((s) => <span key={s.key}><i className="curve" style={{ background: s.color }} />z = f(x, y)</span>)}
            {vectors.map((a) => <span key={a.key}><i className="vector" style={{ background: a.color }} />{a.name ? prettyName(a.name) : `line ${a.line}`}</span>)}
            {curves.map((c) => <span key={c.key}><i className="curve" style={{ background: c.color }} />{prettyName(c.name)}</span>)}
          </div>
        )}
        {fields.some((f) => f.dim === 2) && <div className="vf-legend-note">2D fields: on the plane z = 0{z0 === null ? ', outside the box' : ''}</div>}
        {!fields.length && !curves.length && !vectors.length && !graphs.length && !surfaces.length && !implicits.length && !heat && <div className="vf-legend-note">No field yet: type one in the list</div>}
      </div>
      <div className="vf-probe idle">centre ({roundTo(cx, R)}, {roundTo(cy, R)}, {roundTo(cz, R)}) ± {fmtNum(+R.toPrecision(3))} · {flow ? `${flowCount(n, fields[0]?.dim ?? 3)} particles` : `${n}³ arrows`}</div>
    </div>
  );
}

/** The box's edges, the parts of the axes inside it and a grid on the floor (scene units); without
 *  `box` (Grid & frame off), the axes only. */
function Frame({ origin, step, color, axis, grid, box, polar }: { origin: [number, number, number]; step: number; color: string; axis: string; grid: string; box: boolean; polar: boolean }) {
  const edges = useMemo(() => new THREE.EdgesGeometry(new THREE.BoxGeometry(2 * S, 2 * S, 2 * S)), []);
  const [ox, oy, oz] = origin;
  // The axes, where they pass through the box: thick lines (Line2) drawn over the field, as 1-pixel
  // ones are lost among the arrows.
  const axes = useMemo(() => {
    const p: [number, number, number][] = [];
    const inside = (a: number, b: number) => Math.abs(a) <= S && Math.abs(b) <= S;
    if (inside(oy, oz)) p.push([-S, oy, oz], [S, oy, oz]);
    if (inside(ox, oz)) p.push([ox, -S, oz], [ox, S, oz]);
    if (inside(ox, oy)) p.push([ox, oy, -S], [ox, oy, S]);
    return p;
  }, [ox, oy, oz]);
  // Short tick marks across the axes at their numbers (every `step` scene units from the origin).
  const marks = useMemo(() => {
    const p: [number, number, number][] = [];
    const inside = (a: number, b: number) => Math.abs(a) <= S && Math.abs(b) <= S;
    const tl = S * 0.025;
    const each = (o: number, f: (s: number) => void) => {
      if (!(step > 0)) return;
      for (let j = Math.ceil((-S - o) / step - 1e-9); o + j * step <= S + 1e-9 && j < 1e4; j++) if (j !== 0) f(o + j * step);
    };
    if (inside(oy, oz)) each(ox, (s) => p.push([s, oy - tl, oz], [s, oy + tl, oz]));
    if (inside(ox, oz)) each(oy, (s) => p.push([ox - tl, s, oz], [ox + tl, s, oz]));
    if (inside(ox, oy)) each(oz, (s) => p.push([ox - tl, oy, s], [ox + tl, oy, s]));
    return p;
  }, [ox, oy, oz, step]);
  // The grid lies in the plane z = 0 (where the x and y axes cross), as the complex plane in the
  // complex grapher; when z = 0 is out of the box, on its nearest face. An 8 × 8 grid, or (polar)
  // circles a cell apart around the z axis, and rays.
  const floor = useMemo(() => {
    const p: number[] = [];
    const n = 8;
    const gz = Math.max(-S, Math.min(S, oz));
    if (polar) {
      const pg = polarGrid({ u0: -S, u1: S, v0: -S, v1: S }, ox, oy, (2 * S) / n, (2 * S) / n);
      for (const seg of [pg.major, pg.minor]) {
        for (let i = 0; i < seg.length; i += 4) p.push(seg[i], seg[i + 1], gz, seg[i + 2], seg[i + 3], gz);
      }
    } else {
      // Lines a cell apart through the axes (x = 0, y = 0), so the axes lie on grid lines.
      const cell = (2 * S) / n;
      for (let k = Math.ceil((-S - ox) / cell - 1e-9); ox + k * cell <= S + 1e-9; k++) {
        const t = ox + k * cell;
        p.push(t, -S, gz, t, S, gz);
      }
      for (let k = Math.ceil((-S - oy) / cell - 1e-9); oy + k * cell <= S + 1e-9; k++) {
        const t = oy + k * cell;
        p.push(-S, t, gz, S, t, gz);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
    return g;
  }, [polar, ox, oy, oz]);
  useEffect(() => () => floor.dispose(), [floor]);
  return (
    <group>
      {box && <lineSegments geometry={floor}><lineBasicMaterial color={grid} /></lineSegments>}
      {box && <lineSegments geometry={edges}><lineBasicMaterial color={color} /></lineSegments>}
      {/* Over the arrows (no depth test), so the field can't hide them. */}
      {axes.length > 0 && <Line points={axes} segments color={axis} lineWidth={3.4} depthTest={false} renderOrder={10} />}
      {marks.length > 0 && <Line points={marks} segments color={axis} lineWidth={2.4} depthTest={false} renderOrder={10} />}
    </group>
  );
}

/** Zoom and pan the window onto space: the wheel (or a pinch) changes the box's half-width, a right
 *  drag, Shift + drag or two fingers move its centre in the plane of the screen. Left drag orbits
 *  (OrbitControls, with its own zoom and pan turned off). */
function WindowControls() {
  const camera = useThree((s) => s.camera);
  const el = useThree((s) => s.gl.domElement);
  useEffect(() => {
    const store = useStore;
    const zoomBy = (f: number) => {
      const s = store.getState().settings;
      store.getState().setSettings({ range3d: clamp3d(s.range3d * f) });
    };
    // Move the centre so the field follows the pointer by (dx, dy) pixels.
    const panBy = (dx: number, dy: number) => {
      const s = store.getState().settings;
      const cam = camera as THREE.PerspectiveCamera;
      const dist = cam.position.length();
      const perPx = (2 * dist * Math.tan(((cam.fov / 2) * Math.PI) / 180)) / el.clientHeight; // scene units per pixel
      const right = new THREE.Vector3().setFromMatrixColumn(cam.matrixWorld, 0);
      const up = new THREE.Vector3().setFromMatrixColumn(cam.matrixWorld, 1);
      const d = right.multiplyScalar(-dx * perPx).addScaledVector(up, dy * perPx).multiplyScalar(s.range3d / S);
      const [x, y, z] = s.center3d;
      store.getState().setSettings({ center3d: [x + d.x, y + d.y, z + d.z] });
    };

    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const dy = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY;
      zoomBy(Math.exp(Math.max(-1, Math.min(1, dy * 0.0015))));
    };
    const pointers = new Map<number, { x: number; y: number }>();
    let mouse: { x: number; y: number } | null = null;
    let pinch: { d: number; x: number; y: number } | null = null;
    const twoFinger = () => {
      const [a, b] = [...pointers.values()];
      return { d: Math.hypot(a.x - b.x, a.y - b.y), x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    };
    const onDown = (e: PointerEvent) => {
      if (e.pointerType === 'touch') {
        pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
        pinch = pointers.size === 2 ? twoFinger() : null;
      } else if (e.button === 2 || (e.button === 0 && (e.shiftKey || e.ctrlKey || e.metaKey))) {
        mouse = { x: e.clientX, y: e.clientY };
        el.setPointerCapture(e.pointerId);
      }
    };
    const onMove = (e: PointerEvent) => {
      if (e.pointerType === 'touch') {
        if (!pointers.has(e.pointerId)) return;
        pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
        if (pinch && pointers.size === 2) {
          const now = twoFinger();
          if (now.d > 0 && pinch.d > 0) zoomBy(pinch.d / now.d);
          panBy(now.x - pinch.x, now.y - pinch.y);
          pinch = now;
        }
      } else if (mouse) {
        panBy(e.clientX - mouse.x, e.clientY - mouse.y);
        mouse = { x: e.clientX, y: e.clientY };
      }
    };
    const onUp = (e: PointerEvent) => {
      pointers.delete(e.pointerId);
      if (pointers.size < 2) pinch = null;
      if (e.pointerType !== 'touch') mouse = null;
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    el.addEventListener('pointerdown', onDown);
    el.addEventListener('pointermove', onMove);
    el.addEventListener('pointerup', onUp);
    el.addEventListener('pointercancel', onUp);
    return () => {
      el.removeEventListener('wheel', onWheel);
      el.removeEventListener('pointerdown', onDown);
      el.removeEventListener('pointermove', onMove);
      el.removeEventListener('pointerup', onUp);
      el.removeEventListener('pointercancel', onUp);
    };
  }, [camera, el]);
  return null;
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

// ---------------------------------------------------------------- flow

const TRAIL = 16; // points kept per particle (its trail)

/** Particles for a density: more for a box than for a plane. */
export const flowCount = (density: number, dim: 2 | 3) => Math.round(Math.min(12000, Math.max(150, dim === 3 ? 2.6 * density ** 3 : 14 * density * density)));

/** Particles drifting along the field through the box (a 2D field: on the plane z = 0), each with
 *  a trail that fades out behind it; faster and brighter where |F| is larger. */
function Flow3D({ field, center, k, z0, density, H, color, lut }: {
  field: FieldItem; center: [number, number, number]; k: number; z0: number | null; density: number; H: number;
  color: string | null; lut: Float32Array;
}) {
  const dim = field.dim;
  const count = flowCount(density, dim);
  const state = useMemo(() => {
    const trail = new Float32Array(count * TRAIL * 3); // per particle, newest point first
    const age = new Float32Array(count), life = new Float32Array(count), mag = new Float32Array(count);
    const segs = new THREE.BufferGeometry();
    const segPos = new Float32Array(count * (TRAIL - 1) * 2 * 3);
    const segCol = new Float32Array(count * (TRAIL - 1) * 2 * 4);
    segs.setAttribute('position', new THREE.BufferAttribute(segPos, 3).setUsage(THREE.DynamicDrawUsage));
    segs.setAttribute('color', new THREE.BufferAttribute(segCol, 4).setUsage(THREE.DynamicDrawUsage));
    const heads = new THREE.BufferGeometry();
    const headPos = new Float32Array(count * 3), headCol = new Float32Array(count * 4);
    heads.setAttribute('position', new THREE.BufferAttribute(headPos, 3).setUsage(THREE.DynamicDrawUsage));
    heads.setAttribute('color', new THREE.BufferAttribute(headCol, 4).setUsage(THREE.DynamicDrawUsage));
    return { trail, age, life, mag, segs, segPos, segCol, heads, headPos, headCol };
  }, [count]);
  const [lineMat] = useState(() => new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false }));
  const [pointMat] = useState(() => new THREE.PointsMaterial({ vertexColors: true, transparent: true, depthWrite: false, size: 3.2, sizeAttenuation: false }));
  useEffect(() => () => { state.segs.dispose(); state.heads.dispose(); }, [state]);
  useEffect(() => () => { lineMat.dispose(); pointMat.dispose(); }, [lineMat, pointMat]);

  // Particles live in scene units (the box is [−S, S]³); the field is read at centre + k · p.
  const live = useRef({ field, center, k, z0, H, color, lut });
  live.current = { field, center, k, z0, H, color, lut };

  // Start every particle somewhere in the box, part way through its life.
  const spawn = (k: number, fresh: boolean) => {
    const x = (Math.random() * 2 - 1) * S, y = (Math.random() * 2 - 1) * S, z = dim === 3 ? (Math.random() * 2 - 1) * S : (live.current.z0 ?? 0);
    const t = state.trail;
    for (let j = 0; j < TRAIL; j++) { t[(k * TRAIL + j) * 3] = x; t[(k * TRAIL + j) * 3 + 1] = y; t[(k * TRAIL + j) * 3 + 2] = z; }
    state.life[k] = 2 + Math.random() * 3;
    state.age[k] = fresh ? Math.random() * state.life[k] : 0;
  };
  useMemo(() => { for (let k = 0; k < count; k++) spawn(k, true); }, [state, field.fn, dim === 2 && z0]); // eslint-disable-line

  useFrame((_, delta) => {
    const { field: f, center: [cx, cy, cz], k: w, H, color: solid, lut } = live.current;
    const dt = Math.min(0.05, delta);
    const { trail: t, age, life, mag, segPos, segCol, headPos, headCol } = state;
    const out: [number, number, number] = [0, 0, 0];
    const c = new THREE.Color();
    const base = solid ? new THREE.Color(solid) : null;
    // Velocity in box units per second along F: a steady pace, faster where |F| is larger.
    const vel = (x: number, y: number, z: number, v: number[]) => {
      let ok = false;
      try { ok = f.fn(cx + x * w, cy + y * w, dim === 3 ? cz + z * w : 0, out); } catch { ok = false; }
      if (!ok) return -1;
      const m = Math.hypot(out[0], out[1], dim === 3 ? out[2] : 0);
      if (!(m > 0)) return -1;
      const speed = S * 0.32 * (0.2 + 0.8 * Math.min(1, m / H));
      v[0] = (out[0] / m) * speed; v[1] = (out[1] / m) * speed; v[2] = dim === 3 ? (out[2] / m) * speed : 0;
      return m;
    };
    const a = [0, 0, 0], b = [0, 0, 0];
    for (let k = 0; k < count; k++) {
      const i = k * TRAIL * 3;
      const x = t[i], y = t[i + 1], z = t[i + 2];
      age[k] += dt;
      let m = age[k] > life[k] ? -1 : vel(x, y, z, a);
      let nx = 0, ny = 0, nz = 0;
      if (m >= 0) {
        // Midpoint (RK2) step.
        const m2 = vel(x + (a[0] * dt) / 2, y + (a[1] * dt) / 2, z + (a[2] * dt) / 2, b);
        if (m2 < 0) m = -1;
        else { nx = x + b[0] * dt; ny = y + b[1] * dt; nz = z + b[2] * dt; }
      }
      if (m < 0 || Math.abs(nx) > S || Math.abs(ny) > S || Math.abs(nz) > S) { spawn(k, false); mag[k] = 0; continue; }
      t.copyWithin(i + 3, i, i + (TRAIL - 1) * 3); // the trail moves back one place
      t[i] = nx; t[i + 1] = ny; t[i + 2] = nz;
      mag[k] = m;
    }
    // Write the segments and heads: alpha fades along the trail and in at the start of a life.
    for (let k = 0; k < count; k++) {
      if (base) c.copy(base);
      else { const li = 3 * sequentialIndex(mag[k], H); c.setRGB(lut[li], lut[li + 1], lut[li + 2], THREE.SRGBColorSpace); }
      const fadeIn = Math.min(1, age[k] / 0.4, (life[k] - age[k]) / 0.4);
      const i = k * TRAIL * 3;
      for (let j = 0; j < TRAIL - 1; j++) {
        const s = (k * (TRAIL - 1) + j) * 2;
        segPos.set(t.subarray(i + j * 3, i + j * 3 + 6), s * 3);
        const al0 = fadeIn * (1 - j / (TRAIL - 1)), al1 = fadeIn * (1 - (j + 1) / (TRAIL - 1));
        segCol[s * 4] = c.r; segCol[s * 4 + 1] = c.g; segCol[s * 4 + 2] = c.b; segCol[s * 4 + 3] = al0;
        segCol[s * 4 + 4] = c.r; segCol[s * 4 + 5] = c.g; segCol[s * 4 + 6] = c.b; segCol[s * 4 + 7] = al1;
      }
      headPos[k * 3] = t[i]; headPos[k * 3 + 1] = t[i + 1]; headPos[k * 3 + 2] = t[i + 2];
      headCol[k * 4] = c.r; headCol[k * 4 + 1] = c.g; headCol[k * 4 + 2] = c.b; headCol[k * 4 + 3] = fadeIn;
    }
    state.segs.attributes.position.needsUpdate = true;
    state.segs.attributes.color.needsUpdate = true;
    state.heads.attributes.position.needsUpdate = true;
    state.heads.attributes.color.needsUpdate = true;
  });

  return (
    <group>
      <lineSegments geometry={state.segs} material={lineMat} frustumCulled={false} />
      <points geometry={state.heads} material={pointMat} frustumCulled={false} />
    </group>
  );
}

// ---------------------------------------------------------------- curves

/** The part of the segment p → q inside the box [−S, S]³ (Liang–Barsky), or null. */
function clipSegment(p: P3, q: P3): [P3, P3] | null {
  let t0 = 0, t1 = 1;
  for (let a = 0; a < 3; a++) {
    const d = q[a] - p[a];
    for (const [num, den] of [[p[a] + S, -d], [S - p[a], d]] as const) {
      if (den === 0) { if (num < 0) return null; continue; }
      const r = num / den;
      if (den < 0) { if (r > t1) return null; if (r > t0) t0 = r; } else { if (r < t0) return null; if (r < t1) t1 = r; }
    }
  }
  const at = (t: number): P3 => [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t, p[2] + (q[2] - p[2]) * t];
  return [at(t0), at(t1)];
}

/** A curve in the box (scene units: (r − centre) / k), cut where it leaves the box, with a cone
 *  halfway along pointing the way t increases. A 2D curve lies on the plane z = 0. */
function Curve3D({ curve, center, k }: { curve: CurveItem; center: [number, number, number]; k: number }) {
  const [cx, cy, cz] = center;
  const toScene = (p: P3): P3 => [(p[0] - cx) / k, (p[1] - cy) / k, (p[2] - cz) / k];
  const pieces = useMemo(() => {
    const out: P3[][] = [];
    for (const run of sampleCurve(curve, 1200, S * k * 0.5)) {
      let piece: P3[] = [];
      for (let i = 1; i < run.length; i++) {
        const seg = clipSegment(toScene(run[i - 1]), toScene(run[i]));
        if (!seg) { if (piece.length > 1) out.push(piece); piece = []; continue; }
        const last = piece[piece.length - 1];
        if (!last || Math.hypot(last[0] - seg[0][0], last[1] - seg[0][1], last[2] - seg[0][2]) > 1e-9) {
          if (piece.length > 1) out.push(piece);
          piece = [seg[0]];
        }
        piece.push(seg[1]);
      }
      if (piece.length > 1) out.push(piece);
    }
    return out;
  }, [curve, cx, cy, cz, k]); // eslint-disable-line
  const arrow = useMemo(() => {
    const a = curve.noArrow ? null : curveArrow(curve);
    if (!a) return null;
    const at = toScene(a.at);
    if (at.some((v) => Math.abs(v) > S)) return null;
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(...a.dir));
    return { at, q };
  }, [curve, cx, cy, cz, k]); // eslint-disable-line
  return (
    <group>
      {pieces.map((pts, i) => <Line key={i} points={pts} color={curve.color} lineWidth={2.8} />)}
      {arrow && (
        <mesh position={arrow.at} quaternion={arrow.q}>
          <coneGeometry args={[S * 0.035, S * 0.1, 18]} />
          <meshStandardMaterial color={curve.color} roughness={0.5} />
        </mesh>
      )}
    </group>
  );
}

/** y = f(x) (or x = f(y)) on the plane z = 0: a curve with no arrow across the box. */
function GraphTrace({ graph, center, k, R }: { graph: GraphItem; center: [number, number, number]; k: number; R: number }) {
  const [cx, cy] = center;
  const { fn, axis, color, key } = graph;
  const curve = useMemo((): CurveItem => ({
    key, name: '', param: axis === 'y' ? 'x' : 'y', dim: 2, color, noArrow: true,
    tMin: (axis === 'y' ? cx : cy) - R, tMax: (axis === 'y' ? cx : cy) + R,
    fn: (t, out) => {
      let w = NaN;
      try { w = fn(t); } catch { w = NaN; }
      if (axis === 'y') { out[0] = t; out[1] = w; } else { out[0] = w; out[1] = t; }
      out[2] = 0;
      return Number.isFinite(w);
    },
  }), [fn, axis, color, key, cx, cy, R]);
  return <Curve3D curve={curve} center={center} k={k} />;
}

/** A constant vector: an arrow from the origin to a (scene units), cut where it leaves the box (its
 *  head only when the tip is in the box); or a ball at a, when that is in the box. */
function Vector3D({ vector, center, k, point }: { vector: VectorItem; center: [number, number, number]; k: number; point: boolean }) {
  const [cx, cy, cz] = center;
  // From the origin; a gradient at a point from that point (always an arrow).
  const base = vector.from ?? [0, 0, 0];
  const o: P3 = [(base[0] - cx) / k, (base[1] - cy) / k, ((base[2] ?? 0) - cz) / k];
  const tip: P3 = [o[0] + vector.value[0] / k, o[1] + vector.value[1] / k, o[2] + vector.value[2] / k];
  const tipIn = tip.every((c) => Math.abs(c) <= S);
  if (!tip.every(Number.isFinite)) return null;
  if (point && !vector.from) {
    if (!tipIn) return null;
    return (
      <mesh position={tip}>
        <sphereGeometry args={[S * 0.028, 24, 16]} />
        <meshStandardMaterial color={vector.color} roughness={0.5} />
      </mesh>
    );
  }
  const seg = clipSegment(o, tip);
  if (!seg) return null;
  const [p, q] = seg.map((v) => new THREE.Vector3(...v));
  const full = new THREE.Vector3(...tip).sub(new THREE.Vector3(...o)).length();
  if (!(full > 1e-6)) return null;
  const len = q.distanceTo(p);
  const dir = new THREE.Vector3(...vector.value).normalize();
  const quat = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
  const r = S * 0.009;
  const head = tipIn ? Math.min(full * 0.3, S * 0.075, len) : 0;
  const shaft = len - head;
  const baseIn = !!vector.from && o.every((c) => Math.abs(c) <= S);
  return (
    <>
    {baseIn && (
      <mesh position={o}>
        <sphereGeometry args={[S * 0.02, 20, 14]} />
        <meshStandardMaterial color={vector.color} roughness={0.5} />
      </mesh>
    )}
    <group position={p} quaternion={quat}>
      {shaft > 1e-6 && (
        <mesh position={[0, shaft / 2, 0]}>
          <cylinderGeometry args={[r, r, shaft, 14]} />
          <meshStandardMaterial color={vector.color} roughness={0.5} />
        </mesh>
      )}
      {head > 0 && (
        <mesh position={[0, shaft + head / 2, 0]}>
          <coneGeometry args={[r * 3.2, head, 20]} />
          <meshStandardMaterial color={vector.color} roughness={0.5} />
        </mesh>
      )}
    </group>
    </>
  );
}
