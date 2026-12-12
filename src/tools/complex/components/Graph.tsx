import { CoordSwitch } from '../../../shared/plot2d/CoordSwitch';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { Canvas, useThree, type ThreeEvent } from '@react-three/fiber';
import { Line, OrbitControls } from '@react-three/drei';
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib';
import { ProjectionRig, ProjectionSlider } from '../../../shared/plot3d/Projection';
import { ViewSettingsButton } from '../../../shared/ViewSettings';
import { polarGrid } from '../../../shared/polarGrid';
import { GraphSettings } from './SettingsPanel';
import type Complex from 'complex.js';
import { PERSPECTIVE_DEFAULT, useStore, type Settings } from '../store';
import { useTheme } from '../../../shared/theme';
import { MODES, divergingCss, sequentialCss, type Mode } from '../modes';
import { SCENE, type ScenePalette } from '../theme';
import { buildSurface } from '../graph/buildSurface';
import { Labels, type LabelItem } from '../graph/Labels';
import { VectorPlot2D } from '../graph/VectorPlot2D';
import { DropPointsButton, useTracers } from '../../../shared/plot2d/tracers';
import { fmtOp, opLatex, opValue, type OpField, type OpItem } from '../graph/vectorOps';
import { OpPalette } from '../../../shared/plot2d/OpPalette';
import { plotName } from '../math/compile';
import { viewScale } from '../graph/View2D';
import { PlanePlot2D, type NumberItem } from '../graph/PlanePlot2D';
import { RealPlot2D, type GraphItem } from '../graph/RealPlot2D';
import { DomainPlot2D } from '../graph/DomainPlot2D';
import { ZWPlot2D, zwPaneAt, type ZWProbe } from '../graph/ZWPlot2D';
import { CURVE_S, ParametricScene, type CurveItem } from '../graph/Parametric3D';
import { fmtT, parseT } from '../../../shared/tvalue';
import { fmtComplex, fmtNum } from '../math/format';

// line: its position in the expression list (1-based), to say which one Domain mode shows.
export type PlotItem = { key: string; label: string; line: number; fn: (x: number, y: number) => Complex };
// world: marker position in the 3D scene (absent in the 2D vector view).
// t: set when probing a parametric curve (then w is z(t)).
// kind 'number': a complex number from the list (Plane mode); then w is that number.
type Probe = {
  label: string; x: number; y: number; w: Complex; t?: number; kind?: 'curve' | 'number' | 'graph';
  world?: [number, number, number];
};

// The plot box always has this size on screen (world units). Zooming changes the
// domain it shows (settings.range / maxHeight), not the camera distance.
// Height axis: [0, cap] for |w|, [-cap, cap] for signed modes (Re w, Im w).
const VIS_R = 3;
const VIS_H = 4.5;
const MIN_RANGE = 1e-3, MAX_RANGE = 1e4;
// The w plane of z → w holds images, which can be enormous (e^z, ζ on a long curve) or tiny.
export const W_MIN_RANGE = 1e-9, W_MAX_RANGE = 1e15;
/** Zoom by f within [lo, hi]. A view already outside (e.g. after "fit") may only move back
 *  towards the limits, never jump to them. */
function zoomRange(cur: number, f: number, lo: number, hi: number) {
  const next = cur * f;
  if (f > 1 && next > hi) return Math.max(cur, hi);
  if (f < 1 && next < lo) return Math.min(cur, lo);
  return next;
}

// Wheel and +/- buttons: scale the visible domain. With an anchor (2D view only),
// the point under the cursor stays put; otherwise the view centre does.
type Anchor = { x: number; y: number };
function useDomainZoom() {
  const pending = useRef(1);
  const anchor = useRef<Anchor | null>(null);
  const pane = useRef<'z' | 'w'>('z');
  const frame = useRef(0);
  return useCallback((factor: number, at?: Anchor, which: 'z' | 'w' = 'z') => {
    if (which !== pane.current) pending.current = 1;
    pane.current = which;
    pending.current *= factor;
    anchor.current = at ?? null;
    if (frame.current) return;
    frame.current = requestAnimationFrame(() => {
      frame.current = 0;
      const f = pending.current;
      pending.current = 1;
      const { settings, setSettings, mode } = useStore.getState();
      const a = anchor.current;
      if (pane.current === 'w') {
        // The w plane of z → w mode has its own view.
        const range = zoomRange(settings.wRange, f, W_MIN_RANGE, W_MAX_RANGE);
        const k = range / settings.wRange;
        return setSettings({
          wRange: range,
          ...(a && { wCenterX: a.x + (settings.wCenterX - a.x) * k, wCenterY: a.y + (settings.wCenterY - a.y) * k }),
        });
      }
      const range = zoomRange(settings.range, f, MIN_RANGE, MAX_RANGE);
      const k = range / settings.range;
      setSettings({
        range,
        // (Vector mode has its own colour scale switch, colorAuto: its zoom leaves the height alone.)
        maxHeight: settings.zoomHeight && MODES[mode].kind !== 'vector' ? settings.maxHeight * k : settings.maxHeight,
        ...(a && {
          centerX: a.x + (settings.centerX - a.x) * k,
          centerY: a.y + (settings.centerY - a.y) * k,
        }),
      });
    });
  }, []);
}

const NO_CURVES: CurveItem[] = []; // one array, so memos keyed on the curves don't rebuild

