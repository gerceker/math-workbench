import { useEffect, useMemo } from 'react';
import { useStore } from './store';
import { decorateVectors } from './math/decorate';
import { vectorDrag, type VectorDrag } from './math/drag';
import { calcLabel, compileProgram, prettyName, type CurveFn, type FieldFn, type LineResult, type ScalarFn } from './math/compile';
import { useTheme } from '../../shared/theme';
import { CURVE_COLORS } from '../../shared/palette';
import { Logo, ThemeButton } from '../../shared/chrome';
import { Sidebar } from './Sidebar';
import { Plot2D } from './Plot2D';
import { resetTracers } from '../../shared/plot2d/tracers';
import type { Probe } from '../../shared/plot2d/probes';
import { Plot3D } from './Plot3D';
import { Controls } from './Controls';

/** A field to draw: its line, name, 2 or 3 components, and its colour (used when several are shown). */
export type FieldItem = { key: string; name: string; dim: 2 | 3; fn: FieldFn; color: string; line: number };
/** A constant vector (a = (1, 2)), drawn as one arrow from the origin (or a point). drag: set when its
 *  line is written out in numbers, so dragging it on the plane can rewrite the line. */
export type VectorItem = {
  key: string; name: string; line: number; dim: 2 | 3; value: [number, number, number]; color: string; drag: VectorDrag | null;
  /** A gradient at a point: drawn from that point (2 or 3 coordinates), not from the origin; movable:
   *  the point is written in numbers, so it can be dragged (its line rewritten). */
  from?: number[]; movable?: boolean;
};
/** A curve to draw: r(t) for t from tMin to tMax (its line's own interval, or the default). */
/** div(F) or curl(F) drawn as a heat map (2D view; in 3D only div, curl is a field there). The
 *  value at each point is scalar: the divergence, or the curl's z component. */
export type HeatItem = { key: string; label: string; op: 'div' | 'curl'; dim: 2 | 3; scalar: ScalarFn; line: number };
/** div(F)(p) or curl(F)(p) on the 2D plane: a probe at (x, y) (z: its third coordinate, if any), its
 *  value there (a 3D field's curl: the z part), its row, and whether its point can be dragged. */
export type ProbeItem = Probe & { z: number | null; row: string; movable: boolean };
export type CurveItem = { key: string; name: string; param: string; dim: 2 | 3; fn: CurveFn; color: string; tMin: number; tMax: number; noArrow?: boolean };
/** y = f(x) (axis 'y') or x = f(y) (axis 'x'); in 3D on the plane z = 0, or a wall along z (extend). */
export type GraphItem = { key: string; axis: 'x' | 'y'; fn: (u: number) => number; color: string; line: number; extend: boolean };
/** z = f(x, y). */
export type SurfaceItem = { key: string; fn: (x: number, y: number) => number; color: string; line: number; label: string };
/** An equation: F(x, y) = 0 a curve (dim 2: in 3D on z = 0, or a wall along z with extend), F(x, y, z) = 0 a
 *  surface (dim 3: in 2D its cut by the plane z = c). */
export type ImplicitItem = {
  key: string; dim: 2 | 3; fn: ScalarFn; color: string; line: number; extend: boolean;
  /** What compiled it (the lines, constants turned off, curve intervals) and its line: a surface is
   *  meshed in a worker, which compiles the same. */
  source: { key: string; off: string[]; rangeKey: string; index: number };
};

