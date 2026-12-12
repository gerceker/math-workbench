import { useStore, type Settings } from '../store';
import { MODES } from '../modes';
import { ConstantsSettings } from '../../../shared/ConstantsSettings';
import { Toggle, enterBlur } from '../../../shared/settings';

/** The graph's settings (the sliders button next to the plot): view size, height or colour scale,
 *  density, and how things are drawn. */
export function GraphSettings() {
  const s = useStore((st) => st.settings);
  const set = useStore((st) => st.setSettings);
  const kind = MODES[useStore((st) => st.mode)].kind;
  const vector = kind === 'vector';
  const curve = kind === 'curve';
  const plane = kind === 'plane';
  const real = kind === 'real';
  const domain = kind === 'domain';
  const autoMax = useStore((st) => st.autoColorMax);
  // Vector mode with an automatic colour scale: the field shows the scale picked from the view.
  const auto = vector && s.colorAuto;
  const shownMax = auto ? autoMax : s.maxHeight;

  const num = (key: keyof Settings) => (e: React.FocusEvent<HTMLInputElement>) => {
    const v = parseFloat(e.target.value);
    if (v > 0) set({ [key]: v });
    else e.target.value = String(s[key]);
  };

  return (
    <div className="settings">
      <div className="field">
        <label>{real ? 'x, y half-width' : curve || plane ? 'Re z, Im z half-width' : 'Domain half-width'}</label>
        <input key={`r${s.range}`} type="number" min={0.1} step={0.5} defaultValue={s.range} onBlur={num('range')} onKeyDown={enterBlur} />
      </div>
      {!curve && !plane && !real && !domain && <div className="field">
        <label>{vector ? 'Colour scale max |w|' : 'Height cap'}</label>
        <input
          key={`h${auto}${shownMax}`} type="number" min={0} step="any" defaultValue={+shownMax.toPrecision(6)}
          title={auto ? 'Picked from what is in view; type a value to fix it' : undefined}
          onBlur={(e) => {
            const v = parseFloat(e.target.value.replace(',', '.'));
            if (v > 0 && isFinite(v)) { if (v !== shownMax) set(vector ? { maxHeight: v, colorAuto: false } : { maxHeight: v }); }
            else e.target.value = String(+shownMax.toPrecision(6));
          }}
          onKeyDown={enterBlur}
        />
      </div>}
      {kind === 'surface' && (
        <div className="field">
          <label>Mesh density <span className="mono">{s.resolution}</span></label>
          <input type="range" min={40} max={300} step={10} value={s.resolution} onChange={(e) => set({ resolution: +e.target.value })} />
        </div>
      )}
      {vector && (
        <div className="field">
          <label>{s.vectorStyle === 'flow' ? 'Particles' : s.vectorStyle === 'streams' ? 'Line density' : 'Arrows per side'} <span className="mono">{s.vectorStyle === 'flow' ? Math.round(Math.min(6000, 3.2 * s.arrowDensity * s.arrowDensity)) : s.arrowDensity}</span></label>
          <input type="range" min={8} max={60} step={1} value={s.arrowDensity} onChange={(e) => set({ arrowDensity: +e.target.value })} />
        </div>
      )}
      <div className="toggles">
        {(kind === 'surface' || domain) && <Toggle label="|w| contour bands" on={s.contours} onChange={(v) => set({ contours: v })} />}
        {kind === 'surface' && <Toggle label="See-through surfaces" on={s.seeThrough} onChange={(v) => set({ seeThrough: v })} />}
        {!domain && <Toggle label="Grid & frame" on={s.grid} onChange={(v) => set({ grid: v })} />}
        {vector
          // Off: the colour scale stays where it is now.
          ? <Toggle label="Zoom scales colour" on={s.colorAuto} onChange={(v) => set(v ? { colorAuto: true } : { colorAuto: false, maxHeight: autoMax })} />
          : !curve && !plane && !real && !domain && <Toggle label="Zoom scales height" on={s.zoomHeight} onChange={(v) => set({ zoomHeight: v })} />}
        {plane && <Toggle label="Numbers as vectors from 0" on={s.numberStyle === 'vector'} onChange={(v) => set({ numberStyle: v ? 'vector' : 'point' })} />}
        {curve && <Toggle label="Shadow on the complex plane" on={s.curveShadow} onChange={(v) => set({ curveShadow: v })} />}
        {curve && <Toggle label="Shadow of x(t) = Re z" on={s.curveShadowX} onChange={(v) => set({ curveShadowX: v })} />}
        {curve && <Toggle label="Shadow of y(t) = Im z" on={s.curveShadowY} onChange={(v) => set({ curveShadowY: v })} />}
        {vector && s.vectorStyle === 'arrows' && <Toggle label="Arrow length ∝ |w|" on={s.arrowScale} onChange={(v) => set({ arrowScale: v })} />}
        {vector && <Toggle label="Pólya field (conj f)" on={s.polya} onChange={(v) => set({ polya: v })} />}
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
    <div className="settings">
      <ConstantsSettings off={off} onChange={(constantsOff) => set({ constantsOff })} />
    </div>
  );
}