export function Graph({ plots, curves: allCurves, numbers, graphs, typedOps, opFields }: {
  plots: PlotItem[]; curves: CurveItem[]; numbers: NumberItem[]; graphs: GraphItem[]; typedOps: OpItem[]; opFields: OpField[];
}) {
  const settings = useStore((s) => s.settings);
  const modeKey = useStore((s) => s.mode);
  const mode = MODES[modeKey];
  // The Curves switch of the 2D modes: off hides the curves (and in z → w their images).
  const curves = mode.kind !== 'curve' && settings.curvesOff[modeKey] ? NO_CURVES : allCurves;
  const resetView = useStore((s) => s.resetView);
  const theme = useTheme((s) => s.theme);
  const pal = SCENE[theme];
  const [probe, setProbe] = useState<Probe | null>(null);
  // div(w) / curl(w): the first one shown (whose field exists) is a heat map under Vector mode's arrows.
  const heat = opFields.find((h) => h.fn) ?? null;
  const [heatScale, setHeatScale] = useState(1);
  // Vector mode's colour scale: picked from the view (the plot reports it), or the fixed setting.
  const autoColorMax = useStore((s) => s.autoColorMax);
  const colorMax = mode.kind === 'vector' && settings.colorAuto ? autoColorMax : settings.maxHeight;
  const zoom = useDomainZoom();
  const stageRef = useRef<HTMLElement>(null);
  const three = useRef<ThreeRefs | null>(null);

  useEffect(() => {
    const el = stageRef.current!;
    /** Zoom by factor towards screen point (clientX, clientY): the wheel, and a pinch. */
    const zoomAt = (factor: number, clientX: number, clientY: number) => {
      const { mode: m, settings: st } = useStore.getState();
      const k = MODES[m].kind;
      if (k === 'zw') {
        const { pane, at } = zwPaneAt(el, clientX, clientY, st);
        return zoom(factor, at, pane);
      }
      // 3D surfaces: towards the point of the surface (or of the plane) under the pointer.
      if (k === 'surface') return zoom(factor, anchor3D(three.current, el.getBoundingClientRect(), clientX, clientY, st, MODES[m]));
      if (k !== 'vector' && k !== 'plane' && k !== 'real' && k !== 'domain') return zoom(factor);
      // 2D: zoom towards the cursor (same view transform as VectorPlot2D).
      const r = el.getBoundingClientRect();
      const scale = viewScale(r.width, r.height, st.range);
      zoom(factor, {
        x: st.centerX + (clientX - r.left - r.width / 2) / scale,
        y: st.centerY - (clientY - r.top - r.height / 2) / scale,
      });
    };
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const dy = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY;
      zoomAt(Math.exp(Math.max(-100, Math.min(100, dy)) * 0.0015), e.clientX, e.clientY);
    };
    el.addEventListener('wheel', onWheel, { passive: false });

    // Touch: two fingers pinch to zoom about their midpoint, and moving them together pans the
    // 2D views (in the 3D surface modes, slides the surface). One finger is left to the views
    // (drag to move, or orbit in 3D; tap to probe).
    let pinch: { d: number; x: number; y: number } | null = null;
    const touchMid = (t: TouchList) => ({
      x: (t[0].clientX + t[1].clientX) / 2, y: (t[0].clientY + t[1].clientY) / 2,
      d: Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY),
    });
    const onTouchStart = (e: TouchEvent) => {
      if (e.touches.length === 2 && (e.target as HTMLElement).closest('canvas')) pinch = touchMid(e.touches);
    };
    const onTouchMove = (e: TouchEvent) => {
      if (!pinch || e.touches.length !== 2) return;
      e.preventDefault();
      const now = touchMid(e.touches);
      if (now.d > 10 && pinch.d > 10) zoomAt(pinch.d / now.d, now.x, now.y);
      const dx = now.x - pinch.x, dy = now.y - pinch.y;
      if (dx || dy) {
        const { mode: m, settings: st, setSettings } = useStore.getState();
        const k = MODES[m].kind;
        if (k === 'zw') {
          const { pane, scale } = zwPaneAt(el, now.x, now.y, st);
          if (pane === 'w') setSettings({ wCenterX: st.wCenterX - dx / scale, wCenterY: st.wCenterY + dy / scale });
          else setSettings({ centerX: st.centerX - dx / scale, centerY: st.centerY + dy / scale });
        } else if (k === 'vector' || k === 'plane' || k === 'real' || k === 'domain') {
          const r = el.getBoundingClientRect();
          const scale = viewScale(r.width, r.height, st.range);
          setSettings({ centerX: st.centerX - dx / scale, centerY: st.centerY + dy / scale });
        } else if (k === 'surface') {
          const a = planeAt(pinch.x, pinch.y), b = planeAt(now.x, now.y);
          if (a && b) {
            const sx = VIS_R / st.range;
            setSettings({ centerX: st.centerX + (a.x - b.x) / sx, centerY: st.centerY + (a.y - b.y) / sx });
          }
        }
      }
      pinch = now;
    };
    const onTouchEnd = (e: TouchEvent) => { if (e.touches.length < 2) pinch = null; };
    el.addEventListener('touchstart', onTouchStart, { passive: true });
    el.addEventListener('touchmove', onTouchMove, { passive: false });
    el.addEventListener('touchend', onTouchEnd);
    el.addEventListener('touchcancel', onTouchEnd);

    // 3D surface modes: a right drag (or shift + left drag) slides the surface through the box,
    // which stays where it is: the point of the complex plane grabbed stays under the pointer.
    // Captured before the orbit controls see it (they still rotate with a plain left drag).
    let slide: { id: number; p0: THREE.Vector3; c0: { x: number; y: number }; raf: number; next?: { x: number; y: number } } | null = null;
    const planeAt = (clientX: number, clientY: number) => {
      const t = three.current;
      if (!t) return null;
      const r = el.getBoundingClientRect();
      const rc = new THREE.Raycaster();
      rc.setFromCamera(new THREE.Vector2(((clientX - r.left) / r.width) * 2 - 1, -((clientY - r.top) / r.height) * 2 + 1), t.camera);
      return rc.ray.intersectPlane(new THREE.Plane(UP, 0), new THREE.Vector3());
    };
    const onDown = (e: PointerEvent) => {
      const { mode: m, settings: st } = useStore.getState();
      if (MODES[m].kind !== 'surface') return;
      if (!(e.button === 2 || (e.button === 0 && e.shiftKey))) return;
      if (!(e.target as HTMLElement).closest('canvas')) return;
      const p0 = planeAt(e.clientX, e.clientY);
      if (!p0) return;
      e.stopPropagation();
      e.preventDefault();
      el.setPointerCapture(e.pointerId);
      slide = { id: e.pointerId, p0, c0: { x: st.centerX, y: st.centerY }, raf: 0 };
      el.classList.add('sliding');
    };
    const onMove = (e: PointerEvent) => {
      if (!slide || e.pointerId !== slide.id) return;
      e.stopPropagation();
      const p = planeAt(e.clientX, e.clientY);
      if (!p) return;
      const sx = VIS_R / useStore.getState().settings.range;
      // Keep the move within a few box widths per drag, for rays close to the horizon.
      const lim = 4 * VIS_R;
      const dx = Math.max(-lim, Math.min(lim, slide.p0.x - p.x)), dy = Math.max(-lim, Math.min(lim, slide.p0.y - p.y));
      slide.next = { x: slide.c0.x + dx / sx, y: slide.c0.y + dy / sx };
      if (!slide.raf) {
        slide.raf = requestAnimationFrame(() => {
          if (!slide) return;
          slide.raf = 0;
          if (slide.next) useStore.getState().setSettings({ centerX: slide.next.x, centerY: slide.next.y });
        });
      }
    };
    const onUp = (e: PointerEvent) => {
      if (!slide || e.pointerId !== slide.id) return;
      e.stopPropagation();
      if (slide.raf) cancelAnimationFrame(slide.raf);
      if (slide.next) useStore.getState().setSettings({ centerX: slide.next.x, centerY: slide.next.y });
      slide = null;
      el.classList.remove('sliding');
    };
    // In the 3D modes the right button drags (slides the surface, or pans the curves' camera):
    // no browser menu on the canvas.
    const onMenu = (e: MouseEvent) => {
      const k = MODES[useStore.getState().mode].kind;
      // While a slide holds the pointer, the event's target is the stage itself rather than the canvas.
      if ((k === 'surface' || k === 'curve') && (e.target === el || (e.target as HTMLElement).closest('canvas'))) e.preventDefault();
    };
    el.addEventListener('contextmenu', onMenu);
    el.addEventListener('pointerdown', onDown, true);
    el.addEventListener('pointermove', onMove, true);
    el.addEventListener('pointerup', onUp, true);
    el.addEventListener('pointercancel', onUp, true);
    return () => {
      el.removeEventListener('wheel', onWheel);
      el.removeEventListener('touchstart', onTouchStart);
      el.removeEventListener('touchmove', onTouchMove);
      el.removeEventListener('touchend', onTouchEnd);
      el.removeEventListener('touchcancel', onTouchEnd);
      el.removeEventListener('contextmenu', onMenu);
      el.removeEventListener('pointerdown', onDown, true);
      el.removeEventListener('pointermove', onMove, true);
      el.removeEventListener('pointerup', onUp, true);
      el.removeEventListener('pointercancel', onUp, true);
    };
  }, [zoom]);

  const sx = VIS_R / settings.range;
  const box = boxOf(settings, mode);
  const curveMode = mode.kind === 'curve';
  const planeMode = mode.kind === 'plane';
  const realMode = mode.kind === 'real';
  const domainMode = mode.kind === 'domain';
  const zwMode = mode.kind === 'zw';
  const is2D = mode.kind === 'vector' || planeMode || realMode || domainMode || zwMode;
  const polar = is2D && !!settings.polar;
  const [zwProbe, setZwProbe] = useState<ZWProbe | null>(null);
  useEffect(() => setZwProbe(null), [zwMode]);
  const onRealProbe = useCallback(
    (p: { label: string; x: number; y: number } | null) =>
      setProbe(p && { ...p, w: { re: p.y, im: 0 } as Complex, kind: 'graph' }),
    []
  );
  const onCurveProbe = useCallback(
    (p: { label: string; t: number; w: Complex; world: [number, number, number] } | null) =>
      setProbe(p && { ...p, x: p.w.re, y: p.w.im }),
    []
  );

  return (
    <main className="stage" ref={stageRef}>
      {mode.kind === 'vector' ? (
        <VectorPlot2D plots={plots} graphs={graphs} curves={curves} numbers={numbers} typedOps={typedOps} heat={heat} onHeatScale={setHeatScale} settings={settings} probe={probe} onProbe={setProbe} />
      ) : domainMode ? (
        <DomainPlot2D plot={plots[0] ?? null} graphs={graphs} curves={curves} settings={settings} probe={probe} onProbe={setProbe} />
      ) : realMode ? (
        <RealPlot2D graphs={graphs} settings={settings} probe={probe} onProbe={onRealProbe} />
      ) : zwMode ? (
        <ZWPlot2D curves={curves} fns={plots} numbers={numbers} settings={settings} onProbe={setZwProbe} />
      ) : planeMode ? (
        <PlanePlot2D curves={curves} numbers={numbers} graphs={graphs} settings={settings} probe={probe} onProbe={setProbe} />
      ) : (
        <Canvas
          dpr={[1, 2]}
          camera={{ fov: 36, near: 0.05, far: 5000, position: [8, -10, 8] }}
          onCreated={({ gl }) => { gl.localClippingEnabled = true; }}
          onPointerMissed={() => setProbe(null)}
        >
          <color attach="background" args={[pal.bg]} />
          <hemisphereLight args={['#ffffff', pal.groundLight, 1.6]} position={[0, 0, 1]} />
          <directionalLight position={[4, -5, 9]} intensity={1.7} />
          <directionalLight position={[-5, 4, -3]} intensity={0.5} />
          {curveMode ? (
            <ParametricScene curves={curves} settings={settings} pal={pal} onProbe={onCurveProbe} />
          ) : (
            /* Data coordinates inside, scaled so the box has a fixed size on screen. */
            <group scale={[sx, sx, box.sz]} position={[-settings.centerX * sx, -settings.centerY * sx, 0]}>
              <Axes settings={settings} mode={mode} pal={pal} />
              {plots.map((p) => (
                <Surface key={p.key} plot={p} settings={settings} mode={mode} box={box} onProbe={setProbe} />
              ))}
            </group>
          )}
          {probe?.world && (
            <mesh position={probe.world}>
              <sphereGeometry args={[0.04, 16, 12]} />
              <meshBasicMaterial color={pal.marker} />
            </mesh>
          )}
          {/* Surfaces slide through the box instead (right drag, see above); curves keep the camera pan. */}
          <OrbitControls makeDefault enableDamping dampingFactor={0.12} enableZoom={false} enablePan={curveMode} />
          <ThreeHandle into={three} />
          <ProjectionRig t={settings.perspective} />
          {curveMode ? (
            // (t, x, y): look more from the side so t runs left to right across the screen.
            <CameraRig
              targetZ={0}
              radius={Math.sqrt(3) * CURVE_S}
              dir={settings.paramOrder === 'txy' ? [0.8, -1.45, 0.85] : [1.1, -1.35, 0.9]}
            />
          ) : (
            <CameraRig
              targetZ={box.worldBottom + VIS_H * 0.4}
              radius={Math.sqrt(2 * VIS_R * VIS_R + (VIS_H / 2) * (VIS_H / 2))}
            />
          )}
        </Canvas>
      )}

      <div className="view-tools">
        <ViewSettingsButton><GraphSettings /></ViewSettingsButton>
        <span className="view-settings-divider" aria-hidden="true" />
        <button title="Zoom in" onClick={() => zoom(0.8)}>
          <Icon d="M12 5v14M5 12h14" />
        </button>
        <button title="Zoom out" onClick={() => zoom(1.25)}>
          <Icon d="M5 12h14" />
        </button>
        <button title="Reset view and domain" onClick={resetView}>
          <Icon d="M3 12a9 9 0 1 0 3-6.7M3 4v5h5" />
        </button>
        <CoordSwitch polar={!!settings.polar} onChange={(polar) => useStore.getState().setSettings({ polar })} />
      </div>

      {curveMode || planeMode || zwMode ? <ParamBar variant={zwMode ? 'zw' : planeMode ? 'plane' : 'curve'} /> : <div className="badge-row"><div className="domain-badge">
        {realMode
          ? `centre (${fmtNum(settings.centerX)}, ${fmtNum(settings.centerY)}) · ±${fmtNum(settings.range)}`
          : mode.kind === 'vector' || domainMode
          ? `centre ${fmtComplex({ re: settings.centerX, im: settings.centerY } as Complex)} · ±${fmtNum(settings.range)}`
          : `centre ${fmtComplex({ re: settings.centerX, im: settings.centerY } as Complex)} · ±${fmtNum(settings.range)}`}
        {!realMode && <>&nbsp;·&nbsp;{' '}</>}
        {realMode ? null : domainMode
          ? (plots.length ? `line ${plots[0].line}${plots.length > 1 ? ' (the first visible surface)' : ''}` : 'no surface to show')
          : mode.kind === 'vector'
          ? `colour |w| 0–${fmtNum(colorMax)}${settings.polya ? ' · Pólya field' : ''}${settings.vectorStyle !== 'arrows' && plots.length > 1 ? ` · ${settings.vectorStyle === 'flow' ? 'flow' : 'lines'} of line ${plots[0].line}` : ''}`
          : `${mode.signed ? `|${mode.heightLabel}|` : mode.heightLabel} ≤ ${fmtNum(settings.maxHeight)}`}
      </div>{mode.kind === 'vector' && <><VectorStyleSwitch /><OperatorPalette ops={typedOps} of={plotName(plots[0]?.label ?? 'w')} /></>}{(domainMode || mode.kind === 'vector') && <><CurvesButton /><DrawButton /></>}{mode.kind === 'vector' && <DropPointsButton className="draw-btn drop-btn" label="Drop points" onOn={() => useStore.getState().setDrawing(false)} />}{mode.kind === 'surface' && <ProjectionSlider value={settings.perspective} defaultValue={PERSPECTIVE_DEFAULT} onChange={(perspective) => useStore.getState().setSettings({ perspective })} />}</div>}

      <div className="legend">
        {curveMode || planeMode || realMode || zwMode ? (
          null
        ) : mode.kind === 'vector' && heat ? (
          <div className="legend-bar">
            <div className="bar" style={{ background: divergingCss() }} />
            <div className="bar-ticks"><span>−{fmtNum(heatScale)}</span><span>0</span><span>{fmtNum(heatScale)}</span></div>
          </div>
        ) : mode.colorKind === 'cyclic' ? (
          <div className="legend-wheel" />
        ) : (
          <div className="legend-bar">
            <div className="bar" style={{ background: mode.colorKind === 'diverging' ? divergingCss() : sequentialCss(theme) }} />
            <div className="bar-ticks">
              {mode.colorKind === 'diverging' && <span>−{fmtNum(settings.maxHeight)}</span>}
              <span>0</span>
              <span>{fmtNum(colorMax)}</span>
            </div>
          </div>
        )}
        <div className="legend-text">
          {domainMode ? (
            <>
              <div><span className="k">hue</span> arg w</div>
              <div><span className="k">light</span> |w|: 0 black, 1 full, ∞ white</div>
            </>
          ) : realMode ? (
            <>
              <div><span className="k">graphs</span> y = f(x), x = f(y)</div>
              <div><span className="k">drawn</span> where y is real</div>
            </>
          ) : zwMode ? (
            <>
              <div><span className="k"><span className="wide">left</span><span className="narrow">top</span></span> curves C, C₁, … and numbers</div>
              <div><span className="k"><span className="wide">right</span><span className="narrow">bottom</span></span> their images f(C₁), same colour</div>
            </>
          ) : planeMode ? (
            <>
              <div><span className="k">default t</span> {fmtT(settings.tMin)} → {fmtT(settings.tMax)}</div>
              <div><span className="k">numbers</span> {settings.numberStyle === 'vector' ? 'vectors from 0' : 'points'}</div>
            </>
          ) : curveMode ? (
            <>
              {settings.paramOrder === 'txy' ? (
                <>
                  <div><span className="k">across</span> t</div>
                  <div><span className="k">plane</span> Re z, Im z (upright)</div>
                </>
              ) : (
                <>
                  <div><span className="k">floor</span> Re z, Im z</div>
                  <div><span className="k">up</span> t</div>
                </>
              )}
            </>
          ) : mode.kind === 'vector' ? (
            <>
              <div><span className="k">{settings.vectorStyle === 'flow' ? 'flow' : settings.vectorStyle === 'streams' ? 'lines' : 'arrow'}</span> {settings.polya ? 'conj w' : 'w'}</div>
              <div><span className="k">colour</span> {heat ? heat.label : '|w|'}</div>
            </>
          ) : (
            <>
              <div><span className="k">height</span> {mode.heightLabel}</div>
              <div><span className="k">hue</span> {mode.colorLabel}</div>
            </>
          )}
        </div>
      </div>

      <div className={`probe ${(zwMode ? zwProbe : probe) ? '' : 'idle'}`}>
        {zwMode ? (zwProbe ? (
          <>
            <div className="probe-title">{zwProbe.label}{zwProbe.wLabel && ` → ${zwProbe.wLabel}`}</div>
            {zwProbe.t !== undefined && <ProbeRow k="t" v={fmtT(zwProbe.t)} />}
            <ProbeRow k="z" v={fmtComplex(zwProbe.z)} />
            {polar && <PolarRows x={zwProbe.z.re} y={zwProbe.z.im} r="|z|" theta="arg z" />}
            {zwProbe.w && <ProbeRow k="w" v={fmtComplex(zwProbe.w)} />}
            {zwProbe.w && <ProbeRow k="|w|" v={fmtNum(Math.hypot(zwProbe.w.re, zwProbe.w.im))} />}
            {zwProbe.w && polar && <ProbeRow k="arg w" v={fmtArg(zwProbe.w.re, zwProbe.w.im)} />}
          </>
        ) : (
          <span>Hover a curve, its image or a number to probe it</span>
        )) : probe?.t !== undefined ? (
          <>
            <div className="probe-title">{probe.label}</div>
            <ProbeRow k="t" v={fmtT(probe.t)} />
            <ProbeRow k="z" v={fmtComplex(probe.w)} />
            <ProbeRow k="|z|" v={fmtNum(Math.hypot(probe.w.re, probe.w.im))} />
            <ProbeRow k="arg z" v={fmtArg(probe.w.re, probe.w.im)} />
          </>
        ) : probe?.kind === 'graph' ? (
          <>
            <div className="probe-title">{probe.label}</div>
            <ProbeRow k="x" v={fmtNum(probe.x)} />
            <ProbeRow k="y" v={fmtNum(probe.y)} />
            {polar && <PolarRows x={probe.x} y={probe.y} r="r" theta="θ" />}
          </>
        ) : probe?.kind === 'number' ? (
          <>
            <div className="probe-title">{probe.label}</div>
            <ProbeRow k="z" v={fmtComplex(probe.w)} />
            <ProbeRow k="|z|" v={fmtNum(Math.hypot(probe.w.re, probe.w.im))} />
            <ProbeRow k="arg z" v={fmtArg(probe.w.re, probe.w.im)} />
          </>
        ) : probe ? (
          <>
            <div className="probe-title">{probe.label}</div>
            <ProbeRow k="z" v={fmtComplex({ re: probe.x, im: probe.y } as Complex)} />
            {polar && <PolarRows x={probe.x} y={probe.y} r="|z|" theta="arg z" />}
            <ProbeRow k="w" v={fmtComplex(probe.w)} />
            <ProbeRow k="|w|" v={fmtNum(Math.hypot(probe.w.re, probe.w.im))} />
            <ProbeRow k="arg w" v={fmtArg(probe.w.re, probe.w.im)} />
            {mode.kind === 'vector' && heat?.fn && (
              <ProbeRow k={heat.label} v={fmtOp(opValue(heat.op, heat.fn, settings.polya, probe.x, probe.y, settings.range))} />
            )}
          </>
        ) : (
          <span>
            {mode.kind === 'vector' || domainMode ? 'Hover the plane to probe it'
              : realMode ? 'Hover a graph to probe it'
              : planeMode ? 'Hover a curve or a number to probe it'
              : curveMode ? 'Hover a curve to probe it' : 'Hover a surface to probe it'}
          </span>
        )}
      </div>
    </main>
  );
}


