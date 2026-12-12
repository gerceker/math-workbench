import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { Line } from '@react-three/drei';
import { useThree, type ThreeEvent } from '@react-three/fiber';
import { LineSegments2 } from 'three/addons/lines/LineSegments2.js';
import { LineSegmentsGeometry } from 'three/addons/lines/LineSegmentsGeometry.js';
import { LineMaterial } from 'three/addons/lines/LineMaterial.js';
import { polarGrid } from '../../../shared/polarGrid';
import type Complex from 'complex.js';
import type { ParamOrder, Settings } from '../store';
import type { ScenePalette } from '../theme';
import { Labels, type LabelItem } from './Labels';
import { fmtNum } from '../math/format';
import { piFraction } from '../../../shared/tvalue';

// tMin/tMax: the interval this curve is drawn over (its own, or the default).
export type CurveItem = { key: string; label: string; color: string; fn: (t: number) => Complex; tMin: number; tMax: number; line?: number; name?: string };
export type CurveProbe = { label: string; t: number; w: Complex; world: [number, number, number] };

// The curve box is a cube of half-size S, centred at the origin. Re z and Im z share one
// scale (so circles stay round); the t interval [tMin, tMax] spans the cube's third side.
export const CURVE_S = 3;
const S = CURVE_S;
const SAMPLES = 1600;

type Mapper = (re: number, im: number, tw: number) => [number, number, number];
const mapper = (order: ParamOrder, k: number): Mapper =>
  order === 'txy' ? (re, im, tw) => [tw, re * k, im * k] : (re, im, tw) => [re * k, im * k, tw];

function useView(settings: Settings) {
  const { range: R, tMin, tMax, paramOrder } = settings;
  return useMemo(() => {
    const k = S / R;
    const tw = (t: number) => ((t - tMin) / (tMax - tMin)) * 2 * S - S;
    // Walls for the x(t) and y(t) shadows: the two box sides behind the curve as seen
    // from the default camera. x(t) lies on a wall Im = const, y(t) on a wall Re = const.
    const xWallIm = paramOrder === 'txy' ? -R : R;
    const yWallRe = paramOrder === 'txy' ? R : -R;
    return { R, k, tMin, tMax, tw, P: mapper(paramOrder, k), order: paramOrder, xWallIm, yWallRe };
  }, [R, tMin, tMax, paramOrder]);
}

export function ParametricScene({ curves, settings, pal, onProbe }: {
  curves: CurveItem[]; settings: Settings; pal: ScenePalette; onProbe: (p: CurveProbe | null) => void;
}) {
  const view = useView(settings);
  const raycaster = useThree((s) => s.raycaster);
  // Fat lines are only a few pixels wide: give hovering some slack.
  useEffect(() => {
    const params = raycaster.params as typeof raycaster.params & { Line2?: { threshold: number } };
    params.Line2 = { threshold: 8 };
  }, [raycaster]);

  const clip = useMemo(() => {
    const e = 1e-3;
    return [
      new THREE.Plane(new THREE.Vector3(1, 0, 0), S + e), new THREE.Plane(new THREE.Vector3(-1, 0, 0), S + e),
      new THREE.Plane(new THREE.Vector3(0, 1, 0), S + e), new THREE.Plane(new THREE.Vector3(0, -1, 0), S + e),
      new THREE.Plane(new THREE.Vector3(0, 0, 1), S + e), new THREE.Plane(new THREE.Vector3(0, 0, -1), S + e),
    ];
  }, []);

  return (
    <group>
      <CurveAxes view={view} grid={settings.grid} polar={!!settings.polar} pal={pal} wallX={settings.curveShadowX} wallY={settings.curveShadowY} />
      {curves.map((c) => (
        <Curve
          key={c.key} curve={c} view={view} clip={clip} onProbe={onProbe}
          shadows={{ plane: settings.curveShadow, x: settings.curveShadowX, y: settings.curveShadowY }}
        />
      ))}
    </group>
  );
}

type View = ReturnType<typeof useView>;

type ShadowKey = 'plane' | 'x' | 'y';
const SHADOW_KEYS: ShadowKey[] = ['plane', 'x', 'y'];

