import { CoordSwitch } from '../../shared/plot2d/CoordSwitch';
import { PERSPECTIVE_DEFAULT, useStore } from './store';
import { ProjectionSlider } from '../../shared/plot3d/Projection';
import { OpPalette } from '../../shared/plot2d/OpPalette';
import { probeLatex } from './math/drag';
import { prettyName } from './math/compile';
import type { FieldItem, ProbeItem } from './App';
import { clamp3d } from './Plot3D';
import { DropPointsButton } from '../../shared/plot2d/tracers';
import { DrawButton } from '../../shared/plot2d/DrawButton';
import { useEffect } from 'react';
import { ViewSettingsButton } from '../../shared/ViewSettings';
import { GraphSettings } from './SettingsPanel';

/** The bar over the plot: how the field is drawn, and the view buttons. */
export function Controls({ fields, vectors, probes }: { fields: FieldItem[]; vectors: boolean; probes: ProbeItem[] }) {
  const s = useStore((st) => st.settings);
  const set = useStore((st) => st.setSettings);
  const reset = useStore((st) => st.resetView);
  const is2d = s.view === '2d';
  const slice = is2d && fields.some((f) => f.dim === 3);
  const drawing = useStore((st) => st.drawing);
  const setDrawing = useStore((st) => st.setDrawing);
  // Drawing is on the plane of the 2D view: leaving it ends draw mode.
  useEffect(() => { if (!is2d) setDrawing(false); }, [is2d, setDrawing]);
  const zoom = (k: number) => (is2d ? set({ range: s.range * k }) : set({ range3d: clamp3d(s.range3d * k) }));

  return (
    <>
      <div className="vf-toolbar">
        {is2d ? (
          <div className="vf-seg" role="radiogroup" aria-label="Draw the field as">
            {([['arrows', 'Arrows'], ['streams', 'Streamlines'], ['flow', 'Flow']] as const).map(([k, t]) => (
              <button key={k} role="radio" aria-checked={s.style2d === k} className={s.style2d === k ? 'on' : ''} onClick={() => set({ style2d: k })}>{t}</button>
            ))}
          </div>
        ) : (
          <div className="vf-seg" role="radiogroup" aria-label="Draw the field as">
            {([['arrows', 'Arrows'], ['flow', 'Flow']] as const).map(([k, t]) => (
              <button key={k} role="radio" aria-checked={s.style3d === k} className={s.style3d === k ? 'on' : ''} onClick={() => set({ style3d: k })}>{t}</button>
            ))}
          </div>
        )}
        {(is2d ? s.style2d === 'arrows' : s.style3d === 'arrows') && (
          <button
            className={`vf-chip ${s.scaled ? 'on' : ''}`}
            aria-pressed={s.scaled}
            title={s.scaled ? 'Arrow length grows with |F|: make them all the same length' : 'All arrows have the same length: make their length grow with |F|'}
            onClick={() => set({ scaled: !s.scaled })}
          >
            length ∝ |F|
          </button>
        )}
        <label className="vf-chip vf-range" title={is2d ? 'How many arrows (or streamlines, or particles)' : 'Arrows per edge of the box (or how many particles)'}>
          density
          <input
            type="range"
            min={is2d ? 8 : 3} max={is2d ? 80 : 28} step={1}
            value={is2d ? s.density2d : s.density3d}
            onChange={(e) => set(is2d ? { density2d: +e.target.value } : { density3d: +e.target.value })}
          />
        </label>
        {!is2d && <ProjectionSlider value={s.perspective} defaultValue={PERSPECTIVE_DEFAULT} onChange={(perspective) => set({ perspective })} />}
        {vectors && (
          <div className="vf-seg" role="radiogroup" aria-label="Draw constant vectors as">
            {([['arrow', 'Vectors', 'Constant vectors as arrows from the origin'], ['point', 'Points', 'Constant vectors as the points at their tips']] as const).map(([k, t, tip]) => (
              <button key={k} role="radio" title={tip} aria-checked={s.vectorStyle === k} className={s.vectorStyle === k ? 'on' : ''} onClick={() => set({ vectorStyle: k })}>{t}</button>
            ))}
          </div>
        )}
        {is2d && <DropPointsButton className="vf-chip vf-drop" onOn={() => setDrawing(false)} />}
        {is2d && (
          <DrawButton
            drawing={drawing} setDrawing={setDrawing} className="vf-chip vf-draw" label="draw"
            title={{
              on: 'Drawing: drag on the plane to draw a curve; it becomes (x(t), y(t)) when you let go (click here or Esc to stop)',
              off: 'Draw a curve on the plane with the mouse; it is turned into a parametric curve (x(t), y(t))',
            }}
          />
        )}
        {is2d && fields[0] && (
          <OpPalette
            count={probes.length}
            canvas=".vf-plot canvas.plot2d"
            view={() => useStore.getState().settings}
            field={prettyName(fields[0].name)}
            onAdd={(kind, x, y, scale) => {
              // div(F)(x, y) of the first field shown; a 3D field's on the plane z = zSlice.
              const f = fields[0], z = f.dim === 3 ? useStore.getState().settings.zSlice : null;
              const name = f.name.replace(/_(\w+)$/, '_{$1}');
              useStore.getState().addLine(probeLatex(`\\left(\\nabla${kind === 'div' ? '\\cdot' : '\\times'} ${name}\\right)\\left(0,0\\right)`, x, y, z, scale));
            }}
            onClear={() => { for (const p of probes) useStore.getState().remove(p.row); }}
          />
        )}
        {slice && (
          <label className="vf-chip vf-slice" title="A 3D field in the 2D view: its (u, v) on this plane">
            z =
            <input
              type="number" step={0.1} value={s.zSlice}
              onChange={(e) => { const v = parseFloat(e.target.value); if (isFinite(v)) set({ zSlice: v }); }}
            />
          </label>
        )}
      </div>

      <div className="vf-view-tools">
        <ViewSettingsButton><GraphSettings dim={fields[0]?.dim ?? 3} /></ViewSettingsButton>
        <span className="view-settings-divider" aria-hidden="true" />
        <button onClick={() => zoom(1 / 1.25)} title="Zoom in" aria-label="Zoom in">
          <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M12 5v14M5 12h14" /></svg>
        </button>
        <button onClick={() => zoom(1.25)} title="Zoom out" aria-label="Zoom out">
          <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M5 12h14" /></svg>
        </button>
        <button onClick={reset} title="Back to the default view" aria-label="Reset the view">
          <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M3 12a9 9 0 1 0 3-6.7" /><path d="M3 4v5h5" /></svg>
        </button>
        <CoordSwitch polar={s.polar} onChange={(polar) => set({ polar })} />
      </div>
    </>
  );
}