// Parametric and Plane modes: the t interval, plus which way the axes go (Parametric)
// or how numbers are drawn (Plane).
/** Vector mode: arrows on a lattice, or a flow of particles along the field. */
function VectorStyleSwitch() {
  const style = useStore((st) => st.settings.vectorStyle);
  const set = useStore((st) => st.setSettings);
  return (
    <div className="seg seg-float" role="radiogroup" aria-label="Vector field as">
      {([['arrows', 'Arrows', 'Arrows on a grid: direction arg w, colour |w|'],
        ['flow', 'Flow', 'Particles flowing along the field, faster and brighter where |w| is larger (with the Pólya field: the flow of an ideal fluid)'],
        ['streams', 'Streamlines', 'Evenly spaced field lines with arrows, coloured by |w|']] as const).map(([k, text, title]) => (
        <button key={k} role="radio" aria-checked={style === k} className={style === k ? 'on' : ''} title={title} onClick={() => set({ vectorStyle: k })}>
          {text}
        </button>
      ))}
    </div>
  );
}

/** Vector mode: the ∇·F and ∇×F chips (shared/plot2d/OpPalette.tsx), adding lines div(w)(p) /
 *  curl(w)(p), `of` the field shown (w). */
function OperatorPalette({ ops, of }: { ops: OpItem[]; of: string }) {
  return (
    <OpPalette
      count={ops.length}
      canvas=".stage canvas.plot2d"
      view={() => useStore.getState().settings}
      field={of}
      onAdd={(kind, x, y, scale) => useStore.getState().addLine(opLatex(`\\left(\\nabla${kind === 'div' ? '\\cdot' : '\\times'} ${of}\\right)`, x, y, scale))}
      onClear={() => { for (const o of ops) useStore.getState().remove(o.line.key); }}
    />
  );
}