function Curve({ curve, view, clip, shadows, onProbe }: {
  curve: CurveItem; view: View; clip: THREE.Plane[]; shadows: Record<ShadowKey, boolean>;
  onProbe: (p: CurveProbe | null) => void;
}) {
  const size = useThree((s) => s.size);

  // Sample z(t) and turn it into line segments, leaving gaps where z(t) is undefined or
  // jumps (poles), so no false connecting lines are drawn.
  const data = useMemo(() => {
    // Sample the curve's own interval; the t axis (view.tw) shows the default interval,
    // and anything outside it is clipped by the box.
    const { tw, P, xWallIm, yWallRe } = view;
    const { tMin, tMax } = curve;
    type Pt = [number, number, number] | null;
    const ts = new Float64Array(SAMPLES + 1);
    const pts: Pt[] = [];
    // Shadows: onto the complex plane (at t = tMin), and onto the x(t) and y(t) walls.
    const proj: Record<ShadowKey, Pt[]> = { plane: [], x: [], y: [] };
    for (let i = 0; i <= SAMPLES; i++) {
      const t = tMin + ((tMax - tMin) * i) / SAMPLES;
      ts[i] = t;
      const z = curve.fn(t);
      const ok = isFinite(z.re) && isFinite(z.im);
      const w = tw(t);
      pts.push(ok ? P(z.re, z.im, w) : null);
      proj.plane.push(ok ? P(z.re, z.im, -S) : null);
      proj.x.push(ok ? P(z.re, xWallIm, w) : null);
      proj.y.push(ok ? P(yWallRe, z.im, w) : null);
    }
    const seg: number[] = [], segIndex: number[] = [];
    const shadowSeg: Record<ShadowKey, number[]> = { plane: [], x: [], y: [] };
    for (let i = 0; i < SAMPLES; i++) {
      const a = pts[i], b = pts[i + 1];
      if (!a || !b) continue;
      const d = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
      if (d > 1.5 * S) continue;
      seg.push(...a, ...b);
      for (const k of SHADOW_KEYS) shadowSeg[k].push(...proj[k][i]!, ...proj[k][i + 1]!);
      segIndex.push(i);
    }
    return { ts, pts, seg, shadowSeg, segIndex };
  }, [curve.fn, curve.tMin, curve.tMax, view]); // not `curve`: App rebuilds that object each render

  const line = useMemo(() => {
    const g = new LineSegmentsGeometry();
    g.setPositions(data.seg.length ? data.seg : [0, 0, 0, 0, 0, 0]);
    const m = new LineMaterial({ color: curve.color, linewidth: 3.2, clippingPlanes: clip });
    const l = new LineSegments2(g, m);
    l.visible = data.seg.length > 0;
    return l;
  }, [data, curve.color, clip]);

  const ghosts = useMemo(() => {
    const out = {} as Record<ShadowKey, LineSegments2>;
    for (const k of SHADOW_KEYS) {
      const pos = data.shadowSeg[k];
      const g = new LineSegmentsGeometry();
      g.setPositions(pos.length ? pos : [0, 0, 0, 0, 0, 0]);
      const m = new LineMaterial({ color: curve.color, linewidth: 1.6, transparent: true, opacity: 0.35, clippingPlanes: clip });
      const l = new LineSegments2(g, m);
      l.visible = pos.length > 0;
      l.raycast = () => {}; // not hoverable
      out[k] = l;
    }
    return out;
  }, [data, curve.color, clip]);

  useEffect(() => {
    for (const l of [line, ...Object.values(ghosts)]) l.material.resolution.set(size.width, size.height);
  }, [line, ghosts, size]);
  useEffect(() => () => { line.geometry.dispose(); line.material.dispose(); }, [line]);
  useEffect(() => () => {
    for (const l of Object.values(ghosts)) { l.geometry.dispose(); l.material.dispose(); }
  }, [ghosts]);

  const onMove = (e: ThreeEvent<PointerEvent>) => {
    const p = e.point;
    if (Math.max(Math.abs(p.x), Math.abs(p.y), Math.abs(p.z)) > S + 1e-3) return; // clipped part
    const seg = e.faceIndex;
    if (seg == null || seg >= data.segIndex.length) return;
    e.stopPropagation();
    // Of the segment's two samples, take the one nearer the cursor.
    const i = data.segIndex[seg];
    const a = data.pts[i]!, b = data.pts[i + 1]!;
    const j = p.distanceToSquared(new THREE.Vector3(...a)) <= p.distanceToSquared(new THREE.Vector3(...b)) ? i : i + 1;
    const t = data.ts[j];
    onProbe({ label: curve.label, t, w: curve.fn(t), world: data.pts[j]! });
  };

  return (
    <group>
      {SHADOW_KEYS.map((k) => shadows[k] && <primitive key={k} object={ghosts[k]} />)}
      <primitive object={line} onPointerMove={onMove} onPointerOut={() => onProbe(null)} />
    </group>
  );
}

