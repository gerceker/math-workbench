import { useEffect, useMemo, useRef } from 'react';
import { resetTracers } from '../../shared/plot2d/tracers';
import { useStore } from './store';
import { useTheme, useThemeAttribute } from '../../shared/theme';
import { compileProgram, type LineResult } from './math/compile';
import { TopBar } from './components/TopBar';
import { Sidebar } from './components/Sidebar';
import { Graph, type PlotItem } from './components/Graph';
import type { CurveItem } from './graph/Parametric3D';
import type { NumberItem } from './graph/PlanePlot2D';
import { fieldOf, type OpField, type OpItem } from './graph/vectorOps';
import type { GraphItem } from './graph/RealPlot2D';
import type Complex from 'complex.js';
import { fmtComplex } from './math/format';
import { CURVE_COLORS } from './theme';

type CachedFn = Extract<LineResult, { kind: 'plot' | 'curve' | 'graph' | 'implicit' }>['fn'];

// A line that defines something other lines can use (a = …, f(z) = …), as opposed to
// a relation for the output (w = …), a curve (z = …) or a bare expression.
const isDefinition = (latex: string) => latex.includes('=') && !/^\s*[wzy]\s*(=|\\left\()/.test(latex);

export default function App() {
  // Dropped points belong to this visit of the page.
  useEffect(() => resetTracers, []);
  const rows = useStore((s) => s.rows);
  const theme = useTheme((s) => s.theme);
  const defTMin = useStore((s) => s.settings.tMin);
  const defTMax = useStore((s) => s.settings.tMax);
  useThemeAttribute();

  // Compile only the non-empty lines, so adding or removing blank lines (Enter, the trailing
  // empty row) changes nothing and triggers no recomputation.
  const filledRows = rows.filter((r) => r.latex.trim());
  const filled = filledRows.map((r) => r.latex);
  const filledKey = filled.join('\u0000');
  // Contour integrals ∫_b need each curve's t interval; only then do the intervals matter here.
  const constantsOff = useStore((s) => s.settings.constantsOff);
  const hasIntegral = filled.some((l) => /\\o?int/.test(l));
  const tRanges = filledRows.map((r) => ({ tMin: r.tMin ?? defTMin, tMax: r.tMax ?? defTMax }));
  const rangesKey = hasIntegral ? tRanges.map((r) => `${r.tMin},${r.tMax}`).join(';') : '';
  const compiled = useMemo(
    () => compileProgram(filledKey ? filledKey.split('\u0000') : [], tRanges, constantsOff),
    // tRanges is described by rangesKey
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [filledKey, rangesKey, constantsOff]
  );

  // Keep each plot's function identical while neither its own line nor any definition changed,
  // so its surface isn't rebuilt (expensive for ζ or Γ) when you type in another line.
  const fnCache = useRef(new Map<string, CachedFn>());
  const stableCompiled = useMemo(() => {
    const defs = filled.filter(isDefinition).join('\u0000');
    const next = new Map<string, CachedFn>();
    const out = compiled.map((r, i) => {
      if (r.kind !== 'plot' && r.kind !== 'curve' && r.kind !== 'graph' && r.kind !== 'implicit') return r;
      const sig = `${r.kind}\u0002${defs}\u0001${filled[i]}\u0003${rangesKey}`;
      const fn = fnCache.current.get(sig) ?? next.get(sig) ?? r.fn;
      next.set(sig, fn);
      return fn === r.fn ? r : ({ ...r, fn } as LineResult);
    });
    fnCache.current = next;
    return out;
    // filled is derived from filledKey
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [compiled]);

  // Map results back onto all rows (blank rows are 'empty').
  let k = 0;
  const results: LineResult[] = rows.map((r) => (r.latex.trim() ? stableCompiled[k++] : { kind: 'empty' }));

  const plots: PlotItem[] = [];
  const curves: CurveItem[] = [];
  const numbers: NumberItem[] = [];
  const graphs: GraphItem[] = [];
  const typedOps: OpItem[] = []; // div(w)(p), curl(w)(p) lines: probes of Vector mode
  const opFields: OpField[] = []; // div(w), curl(w) lines: heat maps of Vector mode
  // Curves and numbers take colours in list order, the same in every mode, unless a line has its
  // own colour (which doesn't shift the others).
  const curveColor: Record<string, string> = {}; // by row id, for the sidebar swatches
  const palette = CURVE_COLORS[theme];
  let colorCount = 0;
  const nextColor = (id: string) => {
    const auto = palette[colorCount++ % palette.length];
    return (curveColor[id] = rows.find((r) => r.id === id)?.color || auto);
  };
  results.forEach((r, i) => {
    const row = rows[i];
    if (r.kind === 'plot' && !row.hidden) plots.push({ key: row.id, label: r.label, line: i + 1, fn: r.fn });
    if (r.kind === 'curve') {
      const color = nextColor(row.id);
      if (!row.hidden) {
        curves.push({
          key: row.id, label: r.label, name: r.name, fn: r.fn as CurveItem['fn'], color, line: i + 1,
          tMin: row.tMin ?? defTMin, tMax: row.tMax ?? defTMax,
        });
      }
    }
    if (r.kind === 'graph') {
      const color = nextColor(row.id);
      if (!row.hidden) graphs.push({ key: row.id, label: `${r.axis} · line ${i + 1}`, axis: r.axis, fn: r.fn as (u: number) => Complex, color });
    }
    if (r.kind === 'implicit') {
      const color = nextColor(row.id);
      if (!row.hidden) graphs.push({ key: row.id, label: `curve · line ${i + 1}`, axis: 'implicit', fn: r.fn as (x: number, y: number) => number, color });
    }
    if (r.kind === 'op' && !row.hidden && isFinite(r.at.re) && isFinite(r.at.im)) {
      const fn = fieldOf(r.of, results, (k) => !rows[k].hidden);
      typedOps.push({ id: row.id, kind: r.op, x: r.at.re, y: r.at.im, fn, line: { key: row.id, head: r.constant ? r.head : null } });
    }
    if (r.kind === 'opField' && !row.hidden) {
      opFields.push({ key: row.id, op: r.op, label: `${r.op === 'div' ? '∇·' : '∇×'}${r.of}`, fn: fieldOf(r.of, results, (k) => !rows[k].hidden) });
    }
    if (r.kind === 'value' && isFinite(r.value.re) && isFinite(r.value.im)) {
      const color = nextColor(row.id);
      if (!row.hidden) {
        numbers.push({
          key: row.id, label: r.name ?? fmtComplex(r.value), value: r.value, color,
          drag: r.constant ? { lhsLatex: r.lhsLatex } : undefined,
        });
      }
    }
  });

  return (
    <div className="shell">
      <TopBar />
      <div className="workspace">
        <Sidebar results={results} curveColor={curveColor} />
        <Graph plots={plots} curves={curves} numbers={numbers} graphs={graphs} typedOps={typedOps} opFields={opFields} />
      </div>
    </div>
  );
}