/** Curves on/off in the current 2D mode (Plane, z → w, Domain, Vector); on by default. */
function CurvesButton() {
  const modeKey = useStore((st) => st.mode);
  const off = useStore((st) => !!st.settings.curvesOff[modeKey]);
  const set = useStore((st) => st.setSettings);
  return (
    <button
      className={`draw-btn curves-btn ${off ? '' : 'on'}`}
      aria-pressed={!off}
      title={off ? 'Curves are hidden in this mode: show them' : 'Hide the curves in this mode'}
      onClick={() => set({ curvesOff: { ...useStore.getState().settings.curvesOff, [modeKey]: !off } })}
    >
      <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M3 17c3-9 6-9 9 0s6 9 9 0" />{off && <path d="M4 4l16 16" />}
      </svg>
      Curves
    </button>
  );
}

/** Draw mode on/off (Plane, z → w, Domain and Vector modes): a drag on the z plane draws a curve. */
function DrawButton() {
  const drawing = useStore((st) => st.drawing);
  const setDrawing = useStore((st) => st.setDrawing);
  // Escape leaves draw mode (unless typing in a field, where Escape means something else).
  useEffect(() => {
    if (!drawing) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !(e.target as HTMLElement).closest?.('math-field, input')) setDrawing(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [drawing, setDrawing]);
  return (
    <button
      className={`draw-btn ${drawing ? 'on' : ''}`}
      aria-pressed={drawing}
      title={drawing
        ? 'Drawing: drag on the z plane to draw a curve; it becomes z = Σ cₖ e^{ikt} when you let go (Esc to stop)'
        : 'Draw a curve on the z plane with the mouse; it is turned into a parametric curve z(t)'}
      onClick={() => { setDrawing(!drawing); if (!drawing) useTracers.getState().setDropping(false); }}
    >
      <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M12 20h9" /><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z" />
      </svg>
      Draw
    </button>
  );
}

function ParamBar({ variant }: { variant: 'curve' | 'plane' | 'zw' }) {
  const plane = variant !== 'curve';
  const s = useStore((st) => st.settings);
  const set = useStore((st) => st.setSettings);
  const commit = (which: 'tMin' | 'tMax') => (e: React.FocusEvent<HTMLInputElement>) => {
    const v = parseT(e.target.value);
    const tMin = which === 'tMin' ? v : s.tMin, tMax = which === 'tMax' ? v : s.tMax;
    if (v !== null && tMin! < tMax!) set({ [which]: v });
    else e.target.value = fmtT(s[which]);
  };
  const enter = (e: React.KeyboardEvent<HTMLInputElement>) => e.key === 'Enter' && e.currentTarget.blur();
  return (
    <div className="param-bar">
      <label className="t-range" title={plane
          ? 'Default interval for curves without their own (set one under a curve in the list)'
          : 'The t axis; also the default interval for curves without their own'}>
        <span className="t-name">t</span>
        <input key={`a${s.tMin}`} defaultValue={fmtT(s.tMin)} onBlur={commit('tMin')} onKeyDown={enter} aria-label="t from" />
        <span className="t-dash">to</span>
        <input key={`b${s.tMax}`} defaultValue={fmtT(s.tMax)} onBlur={commit('tMax')} onKeyDown={enter} aria-label="t to" />
      </label>
      {plane ? (
        <div className="seg" role="radiogroup" aria-label="Numbers as">
          {([['point', 'Points'], ['vector', 'Vectors']] as const).map(([k, text]) => (
            <button
              key={k}
              role="radio"
              aria-checked={s.numberStyle === k}
              className={s.numberStyle === k ? 'on' : ''}
              title={k === 'point' ? 'Draw the numbers of the list as points' : 'Draw the numbers of the list as arrows from 0'}
              onClick={() => set({ numberStyle: k })}
            >
              {text}
            </button>
          ))}
        </div>
      ) : <div className="seg" role="radiogroup" aria-label="Axes">
        {([['txy', '(t, x, y)'], ['xyt', '(x, y, t)']] as const).map(([k, text]) => (
          <button
            key={k}
            role="radio"
            aria-checked={s.paramOrder === k}
            className={s.paramOrder === k ? 'on' : ''}
            title={k === 'txy' ? 'Plot (t, x(t), y(t)): t runs across' : 'Plot (x(t), y(t), t): t goes up'}
            onClick={() => set({ paramOrder: k })}
          >
            {text}
          </button>
        ))}
      </div>}
      {plane && <><CurvesButton /><DrawButton /></>}
      <span className="param-range">
        {variant === 'zw' ? null
          : plane ? `centre ${fmtComplex({ re: s.centerX, im: s.centerY } as Complex)} · ±${fmtNum(s.range)}` : `|Re|, |Im| ≤ ${fmtNum(s.range)}`}
      </span>
      {!plane && <ProjectionSlider className="flat" value={s.perspective} defaultValue={PERSPECTIVE_DEFAULT} onChange={(perspective) => set({ perspective })} />}
    </div>
  );
}

/** An angle as a multiple of π, in (−π, π]. */
const fmtArg = (x: number, y: number) => `${fmtNum(Math.atan2(y, x) / Math.PI)}π`;

/** The polar grid's readouts of a point (x, y): its distance from 0 and its angle. */
function PolarRows({ x, y, r, theta }: { x: number; y: number; r: string; theta: string }) {
  return (
    <>
      <ProbeRow k={r} v={fmtNum(Math.hypot(x, y))} />
      <ProbeRow k={theta} v={fmtArg(x, y)} />
    </>
  );
}

function ProbeRow({ k, v }: { k: string; v: string }) {
  return (
    <div className="probe-row">
      <span className="k">{k}</span>
      <span className="v">{v}</span>
    </div>
  );
}

const Icon = ({ d }: { d: string }) => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d={d} />
  </svg>
);