// ---------- axes ----------

function niceStep(span: number) {
  const raw = span / 3;
  const mag = Math.pow(10, Math.floor(Math.log10(raw)));
  const n = raw / mag;
  const m = n < 1.5 ? 1 : n < 3.5 ? 2 : n < 7.5 ? 5 : 10;
  return { step: m * mag, minor: (m * mag) / (m === 2 ? 4 : 5) };
}
const tidy = (t: number) => +t.toFixed(10);


// t ticks: steps of a fraction of π when the interval's ends are multiples of π/12.
function tTicks(tMin: number, tMax: number): { t: number; text: string }[] {
  const piUnits = piFraction(tMin) !== null && piFraction(tMax) !== null;
  const unit = piUnits ? Math.PI : 1;
  const { step } = niceStep((tMax - tMin) / unit);
  const out: { t: number; text: string }[] = [];
  for (let k = Math.ceil(tMin / unit / step - 1e-9); k * step * unit <= tMax + 1e-9; k++) {
    const t = k * step * unit;
    out.push({ t, text: piUnits ? piFraction(t) ?? fmtNum(t) : fmtNum(tidy(t)) });
  }
  return out;
}

/** Flat x, y, z, … as points for drei's Line (segments: each two a piece). */
function pairs(flat: number[]): [number, number, number][] {
  const out: [number, number, number][] = [];
  for (let i = 0; i + 2 < flat.length; i += 3) out.push([flat[i], flat[i + 1], flat[i + 2]]);
  return out;
}

function segs(points: number[]) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
  return g;
}

