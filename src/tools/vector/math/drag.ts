// Dragging a constant vector on the plane rewrites its line, as dragging a number does in the
// complex grapher: only a line whose value is written out in numbers (a = (2, 1), b = 2î − ĵ, also
// with fractions) can be dragged; a = 2b or a = (t, 1) are worked out from something else.

/** How the value is written, so a drag keeps it: (x, y[, z]) or x î + y ĵ [+ z k̂]. */
export type VectorForm = 'tuple' | 'units';
export type VectorDrag = { lhs: string; form: VectorForm };

/** The parts of a numeric value: numbers, signs, brackets, fractions, unit vectors. */
const LITERAL = /\\left|\\right|\\frac|\\dfrac|\\u[ijk](?![a-zA-Z])|[\d.+\-,(){}\s]/g;

/** lhs and form of a line `name = numeric value`, or null if it can't be dragged. */
export function vectorDrag(latex: string): VectorDrag | null {
  const parts = latex.split('=');
  if (parts.length !== 2) return null;
  const [lhs, rhs] = parts;
  if (!/\d/.test(rhs) || rhs.replace(LITERAL, '') !== '') return null;
  return { lhs: lhs.trim(), form: /\\u[ijk]/.test(rhs) ? 'units' : 'tuple' };
}

/** A tidy step for the zoom (about a pixel or two on screen), and a number rounded to it. */
const rounder = (scale: number) => {
  const unit = Math.pow(10, Math.floor(Math.log10(6 / scale)));
  const d = Math.max(0, -Math.floor(Math.log10(unit) + 1e-9));
  return (t: number) => +(Math.round(t / unit) * unit).toFixed(d) || 0;
};
/** A component kept as it was (z when dragging on the plane): plain, without float noise. */
const keep = (t: number) => +t.toPrecision(12) || 0;

/** A probe line, div(F)(1, 2), with its point moved to (x, y[, z]): the last bracket of the line
 *  rewritten, x, y rounded for the zoom. */
export function probeLatex(latex: string, x: number, y: number, z: number | null, scale: number) {
  const r = rounder(scale);
  const c = [r(x), r(y), ...(z === null ? [] : [keep(z)])].join(',');
  const fenced = /\\left\((?:(?!\\left\().)*\\right\)\s*$/;
  if (fenced.test(latex)) return latex.replace(fenced, `\\left(${c}\\right)`);
  return latex.replace(/\([^()]*\)\s*$/, `\\left(${c}\\right)`);
}

/** The line with its value set to (x, y[, z]) in the same form; x, y rounded for the zoom (px per unit). */
export function vectorLatex(drag: VectorDrag, x: number, y: number, z: number | null, scale: number): string {
  const r = rounder(scale);
  const c = [r(x), r(y), ...(z === null ? [] : [keep(z)])];
  let value: string;
  if (drag.form === 'tuple') value = `\\left(${c.join(',')}\\right)`;
  else {
    const terms = c.flatMap((v, k) => (v === 0 ? [] : [{ v, u: `\\u${'ijk'[k]}` }]));
    if (!terms.length) terms.push({ v: 0, u: '\\ui' }, { v: 0, u: '\\uj' });
    value = terms
      .map(({ v, u }, k) => {
        const mag = Math.abs(v) === 1 ? '' : `${Math.abs(v)}`;
        return `${v < 0 ? '-' : k ? '+' : ''}${mag}${u}`;
      })
      .join('');
  }
  return `${drag.lhs}=${value}`;
}