// ---------- scene pieces ----------

type Box = { sz: number; zMin: number; worldBottom: number; worldTop: number };

function boxOf(settings: Settings, mode: Mode): Box {
  const H = settings.maxHeight;
  const zMin = mode.signed ? -H : 0;
  const sz = VIS_H / (H - zMin);
  return { sz, zMin, worldBottom: zMin * sz, worldTop: H * sz };
}

function Surface({ plot, settings, mode, box, onProbe }: {
  plot: PlotItem; settings: Settings; mode: Mode; box: Box; onProbe: (p: Probe | null) => void;
}) {
  const geo = useMemo(() => buildSurface(plot.fn, settings, mode), [plot.fn, settings, mode]);
  useEffect(() => () => geo.dispose(), [geo]);
  // Clipping planes live in world space: keep worldBottom <= z <= worldTop.
  const clip = useMemo(
    () => [
      new THREE.Plane(new THREE.Vector3(0, 0, -1), box.worldTop),
      new THREE.Plane(new THREE.Vector3(0, 0, 1), -box.worldBottom + 1e-4),
    ],
    [box.worldTop, box.worldBottom]
  );

  const onMove = (e: ThreeEvent<PointerEvent>) => {
    if (e.point.z > box.worldTop + 1e-6 || e.point.z < box.worldBottom - 1e-6) return; // clipped away
    e.stopPropagation();
    const p = e.object.worldToLocal(e.point.clone());
    const w = plot.fn(p.x, p.y);
    const v = mode.sample(w);
    if (!v.ok) return;
    const k = VIS_R / settings.range;
    const h = Math.max(box.zMin, Math.min(v.height, settings.maxHeight)) * box.sz;
    onProbe({ label: plot.label, x: p.x, y: p.y, w, world: [(p.x - settings.centerX) * k, (p.y - settings.centerY) * k, h] });
  };

  return (
    <group>
      <mesh geometry={geo} userData={{ surface: true }} onPointerMove={onMove} onPointerOut={() => onProbe(null)}>
        {/* See-through: half opaque, and not hiding what is drawn after it (depthWrite off), so the
            far side of the surface, other surfaces and the grid show through. Keyed: a material
            can't switch to transparent in place. */}
        <meshPhongMaterial
          key={settings.seeThrough ? 'see-through' : 'opaque'}
          vertexColors side={THREE.DoubleSide} shininess={40} specular="#2a2a2a" clippingPlanes={clip}
          transparent={settings.seeThrough} opacity={settings.seeThrough ? 0.5 : 1} depthWrite={!settings.seeThrough}
        />
      </mesh>
    </group>
  );
}