function CurveAxes({ view, grid, polar, pal, wallX, wallY }: {
  view: View; grid: boolean; polar: boolean; pal: ScenePalette; wallX: boolean; wallY: boolean;
}) {
  const data = useMemo(() => {
    const { R, P, tw, tMin, tMax, order, xWallIm, yWallRe } = view;
    const base = -S; // the complex plane sits at t = tMin
    const push = (arr: number[], a: number[], b: number[]) => arr.push(...a, ...b);

    // Grid of the complex plane.
    const { step, minor } = niceStep(R);
    const minorPts: number[] = [], majorPts: number[] = [];
    const ticks: LabelItem[] = [];
    if (polar) {
      // Circles around 0 and rays, with θ near the edge of the plane.
      const pg = polarGrid({ u0: -R, u1: R, v0: -R, v1: R }, 0, 0, step, minor);
      for (const [from, to] of [[pg.minor, minorPts], [pg.major, majorPts]] as const) {
        for (let i = 0; i < from.length; i += 4) push(to, P(from[i], from[i + 1], base), P(from[i + 2], from[i + 3], base));
      }
      for (const l of pg.labels) ticks.push({ p: P(l.u, l.v, base), text: l.text, cls: 'theta-label' });
    } else {
      for (let k = Math.ceil(-R / minor); k * minor <= R + 1e-9; k++) {
        const g = k * minor;
        const arr = Math.abs(g / step - Math.round(g / step)) < 1e-6 ? majorPts : minorPts;
        push(arr, P(g, -R, base), P(g, R, base));
        push(arr, P(-R, g, base), P(R, g, base));
      }
    }

    const off = R * 0.07;
    const tickMarks: number[] = [];
    for (let k = Math.ceil(-R / step); k * step <= R + 1e-9; k++) {
      const g = tidy(k * step);
      if (g === 0) continue;
      // On the Re and Im axes, with a short tick mark across the axis.
      ticks.push({ p: P(g, -off, base), text: fmtNum(g), cls: 'tick' });
      ticks.push({ p: P(off, g, base), text: g === 1 ? 'i' : g === -1 ? '−i' : `${fmtNum(g)}i`, cls: 'tick' });
      push(tickMarks, P(g, -off * 0.35, base), P(g, off * 0.35, base));
      push(tickMarks, P(-off * 0.35, g, base), P(off * 0.35, g, base));
    }
    ticks.push({ p: P(off * 0.7, -off * 0.7, base), text: '0', cls: 'tick' });
    // Light grids on the shadow walls: Re (or Im) lines along t, and lines at the t ticks.
    const wallXPts: number[] = [], wallYPts: number[] = [];
    for (let k = Math.ceil(-R / step); k * step <= R + 1e-9; k++) {
      const g = k * step;
      push(wallXPts, P(g, xWallIm, -S), P(g, xWallIm, S));
      push(wallYPts, P(yWallRe, g, -S), P(yWallRe, g, S));
    }
    for (const { t } of tTicks(tMin, tMax)) {
      push(wallXPts, P(-R, xWallIm, tw(t)), P(R, xWallIm, tw(t)));
      push(wallYPts, P(yWallRe, -R, tw(t)), P(yWallRe, R, tw(t)));
    }

    // t numbers on the t axis (through z = 0), each with a small cross-shaped tick. The one
    // at t = tMin is left out: that point is the origin of the complex plane, labelled 0.
    const tl = off * 0.35;
    for (const { t, text } of tTicks(tMin, tMax)) {
      const w = tw(t);
      if (w < -S + 1e-6) continue;
      ticks.push({ p: P(off, -off, w), text, cls: 'tick' });
      push(tickMarks, P(-tl, 0, w), P(tl, 0, w));
      push(tickMarks, P(0, -tl, w), P(0, tl, w));
    }
    ticks.push({ p: P(R * 1.16, 0, base), text: 'Re', cls: 'axis-name' });
    ticks.push({ p: P(0, R * 1.16, base), text: 'Im', cls: 'axis-name' });
    ticks.push({ p: P(0, 0, S * 1.2), text: 't', cls: 'axis-name' });

    // Axes: Re and Im in the plane, the t axis through z = 0.
    const axes: number[] = [];
    push(axes, P(-R, 0, base), P(R, 0, base));
    push(axes, P(0, -R, base), P(0, R, base));
    push(axes, P(0, 0, base), P(0, 0, S));
    axes.push(...tickMarks);

    return {
      minor: segs(minorPts), major: segs(majorPts), axes: pairs(axes),
      wallX: segs(wallXPts), wallY: segs(wallYPts),
      frame: new THREE.EdgesGeometry(new THREE.BoxGeometry(2 * S, 2 * S, 2 * S)),
      ticks, order,
    };
  }, [view, polar]);

  useEffect(() => () => {
    data.minor.dispose(); data.major.dispose(); data.frame.dispose();
    data.wallX.dispose(); data.wallY.dispose();
  }, [data]);

  return (
    <group>
      {grid && (
        <>
          <lineSegments geometry={data.minor}><lineBasicMaterial color={pal.gridMinor} /></lineSegments>
          <lineSegments geometry={data.major}><lineBasicMaterial color={pal.gridMajor} /></lineSegments>
          <lineSegments geometry={data.frame}><lineBasicMaterial color={pal.frame} /></lineSegments>
          {wallX && <lineSegments geometry={data.wallX}><lineBasicMaterial color={pal.gridMinor} /></lineSegments>}
          {wallY && <lineSegments geometry={data.wallY}><lineBasicMaterial color={pal.gridMinor} /></lineSegments>}
        </>
      )}
      {/* Thick (Line2), as in the other 3D views. */}
      <Line points={data.axes} segments color={pal.axis3d} lineWidth={3} />
      <Labels items={data.ticks} />
    </group>
  );
}
