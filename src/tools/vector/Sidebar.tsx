import { useCallback, useState } from 'react';
import { UNIT_MACROS, UNIT_SHORTCUTS, hatUnits, unitForKey } from './math/units';
import { flushSync } from 'react-dom';
import { useStore, type Row } from './store';
import { prettyName, type LineResult } from './math/compile';
import { MathInput } from '../../shared/MathInput';
import { fmtNum } from '../../shared/format';
import { fmtT, parseT } from '../../shared/tvalue';
import { FunctionsPanel } from '../../shared/FunctionsPanel';
import { SettingsPanel } from './SettingsPanel';
import { SortableCards, useSortableCard } from '../../shared/SortableCards';
import { CATALOG } from './math/catalog';
import { plainVectors } from './math/decorate';

// The text before the caret, as it reads with vector names plain and without spaces: the same before
// and after a line is restyled, so the caret can be put back.
const caretKey = (latex: string) => plainVectors(latex).replace(/\s+/g, '');
// Each name written \vec{\mathbf{a}} takes two more caret offsets than a plain a (the body, and in it).
const caretShift = (latex: string) => 2 * (latex.match(/\\vec\s*\{/g)?.length ?? 0);

/** The colours of div and curl values, as in the complex grapher's probes. */
const OP_COLOR = { div: '#0e9f8a', curl: '#d6457a' } as const;

// The tool's own words that turn into symbols as they are typed; the functions of its Functions panel
// (CATALOG) and Greek letters do too (shared/shortcuts.ts).
const SHORTCUTS: Record<string, string | null | { value: string; after: string }> = {
  // MathLive turns "xi" into ξ; here x i is x times the unit vector î (UNIT_SHORTCUTS). ξ is \xi.
  ...UNIT_SHORTCUTS,
  // Products of vectors: * gives ·; × is typed "cross".
  cross: '\\times',
  // Divergence and curl: typed as words, written with del.
  div: '\\nabla\\cdot',
  curl: '\\nabla\\times',
  grad: '\\nabla',
  // ∂ is typed del and taken from the suggestion, as Greek letters are (SUGGEST), not spelled out.
  partial: null,
  // ∫ and ∮ come from the suggestion too: typed at once, the i of int would already be î.
  int: null,
  oint: null,
  vec: null,
};
/** Words offered in the bubble like Greek letters: del → ∂, int → ∫, oint → ∮ (Enter takes it). */
const SUGGEST = {
  del: { latex: '\\partial', glyph: '∂' },
  int: { latex: '\\int_{#?}', glyph: '∫' },
  oint: { latex: '\\oint_{#?}', glyph: '∮' },
};

/** The expression list: one field, value or function per line. */
export function Sidebar({ results, colorOf, single }: { results: LineResult[]; colorOf: Record<string, string>; single: boolean }) {
  const rows = useStore((s) => s.rows);
  const { insertAfter, clearAll } = useStore.getState();
  const [showFunctions, setShowFunctions] = useState(false);
  const closeFunctions = useCallback(() => setShowFunctions(false), []);
  const [showSettings, setShowSettings] = useState(false);
  return (
    <aside className="vf-sidebar">
      <div className="vf-side-head">
        <span className="vf-side-title">Fields</span>
        <div className="vf-side-tools">
          <button className="vf-btn" onClick={() => insertAfter([...rows].reverse().find((r) => r.latex.trim())?.id ?? null)} title="Add a line">
            <span aria-hidden="true">+</span> New
          </button>
          <button
            className={`vf-btn ${showFunctions ? 'on' : ''}`}
            title="Insert a function"
            data-functions-toggle
            aria-expanded={showFunctions}
            // Keep the caret in the line being edited, so the function goes there.
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => setShowFunctions((v) => !v)}
          >
            <span className="fn-icon">ƒ</span> Functions
          </button>
          <button
            className={`vf-btn vf-icon ${showSettings ? 'on' : ''}`}
            onClick={() => setShowSettings((v) => !v)}
            title="Settings: built-in constants"
            aria-label="Settings"
            aria-expanded={showSettings}
          >
            <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12M20 18h0" /><circle cx="16" cy="6" r="2" /><circle cx="10" cy="12" r="2" /><circle cx="18" cy="18" r="2" />
            </svg>
          </button>
          <button className="vf-btn vf-icon" onClick={clearAll} title="Clear the list" aria-label="Clear the list">
            <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M3 6h18" /><path d="M8 6V4h8v2" /><path d="M19 6l-1 14H6L5 6" />
            </svg>
          </button>
        </div>
      </div>
      {showFunctions && <FunctionsPanel catalog={CATALOG} list={useStore.getState} onClose={closeFunctions} />}
      {showSettings && <SettingsPanel />}
      <div className="vf-cards">
        <SortableCards ids={movable(rows)} onMove={useStore.getState().moveRow}>
          {rows.map((r, i) => (
            <Card key={r.id} row={r} index={i} result={results[i] ?? { kind: 'empty' }} color={colorOf[r.id]} single={single} fixed={i === rows.length - 1 && !r.latex.trim()} />
          ))}
        </SortableCards>
      </div>
      <details className="vf-help">
        <summary>How to write a field</summary>
        <dl>
          <dt>2D</dt><dd><code>(u, v)</code> · <code>F = (u, v)</code> · <code>F(x, y) = (u, v)</code> · <code>F = u î + v ĵ</code></dd>
          <dt>3D</dt><dd><code>(u, v, w)</code> · <code>F = (u, v, w)</code> · <code>F(x, y, z) = (u, v, w)</code> · <code>F = u î + v ĵ + w k̂</code></dd>
          <dt>Curves</dt><dd><code>(cos t, sin t, t)</code> · <code>r(t) = (x(t), y(t), z(t))</code> · <code>r = x(t) î + y(t) ĵ + z(t) k̂</code> · 2D too: <code>(cos t, sin t)</code>; the interval of t under each curve</dd>
          <dt>Graphs</dt><dd><code>y = x²</code> · <code>x = sin y</code> a line (in 3D on z = 0; tick <b>extend 3D</b> for a wall along z) · <code>z = x² + y</code> or <code>f(x, y) = x² + y</code> a surface in 3D, level curves in 2D (f stays a function for other lines)</dd>
          <dt>Equations</dt><dd><code>x² + y² = 1</code> a curve (<b>extend 3D</b> too) · <code>x² + y² + z² = 1</code> a surface in 3D, its cut at z = c in 2D · <code>|F| = 1</code></dd>
          <dt>Vectors</dt><dd><code>a = (2, 1)</code>, <code>b = î − 2ĵ</code> (a lowercase name: one arrow, or a point; drag its tip in 2D) · <code>F = a + (−y, x)</code> · <code>G = 2F</code> · <code>|F|</code> its length · <code>a · b</code> dot product (type <code>*</code>) · <code>a × b</code> cross product (type <code>cross</code>) · <code>r = a + t b</code> a line</dd>
          <dt>Gradient</dt><dd><code>∇f</code> (type <code>grad</code>) of <code>f(x, y) = …</code>: a field · <code>G = ∇f</code> one to use in other lines · <code>∇f(1, 2)</code> the vector at a point, drawn there · <code>∇(x² + y² + z²)</code></dd>
          <dt>Partials</dt><dd><code>∂f/∂x</code> (type <code>del</code>, Enter takes ∂, then <code>/</code>) · <code>∂/∂x (x²y)</code> · <code>∂²f/∂x∂y</code> · of a field <code>G = ∂F/∂x</code> a field · <code>F = (∂f/∂x, ∂f/∂y)</code> a gradient · <code>∂f/∂x(1, 2)</code> at a point</dd>
          <dt>Circulation</dt><dd><code>∮_C F · dr</code> (type <code>oint</code>, Enter, the curve's name, → , then <code>F·dr</code>) · <code>∫_C F · dr</code> (<code>int</code>) · along a curve C of the list, over its t interval</dd>
          <dt>Arc length</dt><dd><code>∫_C f ds</code> (no dot) · <code>∫_C ds</code> the length of C · <code>∮_C F ds</code> of a vector: a vector · with a dot, <code>F · ds</code> is the circulation</dd>
          <dt>Flux</dt><dd><code>∮_C F · n ds</code> (type <code>F*nds</code> after the curve) across a plane curve, n to the right of its direction: outward around an anticlockwise loop</dd>
          <dt>Names</dt><dd><code>a = 2</code> (a slider) · <code>r = √(x²+y²)</code> · <code>g(x, y) = x y</code>, then <code>F = (g(x, y), 1)</code></dd>
          <dt>Also</dt><dd><code>F = a(−y, x)</code> · <code>\vec F</code>, <code>F_1</code> · <code>i</code>, <code>j</code>, <code>k</code> turn into the unit vectors î, ĵ, k̂ as you type · <code>sin, cos, exp, ln, √, |x|, Γ, erf, erfc, x!, γ, atan2, max, min</code> (all under <strong>ƒ Functions</strong>)</dd>
        </dl>
      </details>
    </aside>
  );
}

/** The lines that can be dragged: all but the empty one waiting at the end. */
const movable = (rows: Row[]) => rows.filter((r, i) => i < rows.length - 1 || r.latex.trim()).map((r) => r.id);

function Card({ row, index, result, color, single, fixed }: { row: Row; index: number; result: LineResult; color?: string; single: boolean; fixed: boolean }) {
  const sort = useSortableCard(row.id, fixed);
  const rows = useStore((s) => s.rows);
  const focused = useStore((s) => s.focusId === row.id);
  const { setLatex, insertAfter, remove, setFocus, toggleHidden } = useStore.getState();
  const neighbour = (d: number) => rows[index + d];
  const kind = result.kind;

  return (
    <div
      ref={sort.ref}
      style={sort.style}
      data-row={row.id}
      className={`vf-card ${focused ? 'focused' : ''} ${row.hidden ? 'is-hidden' : ''} ${kind === 'error' ? 'has-error' : ''} ${sort.dragging ? 'is-dragging' : ''}`}
      onMouseDown={(e) => { if (!(e.target as HTMLElement).closest('button, input, math-field')) setFocus(row.id); }}
    >
      <div className="vf-card-rail" {...sort.handle}>
        <span className="vf-card-index">{String(index + 1).padStart(2, '0')}</span>
        {kind === 'calc' && (
          <button
            className={`vf-swatch heat ${row.hidden ? 'off' : ''}`}
            title={row.hidden ? 'Show this heat map' : 'Hide this heat map'}
            aria-pressed={!row.hidden}
            onClick={() => toggleHidden(row.id)}
          />
        )}
        {kind === 'field' && (
          <button
            className={`vf-swatch ${row.hidden ? 'off' : ''} ${single ? 'magnitude' : ''}`}
            style={row.hidden || single ? undefined : { background: color }}
            title={row.hidden ? 'Show this field' : 'Hide this field'}
            aria-pressed={!row.hidden}
            onClick={() => toggleHidden(row.id)}
          />
        )}
        {kind === 'vector' && (
          <button
            className={`vf-swatch vector ${row.hidden ? 'off' : ''}`}
            style={row.hidden ? undefined : { background: color }}
            title={row.hidden ? 'Show this vector' : 'Hide this vector'}
            aria-pressed={!row.hidden}
            onClick={() => toggleHidden(row.id)}
          />
        )}
        {(kind === 'graph' || kind === 'surface' || kind === 'implicit') && (
          <button
            className={`vf-swatch curve ${row.hidden ? 'off' : ''}`}
            style={row.hidden ? undefined : { background: color }}
            title={row.hidden ? `Show this ${kind === 'implicit' ? 'equation' : kind}` : `Hide this ${kind === 'implicit' ? 'equation' : kind}`}
            aria-pressed={!row.hidden}
            onClick={() => toggleHidden(row.id)}
          />
        )}
        {kind === 'curve' && (
          <button
            className={`vf-swatch curve ${row.hidden ? 'off' : ''}`}
            style={row.hidden ? undefined : { background: color }}
            title={row.hidden ? 'Show this curve' : 'Hide this curve'}
            aria-pressed={!row.hidden}
            onClick={() => toggleHidden(row.id)}
          />
        )}
        {kind === 'error' && <span className="vf-err-dot" title={result.error}>!</span>}
      </div>
      <div className="vf-card-body">
        <MathInput
          id={row.id}
          value={row.latex}
          focused={focused}
          catalog={CATALOG}
          shortcuts={SHORTCUTS}
          macros={UNIT_MACROS}
          caretKey={caretKey}
          caretShift={caretShift}
          keyInsert={unitForKey}
          suggest={SUGGEST}
          onChange={(l) => setLatex(row.id, l)}
          onFocus={() => setFocus(row.id)}
          onBlur={() => {
            // Plain i, j, k left in the line (after a letter, as in a i) become î, ĵ, k̂.
            const latex = useStore.getState().rows.find((r) => r.id === row.id)?.latex ?? '';
            const tidy = hatUnits(latex);
            if (tidy !== latex) setLatex(row.id, tidy);
            if (useStore.getState().focusId === row.id) setFocus(null);
          }}
          onEnter={() => {
            const next = neighbour(1);
            flushSync(() => (next && !next.latex.trim() ? setFocus(next.id) : insertAfter(row.id)));
            const id = useStore.getState().focusId;
            const mf = document.querySelector<HTMLElement>(`.vf-card[data-row="${id}"] math-field`);
            mf?.focus();
          }}
          onBackspaceEmpty={() => rows.length > 1 && remove(row.id)}
          onMoveUp={() => neighbour(-1) && setFocus(neighbour(-1).id)}
          onMoveDown={() => neighbour(1) && setFocus(neighbour(1).id)}
        />
        {kind === 'field' && (
          <div className="vf-meta">
            {result.dim}D field · {prettyName(result.name)}
            {row.hidden && ' · hidden'}
          </div>
        )}
        {kind === 'calc' && (
          <div className="vf-meta">
            {result.op === 'div'
              ? `divergence${result.of ? ` of ${prettyName(result.of)}` : ''} · heat map`
              : `curl${result.of ? ` of ${prettyName(result.of)}` : ''} · heat map in 2D${result.dim === 2 ? ' (∂v/∂x − ∂u/∂y)' : ' (its z part)'}, a field in 3D`}
            {row.hidden && ' · hidden'}
          </div>
        )}
        {kind === 'calcAt' && (
          <div className="vf-readout vf-op-readout" style={{ color: OP_COLOR[result.op] }}>
            {result.op === 'div' ? '∇·' : '∇×'}{result.of ? prettyName(result.of) : '(…)'} = {result.value.length === 1 ? fmtNum(result.value[0]) : `(${result.value.map(fmtNum).join(', ')})`}
            <span className="note"> at ({result.at.map(fmtNum).join(', ')})</span>
          </div>
        )}
        {kind === 'vector' && result.grad && (
          <>
            <div className="vf-readout">
              ∇{result.grad.of ? prettyName(result.grad.of) : '(…)'} = ({result.value.slice(0, result.dim).map(fmtNum).join(', ')})
              <span className="note"> at ({result.grad.at.map(fmtNum).join(', ')})</span>
            </div>
            <div className="vf-meta">
              gradient at a point · {result.name ? `${prettyName(result.name)} · ` : ''}length {fmtNum(Math.hypot(...result.value))}
              {result.grad.constant && result.grad.at.length === 2 && ' · drag its point in 2D'}
              {row.hidden && ' · hidden'}
            </div>
          </>
        )}
        {kind === 'vector' && !result.grad && (
          <>
            <div className="vf-readout">= ({result.value.slice(0, result.dim).map(fmtNum).join(', ')})</div>
            <div className="vf-meta">
              {result.dim}D vector · {result.name ? `${prettyName(result.name)} · ` : ''}length {fmtNum(Math.hypot(...result.value))}
              {row.hidden && ' · hidden'}
            </div>
          </>
        )}
        {kind === 'graph' && (
          <>
            <div className="vf-meta">
              graph · {result.axis === 'y' ? 'y = f(x)' : 'x = f(y)'}
              {row.hidden && ' · hidden'}
            </div>
            <label className="vf-check" title="In the 3D view: a wall through the box along z, instead of a curve on the plane z = 0">
              <input type="checkbox" checked={!!row.extend3d} onChange={(e) => useStore.getState().setExtend3d(row.id, e.target.checked)} />
              extend 3D
            </label>
          </>
        )}
        {kind === 'implicit' && (
          <>
            <div className="vf-meta">
              {result.dim === 3 ? 'surface · F(x, y, z) = 0 · in 2D its cut at z = c' : 'curve · F(x, y) = 0'}
              {row.hidden && ' · hidden'}
            </div>
            {result.dim === 2 && (
              <label className="vf-check" title="In the 3D view: a wall through the box along z, instead of a curve on the plane z = 0">
                <input type="checkbox" checked={!!row.extend3d} onChange={(e) => useStore.getState().setExtend3d(row.id, e.target.checked)} />
                extend 3D
              </label>
            )}
          </>
        )}
        {kind === 'surface' && (
          <div className="vf-meta">
            {result.name ? `function ${prettyName(result.name)}(x, y) · surface z = ${prettyName(result.name)}(x, y)` : 'surface · z = f(x, y)'} · level curves in 2D
            {row.hidden && ' · hidden'}
          </div>
        )}
        {kind === 'curve' && (
          <>
            <div className="vf-meta">
              {result.dim}D curve · {prettyName(result.name)}({result.param})
              {row.hidden && ' · hidden'}
            </div>
            <TRange row={row} param={result.param} />
          </>
        )}
        {kind === 'value' && (result.slider ? <Slider row={row} value={result.value} /> : <div className="vf-readout">= {fmtNum(result.value)}</div>)}
        {kind === 'variable' && <div className="vf-meta">depends on x, y, z · used in fields</div>}
        {kind === 'function' && <div className="vf-meta">function {result.name}({result.params.join(', ')})</div>}
        {kind === 'error' && (
          <div className="vf-error">
            {result.error}
            {result.missing?.length ? (
              <span className="vf-define">
                {result.missing.map((m) => (
                  <button key={m.name} className="vf-define-btn" onClick={() => insertAfter(row.id, `${m.latex}=1`)} title={`Add the line ${m.label} = 1`}>
                    Define {m.label}
                  </button>
                ))}
              </span>
            ) : null}
          </div>
        )}
      </div>
      {row.latex.trim() && (
        <button className="vf-card-del" onClick={() => remove(row.id)} title="Delete this line" aria-label="Delete this line">×</button>
      )}
    </div>
  );
}

/** A curve's own interval, "a ≤ t ≤ b". An empty box means the default (its placeholder); clearing a
 *  box goes back to it. Numbers or multiples of π: 2pi, -pi/2, τ. */
function TRange({ row, param }: { row: Row; param: string }) {
  const defMin = useStore((s) => s.settings.tMin);
  const defMax = useStore((s) => s.settings.tMax);
  const setTRange = useStore((s) => s.setTRange);
  const commit = (which: 'tMin' | 'tMax') => (e: React.FocusEvent<HTMLInputElement>) => {
    const text = e.target.value.trim();
    const v = text ? parseT(text) : null;
    const tMin = which === 'tMin' ? v : row.tMin ?? null;
    const tMax = which === 'tMax' ? v : row.tMax ?? null;
    if ((text && v === null) || (tMin ?? defMin) >= (tMax ?? defMax)) {
      const old = row[which];
      e.target.value = old == null ? '' : fmtT(old); // unreadable, or an empty interval: undo
      return;
    }
    if (tMin !== (row.tMin ?? null) || tMax !== (row.tMax ?? null)) setTRange(row.id, tMin, tMax);
  };
  const box = (which: 'tMin' | 'tMax') => (
    <input
      key={`${which}${row[which] ?? ''}`}
      className="vf-bound"
      defaultValue={row[which] == null ? '' : fmtT(row[which]!)}
      placeholder={fmtT(which === 'tMin' ? defMin : defMax)}
      onBlur={commit(which)}
      onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }}
      aria-label={`${param} ${which === 'tMin' ? 'from' : 'to'}`}
      title="Numbers or multiples of π (2pi, -pi/2). Leave empty for 0 … 2π."
    />
  );
  return (
    <div className="vf-t-row">
      {box('tMin')}
      <span className="vf-t-le">≤</span>
      <span className="vf-t-param">{param}</span>
      <span className="vf-t-le">≤</span>
      {box('tMax')}
    </div>
  );
}

/** a = 2: a slider from −10 to 10 (widened to include the value), writing back into the line. */
function Slider({ row, value }: { row: Row; value: number }) {
  const [span, setSpan] = useState(() => Math.max(10, Math.ceil(Math.abs(value))));
  const lhs = row.latex.slice(0, row.latex.indexOf('='));
  return (
    <div className="vf-slider">
      <span className="vf-slider-end">{-span}</span>
      <input
        type="range" min={-span} max={span} step={span / 200} value={value}
        onChange={(e) => {
          const v = +(+e.target.value).toFixed(2);
          if (Math.abs(v) > span) setSpan(Math.ceil(Math.abs(v)));
          useStore.getState().setLatex(row.id, `${lhs}=${v}`);
        }}
        aria-label={`Value of ${lhs}`}
      />
      <span className="vf-slider-end">{span}</span>
      <span className="vf-slider-value">{fmtNum(value)}</span>
    </div>
  );
}