export default function App() {
  // Dropped points belong to this visit of the page.
  useEffect(() => resetTracers, []);
  const rows = useStore((s) => s.rows);
  const view = useStore((s) => s.settings.view);
  const defTMin = useStore((s) => s.settings.tMin);
  const defTMax = useStore((s) => s.settings.tMax);
  const theme = useTheme((s) => s.theme);

  // Compile only when the text of the lines changes (not on focus or hide).
  const key = rows.map((r) => r.latex).join('\u0000');
  const constantsOff = useStore((s) => s.settings.constantsOff);
  // Each curve's t interval, for line integrals along it.
  const rangeKey = rows.map((r) => `${r.tMin ?? defTMin},${r.tMax ?? defTMax}`).join(';');
  const results: LineResult[] = useMemo(() => {
    const tRanges = rangeKey.split(';').map((s) => { const [a, b] = s.split(',').map(Number); return { tMin: a, tMax: b }; });
    return compileProgram(key.split('\u0000'), constantsOff, tRanges);
  }, [key, constantsOff, rangeKey]);

  // Names that hold vectors are written bold with an arrow (and others plain) in every line, the one
  // being typed in too (its caret stays put: see caretKey in the Sidebar).
  useEffect(() => {
    const names = new Set(results.flatMap((r) => (r.kind === 'vector' || r.kind === 'field' || r.kind === 'curve' || (r.kind === 'calc' && r.op === 'curl')) && r.name ? [r.name] : []));
    const { rows, setLatex } = useStore.getState();
    for (const r of rows) {
      const d = decorateVectors(r.latex, names);
      if (d !== r.latex) setLatex(r.id, d);
    }
  }, [results]);

  const palette = CURVE_COLORS[theme];
  const colorOf: Record<string, string> = {};
  const fields: FieldItem[] = [];
  const curves: CurveItem[] = [];
  const vectors: VectorItem[] = [];
  const heats: HeatItem[] = [];
  const probes: ProbeItem[] = [];
  const graphs: GraphItem[] = [];
  const surfaces: SurfaceItem[] = [];
  const implicits: ImplicitItem[] = [];
  let n = 0;
  results.forEach((r, i) => {
    if (r.kind === 'calcAt' && !rows[i].hidden) {
      probes.push({
        id: rows[i].id, kind: r.op, x: r.at[0], y: r.at[1], z: r.at.length === 3 ? r.at[2] : null,
        value: r.value[r.value.length - 1], row: rows[i].id, movable: r.constant,
      });
    }
    if (r.kind !== 'field' && r.kind !== 'curve' && r.kind !== 'vector' && r.kind !== 'calc' && r.kind !== 'graph' && r.kind !== 'surface' && r.kind !== 'implicit') return;
    const row = rows[i];
    const color = (colorOf[row.id] = palette[n++ % palette.length]);
    if (row.hidden) return;
    if (r.kind === 'graph') { graphs.push({ key: row.id, axis: r.axis, fn: r.fn, color, line: i + 1, extend: !!row.extend3d }); return; }
    if (r.kind === 'surface') { surfaces.push({ key: row.id, fn: r.fn, color, line: i + 1, label: r.name ? `${prettyName(r.name)}(x, y)` : 'z = f(x, y)' }); return; }
    if (r.kind === 'implicit') { implicits.push({ key: row.id, dim: r.dim, fn: r.fn, color, line: i + 1, extend: !!row.extend3d, source: { key, off: constantsOff, rangeKey, index: i } }); return; }
    if (r.kind === 'calc') {
      // In 3D the curl is a field of its own; the divergence (and in 2D the curl) a heat map.
      if (r.fn && view === '3d') fields.push({ key: row.id, name: calcLabel(r), dim: 3, fn: r.fn, color, line: i + 1 });
      else heats.push({ key: row.id, label: calcLabel(r), op: r.op, dim: r.dim, scalar: r.scalar, line: i + 1 });
      return;
    }
    if (r.kind === 'vector') {
      vectors.push(r.grad
        ? { key: row.id, name: r.name || `∇${r.grad.of || '(…)'}`, line: i + 1, dim: r.dim, value: r.value, color, drag: null, from: r.grad.at, movable: r.grad.constant }
        : { key: row.id, name: r.name, line: i + 1, dim: r.dim, value: r.value, color, drag: vectorDrag(row.latex) });
    }
    else if (r.kind === 'field') fields.push({ key: row.id, name: r.name, dim: r.dim, fn: r.fn, color, line: i + 1 });
    else curves.push({ key: row.id, name: r.name, param: r.param, dim: r.dim, fn: r.fn, color, tMin: row.tMin ?? defTMin, tMax: row.tMax ?? defTMax });
  });

  return (
    <div className="vf-shell">
      <TopBar />
      <div className="vf-workspace">
        <Sidebar results={results} colorOf={colorOf} single={fields.length === 1} />
        <main className="vf-stage">
          {view === '2d'
            ? <Plot2D fields={fields} curves={curves} vectors={vectors} heats={heats} probes={probes} graphs={graphs} surfaces={surfaces} implicits={implicits} />
            : <Plot3D fields={fields} curves={curves} vectors={vectors} heats={heats} graphs={graphs} surfaces={surfaces} implicits={implicits} />}
          <Controls fields={fields} vectors={vectors.length > 0} probes={probes} />
        </main>
      </div>
    </div>
  );
}

const HINT = {
  '2d': 'drag · move   scroll · zoom at cursor   hover · probe',
  '3d': 'drag · orbit   scroll · zoom   right-drag · move',
};

function TopBar() {
  const view = useStore((s) => s.settings.view);
  const set = useStore((s) => s.setSettings);
  return (
    <header className="vf-topbar">
      <div className="vf-brand">
        <Logo link />
        <span className="vf-brand-sep" aria-hidden="true" />
        <span className="vf-mark" aria-hidden="true">
          <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M4 18 13 9" /><path d="M9 9h4v4" /><path d="M13 20l6-6" /><path d="M16 14h3v3" /><path d="M5 9l4-4" /><path d="M6 5h3v3" />
          </svg>
        </span>
        <span className="vf-wordmark">multivariable<span>calculator</span></span>
      </div>
      <div className="vf-seg vf-views" role="radiogroup" aria-label="View">
        {(['2d', '3d'] as const).map((k) => (
          <button key={k} role="radio" aria-checked={view === k} className={view === k ? 'on' : ''} onClick={() => set({ view: k })}>
            {k.toUpperCase()}
          </button>
        ))}
      </div>
      <div className="vf-topbar-right">
        <div className="vf-hint">{HINT[view]}</div>
        <ThemeButton />
      </div>
    </header>
  );
}
