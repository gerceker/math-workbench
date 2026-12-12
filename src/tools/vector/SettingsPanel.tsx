import { useStore, type Settings } from './store';
import { clamp3d, flowCount } from './Plot3D';
import { clamp2d } from './Plot2D';
import { ConstantsSettings } from '../../shared/ConstantsSettings';
import { Toggle, enterBlur } from '../../shared/settings';

/** A number as a number field shows it: six significant digits, plain. */
const plain = (v: number) => String(+v.toPrecision(6));

/** The graph's settings (the sliders button next to the plot): the view's size, the colour scale of
 *  |F|, how dense the field is drawn, and the grid. */
export function GraphSettings({ dim }: { dim: 2 | 3 }) {
  const s = useStore((st) => st.settings);
  const set = useStore((st) => st.setSettings);
  const autoMax = useStore((st) => st.autoColorMax);
  const is2d = s.view === '2d';
  const style = is2d ? s.style2d : s.style3d;
  const density = is2d ? s.density2d : s.density3d;
  const colorMax = s.colorAuto ? autoMax : s.colorMax;

  const positive = (key: keyof Settings, apply: (v: number) => Partial<Settings>) => (e: React.FocusEvent<HTMLInputElement>) => {
    const v = parseFloat(e.target.value.replace(',', '.'));
    if (v > 0 && isFinite(v)) set(apply(v));
    else e.target.value = String(s[key]);
  };

  const densityLabel = style === 'flow' ? 'Particles' : style === 'streams' ? 'Line density' : is2d ? 'Arrows per side' : 'Arrows per edge';
  const densityShown = style === 'flow' ? (is2d ? Math.round(Math.min(20000, 3.2 * density * density)) : flowCount(density, dim)) : density;

  return (
    <div className="settings vf-settings">
      <div className="field">
        <label>{is2d ? 'x, y half-width' : 'Box half-width'}</label>
        <input
          key={`r${is2d ? s.range : s.range3d}`} type="number" min={0.1} step={0.5}
          defaultValue={+(is2d ? s.range : s.range3d).toPrecision(4)}
          onBlur={positive(is2d ? 'range' : 'range3d', (v) => (is2d ? { range: clamp2d(v) } : { range3d: clamp3d(v) }))}
          onKeyDown={enterBlur}
        />
      </div>
      <div className="field">
        <label>Colour scale max |F|</label>
        <input
          key={`c${s.colorAuto}${colorMax}`} type="number" min={0} step="any"
          defaultValue={plain(colorMax)}
          title={s.colorAuto ? 'Picked from what is in view; type a value to fix it' : 'Fixed: |F| at this value and above has the top colour'}
          onBlur={(e) => {
            const v = parseFloat(e.target.value.replace(',', '.'));
            if (v > 0 && isFinite(v)) { if (v !== colorMax) set({ colorMax: v, colorAuto: false }); }
            else e.target.value = plain(colorMax);
          }}
          onKeyDown={enterBlur}
        />
      </div>
      <div className="field">
        <label>{densityLabel} <span className="mono">{densityShown}</span></label>
        <input
          type="range" min={is2d ? 8 : 3} max={is2d ? 80 : 28} step={1} value={density}
          onChange={(e) => set(is2d ? { density2d: +e.target.value } : { density3d: +e.target.value })}
        />
      </div>
      <div className="toggles">
        <Toggle label="Grid & frame" on={s.grid} onChange={(v) => set({ grid: v })} />
        <Toggle
          label="Zoom scales colour"
          on={s.colorAuto}
          // Off: the colour scale stays where it is now.
          onChange={(v) => set(v ? { colorAuto: true } : { colorAuto: false, colorMax: autoMax })}
        />
        {style === 'arrows' && <Toggle label="Arrow length ∝ |F|" on={s.scaled} onChange={(v) => set({ scaled: v })} />}
      </div>
    </div>
  );
}

/** The list's settings (the sliders button over the list): what is not about the graph, the
 *  built-in constants. */
export function SettingsPanel() {
  const off = useStore((st) => st.settings.constantsOff);
  const set = useStore((st) => st.setSettings);
  return (
    <div className="settings vf-settings">
      <ConstantsSettings off={off} onChange={(constantsOff) => set({ constantsOff })} />
    </div>
  );
}