function niceStep(range: number) {
  const raw = range / 3;
  const mag = Math.pow(10, Math.floor(Math.log10(raw)));
  const n = raw / mag;
  const m = n < 1.5 ? 1 : n < 3.5 ? 2 : n < 7.5 ? 5 : 10;
  return { step: m * mag, minor: (m * mag) / (m === 2 ? 4 : 5) };
}
const tidy = (t: number) => +t.toFixed(10);

/** Flat x, y, z, … as points for drei's Line (segments: each two a piece). */
function pairs(flat: number[]): [number, number, number][] {
  const out: [number, number, number][] = [];
  for (let i = 0; i + 2 < flat.length; i += 3) out.push([flat[i], flat[i + 1], flat[i + 2]]);
  return out;
}

function lines(points: number[]) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
  return g;
}

function Axes({ settings, mode, pal }: { settings: Settings; mode: Mode; pal: ScenePalette }) {
  const { range: R, maxHeight: H, grid, centerX: cx, centerY: cy } = settings;
  const polar = !!settings.polar;
  const signed = mode.signed;
  // The complex plane (grid, Re/Im axes, their numbers) is always at height 0; in signed
  // modes the box extends below it down to zMin = −cap. The box covers centre ± R; the Re and
  // Im axes run through 0, or along the nearest side of the box when 0 is outside it.
  const z0 = 0;
  const zMin = signed ? -H : 0;

  const data = useMemo(() => {
    const x0 = cx - R, x1 = cx + R, y0 = cy - R, y1 = cy + R;
    const ax = Math.max(x0, Math.min(x1, 0)), ay = Math.max(y0, Math.min(y1, 0));
    const origin = ax === 0 && ay === 0;
    const { step, minor } = niceStep(R);
    const isMajor = (t: number) => Math.abs(t / step - Math.round(t / step)) < 1e-6;
    const minorPts: number[] = [], majorPts: number[] = [];
    const ticks: LabelItem[] = [];
    if (polar) {
      // Circles around 0 and rays, with θ near the box's edge.
      const pg = polarGrid({ u0: x0, u1: x1, v0: y0, v1: y1 }, 0, 0, step, minor);
      for (const [from, to] of [[pg.minor, minorPts], [pg.major, majorPts]] as const) {
        for (let i = 0; i < from.length; i += 4) to.push(from[i], from[i + 1], z0, from[i + 2], from[i + 3], z0);
      }
      for (const l of pg.labels) ticks.push({ p: [l.u, l.v, z0], text: l.text, cls: 'theta-label' });
    } else {
      for (let k = Math.ceil(x0 / minor); k * minor <= x1 + 1e-9 * R; k++) {
        const t = k * minor;
        (isMajor(t) ? majorPts : minorPts).push(t, y0, z0, t, y1, z0);
      }
      for (let k = Math.ceil(y0 / minor); k * minor <= y1 + 1e-9 * R; k++) {
        const t = k * minor;
        (isMajor(t) ? majorPts : minorPts).push(x0, t, z0, x1, t, z0);
      }
    }
    const off = R * 0.06;
    // Numbers sit on the Re and Im axes (on the side facing the default camera), each with
    // a short tick mark across the axis.
    const tickMarks: number[] = [];
    const tl = off * 0.35;
    for (let k = Math.ceil(x0 / step); k * step <= x1 + 1e-9 * R; k++) {
      const t = tidy(k * step);
      if (t === 0 && origin) continue;
      ticks.push({ p: [t, ay - off, z0], text: fmtNum(t), cls: 'tick' });
      tickMarks.push(t, ay - tl, z0, t, ay + tl, z0);
    }
    for (let k = Math.ceil(y0 / step); k * step <= y1 + 1e-9 * R; k++) {
      const t = tidy(k * step);
      if (t === 0 && origin) continue;
      ticks.push({ p: [ax + off, t, z0], text: t === 1 ? 'i' : t === -1 ? '−i' : t === 0 ? '0' : `${fmtNum(t)}i`, cls: 'tick' });
      tickMarks.push(ax - tl, t, z0, ax + tl, t, z0);
    }
    if (origin) ticks.push({ p: [off * 0.7, -off * 0.7, z0], text: '0', cls: 'tick' });
    const zs = niceStep((H - zMin) / 1.2).step;
    for (let k = Math.ceil(zMin / zs); k * zs <= H + 1e-9; k++) {
      ticks.push({ p: [x0 - off, y0 - off, tidy(k * zs)], text: fmtNum(tidy(k * zs)), cls: 'tick' });
    }
    ticks.push({ p: [x1 + R * 0.14, ay, z0], text: 'Re', cls: 'axis-name' });
    ticks.push({ p: [ax, y1 + R * 0.14, z0], text: 'Im', cls: 'axis-name' });
    ticks.push({ p: [ax, ay, H * 1.08], text: mode.heightLabel, cls: 'axis-name' });
    return {
      minor: lines(minorPts),
      major: lines(majorPts),
      frame: new THREE.EdgesGeometry(new THREE.BoxGeometry(2 * R, 2 * R, H - zMin)),
      axes: pairs([x0, ay, z0, x1, ay, z0, ax, y0, z0, ax, y1, z0, ax, ay, zMin, ax, ay, H, ...tickMarks]),
      riser: lines([x0, y0, zMin, x0, y0, H]),
      ticks,
    };
  }, [R, H, cx, cy, z0, zMin, mode.heightLabel, polar]);

  useEffect(() => () => {
    data.minor.dispose(); data.major.dispose(); data.frame.dispose(); data.riser.dispose();
  }, [data]);

  return (
    <group>
      {grid && (
        <>
          <lineSegments geometry={data.minor}><lineBasicMaterial color={pal.gridMinor} /></lineSegments>
          <lineSegments geometry={data.major}><lineBasicMaterial color={pal.gridMajor} /></lineSegments>
          <lineSegments geometry={data.frame} position={[cx, cy, (H + zMin) / 2]}><lineBasicMaterial color={pal.frame} /></lineSegments>
        </>
      )}
      {/* Thick (Line2), as in the vector field tool; the surfaces still hide what is behind them. */}
      <Line points={data.axes} segments color={pal.axis3d} lineWidth={3} />
      <lineSegments geometry={data.riser}><lineBasicMaterial color={pal.riser} /></lineSegments>
      <Labels items={data.ticks} />
    </group>
  );
}

type ThreeRefs = { camera: THREE.Camera; scene: THREE.Scene };

/** Hands the camera and scene to code outside the canvas (the wheel listener). */
function ThreeHandle({ into }: { into: React.MutableRefObject<ThreeRefs | null> }) {
  const camera = useThree((s) => s.camera);
  const scene = useThree((s) => s.scene);
  useEffect(() => { into.current = { camera, scene }; return () => { into.current = null; }; }, [camera, scene, into]);
  return null;
}

const UP = new THREE.Vector3(0, 0, 1);
/** The data point (Re z, Im z) under the pointer in a 3D surface mode: where the ray from the
 *  camera meets a visible part of a surface, else the complex plane (height 0). Kept inside the
 *  view square, so a ray towards the horizon doesn't throw the view far away. */
function anchor3D(t: ThreeRefs | null, r: DOMRect, clientX: number, clientY: number, st: Settings, mode: Mode): Anchor | undefined {
  if (!t) return undefined;
  const ndc = new THREE.Vector2(((clientX - r.left) / r.width) * 2 - 1, -((clientY - r.top) / r.height) * 2 + 1);
  const rc = new THREE.Raycaster();
  rc.setFromCamera(ndc, t.camera);
  const box = boxOf(st, mode);
  const meshes: THREE.Object3D[] = [];
  t.scene.traverse((o) => { if (o.userData.surface && o.visible) meshes.push(o); });
  const hit = rc.intersectObjects(meshes, false)
    .find((h) => h.point.z <= box.worldTop + 1e-6 && h.point.z >= box.worldBottom - 1e-6);
  const p = hit?.point ?? rc.ray.intersectPlane(new THREE.Plane(UP, 0), new THREE.Vector3());
  if (!p) return undefined;
  const sx = VIS_R / st.range;
  const clamp = (v: number) => Math.max(-VIS_R, Math.min(VIS_R, v));
  return { x: st.centerX + clamp(p.x) / sx, y: st.centerY + clamp(p.y) / sx };
}

function CameraRig({ targetZ, radius, dir: d = [1.1, -1.35, 0.9] }: {
  targetZ: number; radius: number; dir?: [number, number, number];
}) {
  const [dx, dy, dz] = d;
  const nonce = useStore((s) => s.viewNonce);
  const camera = useThree((s) => s.camera) as THREE.PerspectiveCamera;
  const controls = useThree((s) => s.controls) as OrbitControlsImpl | null;

  useEffect(() => {
    if (!controls) return;
    const fov = (Math.min(camera.fov, camera.fov * camera.aspect) * Math.PI) / 180;
    const dist = (radius / Math.sin(fov / 2)) * 1.08;
    const dir = new THREE.Vector3(dx, dy, dz).normalize();
    controls.target.set(0, 0, targetZ);
    camera.position.copy(controls.target).addScaledVector(dir, dist);
    controls.update();
  }, [controls, camera, nonce, targetZ, radius, dx, dy, dz]);

  return null;
}
