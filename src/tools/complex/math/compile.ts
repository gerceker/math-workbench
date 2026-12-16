// Turns the expression list (LaTeX from MathLive) into evaluable complex functions.
// Parsing: @cortex-js/compute-engine (LaTeX -> MathJSON). Arithmetic: complex.js.
//
// Line forms:
//   a = 2i + 3        constant              -> value shown (real literal -> slider)
//   w = az^2          relation for the output w -> always plotted; any number of lines may use w
//   f(z) = z^2 + 1    function definition   -> plotted (one parameter), callable as f(...)
//   az^2              bare expression       -> plotted if it depends on z, else value shown
//   z = cos(t)+i sin(t)  parametric curve   -> also z(s) = …, or a bare expression in t
//   y = Re(ζ(x))      real graph            -> x is a real number here; drawn where y is real
import { ComputeEngine } from '@cortex-js/compute-engine';
import type { ConstantId } from '../../../shared/constants';
import { openFences } from '../../../shared/latex';
import Complex from 'complex.js';
import { erf, erfc, factorial, gamma, zeta } from './special';

type Json = unknown;
type Env = Record<string, Complex>;
type Fn = (env: Env) => Complex;
type Part = { fn: Fn; z: boolean; local: boolean; value?: Complex };

export type LineResult =
  | { kind: 'empty' }
  /** missing: names the line uses that no line defines (and that a = … could define), with
   *  their LaTeX, for one-click definitions. */
  | { kind: 'error'; error: string; missing?: { name: string; latex: string; label: string }[] }
  | { kind: 'value'; value: Complex; name?: string; lhsLatex?: string; slider: boolean; constant: boolean }
  | { kind: 'plot'; label: string; fn: (x: number, y: number) => Complex }
  | { kind: 'funcdef'; name: string }
  | { kind: 'curve'; label: string; name: string; param: string; fn: (t: number) => Complex }
  /** div(w)(p) or curl(w)(p): a ∇·F or ∇×F probe at the point p of the field of w (`of`). `head` is
   *  the line up to the point, div(w), as typed (to rewrite the line when the probe is dragged);
   *  `constant`: p is a number. */
  | { kind: 'op'; op: 'div' | 'curl'; of: string; at: Complex; head: string; constant: boolean }
  /** div(w) or curl(w): ∇·F or ∇×F of the field of w over the whole plane, a heat map in Vector mode. */
  | { kind: 'opField'; op: 'div' | 'curl'; of: string }
  /** axis 'y': y = f(x); axis 'x': x = f(y) (fn takes y). x = 2 is a vertical line. */
  | { kind: 'graph'; label: string; axis: 'x' | 'y'; fn: (u: number) => Complex }
  /** An equation of real numbers, x² + y² = 1 or |z − 1| = 2: the curve where fn(x, y), the difference
   *  of its sides, is 0. */
  | { kind: 'implicit'; label: string; fn: (x: number, y: number) => number };

const ce = new ComputeEngine();

const CONSTANTS: Record<string, Complex> = {
  i: Complex.I,
  ImaginaryUnit: Complex.I,
  e: new Complex(Math.E, 0),
  ExponentialE: new Complex(Math.E, 0),
  Pi: new Complex(Math.PI, 0),
  EulerGamma: new Complex(0.5772156649015329, 0), // γ, the Euler–Mascheroni constant
  tau: new Complex(2 * Math.PI, 0), // τ = 2π
  phi: new Complex((1 + Math.sqrt(5)) / 2, 0), // ϕ, the golden ratio
};
const RESERVED = new Set(['i', 'e', 'z', 'x', 'y', 'Pi', 'ImaginaryUnit', 'ExponentialE', 'EulerGamma', 'tau', 'phi']);
// The constants that can be turned off in the settings (shared/constants.ts), by the names they are
// read as; off, Compute Engine's names become plain ones (Pi → pi), names for the user to define.
const CONSTANT_ID: Record<string, ConstantId> = { e: 'e', ExponentialE: 'e', Pi: 'pi', EulerGamma: 'gamma', tau: 'tau', phi: 'phi' };
const PLAIN: Record<string, string> = { Pi: 'pi', ExponentialE: 'e', EulerGamma: 'gamma' };
/** The constants turned off, for the compileProgram call under way (and the parsing it does). */
let constantsOff: ReadonlySet<string> = new Set();
const isOff = (name: string) => name in CONSTANT_ID && constantsOff.has(CONSTANT_ID[name]);
const constantOf = (name: string) => (isOff(name) ? undefined : CONSTANTS[name]);
// \varphi is read as GoldenRatio, \phi as phi: both are ϕ here.
const withNames = (j: Json): Json =>
  typeof j === 'string' ? (j === 'GoldenRatio' ? 'phi' : isOff(j) && PLAIN[j] ? PLAIN[j] : j) : Array.isArray(j) ? j.map(withNames) : j;
// The input variables: z, and its parts x = Re z, y = Im z (so z = x + iy).
const INPUT_ERRORS: Record<string, string> = {
  z: 'z is the input variable and can’t be redefined',
  x: 'x is the input’s real part (z = x + iy) and can’t be redefined',
  y: 'y is the input’s imaginary part (z = x + iy) and can’t be redefined',
};
const BUILTIN_FUNCTION_NAMES = new Set(['Gamma', 'zeta']);
// Output variable: "w = …" states the plotted relation (like y = … in a 2D grapher), it doesn't define w.
const OUTPUT = 'w';

const UNARY: Record<string, (a: Complex) => Complex> = {
  Sin: (a) => a.sin(), Cos: (a) => a.cos(), Tan: (a) => a.tan(),
  Cot: (a) => a.cot(), Sec: (a) => a.sec(), Csc: (a) => a.csc(),
  Sinh: (a) => a.sinh(), Cosh: (a) => a.cosh(), Tanh: (a) => a.tanh(),
  Arcsin: (a) => a.asin(), Arccos: (a) => a.acos(), Arctan: (a) => a.atan(),
  Coth: (a) => a.coth(), sech: (a) => a.sech(), csch: (a) => a.csch(),
  Arccot: (a) => a.acot(), Arcsec: (a) => a.asec(), Arccsc: (a) => a.acsc(),
  arccot: (a) => a.acot(), arcsec: (a) => a.asec(), arccsc: (a) => a.acsc(),
  arsinh: (a) => a.asinh(), arcosh: (a) => a.acosh(), artanh: (a) => a.atanh(),
  arcsch: (a) => a.acsch(), arsech: (a) => a.asech(), arcoth: (a) => a.acoth(),
  arcsinh: (a) => a.asinh(), arccosh: (a) => a.acosh(), arctanh: (a) => a.atanh(),
  Arsinh: (a) => a.asinh(), Arcosh: (a) => a.acosh(), Artanh: (a) => a.atanh(),
  Exp: (a) => a.exp(), Ln: (a) => a.log(),
  // MathJSON's Log is base 10 (\log, \log_{10}); Lb is base 2. A general base is handled in node().
  Log: (a) => a.log().div(Math.LN10), Lb: (a) => a.log().div(Math.LN2),
  Sqrt: (a) => a.sqrt(), Abs: (a) => new Complex(a.abs(), 0),
  Argument: (a) => new Complex(a.arg(), 0), Arg: (a) => new Complex(a.arg(), 0),
  Re: (a) => new Complex(a.re, 0), Real: (a) => new Complex(a.re, 0), real: (a) => new Complex(a.re, 0),
  Im: (a) => new Complex(a.im, 0), Imaginary: (a) => new Complex(a.im, 0), imag: (a) => new Complex(a.im, 0),
  conj: (a) => a.conjugate(), Conjugate: (a) => a.conjugate(),
  OverBar: (a) => a.conjugate(), Superstar: (a) => a.conjugate(),
  Negate: (a) => a.neg(),
  Gamma: gamma, Factorial: factorial, zeta, Zeta: zeta, erf, Erf: erf, erfc, Erfc: erfc,
};
// Symbols that act as functions when written next to an argument, e.g. \operatorname{Re}(z), \exp z.
const CALLABLE_SYMBOLS = new Set([
  'Re', 'Im', 'real', 'imag', 'Exp', 'Argument', 'conj', 'Conjugate', 'Real', 'Imaginary', 'Arg', 'Gamma', 'zeta', 'erf', 'erfc', 'Erf', 'Erfc',
  'sech', 'csch', 'arccot', 'arcsec', 'arccsc', 'arsinh', 'arcosh', 'artanh', 'arcsch', 'arsech', 'arcoth',
  'arcsinh', 'arccosh', 'arctanh',
]);
// \sin^{-1} and friends arrive as ["Apply", ["InverseFunction", "Sin"], x].
const INVERSE: Record<string, (a: Complex) => Complex> = {
  Sin: (a) => a.asin(), Cos: (a) => a.acos(), Tan: (a) => a.atan(),
  Csc: (a) => a.acsc(), Sec: (a) => a.asec(), Cot: (a) => a.acot(),
  Sinh: (a) => a.asinh(), Cosh: (a) => a.acosh(), Tanh: (a) => a.atanh(),
  Coth: (a) => a.acoth(),
};

const K = (c: Complex): Part => ({ fn: () => c, z: false, local: false, value: c });
function mk(fn: Fn, parts: Part[]): Part {
  const z = parts.some((p) => p.z);
  const local = parts.some((p) => p.local);
  if (!z && !local) return K(fn({}));
  return { fn, z, local };
}

// Derivatives are computed numerically, so they work for every function (ζ, Γ, user functions):
//  - first derivative: a 4-point central difference along the real direction, error O(h⁴);
//  - n-th derivative: Cauchy's integral formula f⁽ⁿ⁾(u) = n!/(2πi) ∮ f(ζ)/(ζ−u)ⁿ⁺¹ dζ on a small
//    circle, by the trapezoid rule, which converges geometrically for analytic functions.
// Both divide differences of function values by a small step, so the values' rounding errors
// (relative size ~1e-13, allowing for the error of the function itself) come out magnified. A
// result below that noise level is round-off, not signal: it is set to exactly 0, part by part.
// Otherwise d³/dz³ z² (= 0) would come out as specks of 1e-13 whose random angles paint the
// surface in random colours, and d/dz z would be 1 + 1e-14 i instead of 1.
const CAUCHY_N = 24;
const VALUE_NOISE = 1e-13;
function denoise(v: Complex, noise: number): Complex {
  if (!(noise > 0) || !isFinite(noise)) return v;
  const re = Math.abs(v.re) < noise ? 0 : v.re, im = Math.abs(v.im) < noise ? 0 : v.im;
  return re === v.re && im === v.im ? v : new Complex(re, im);
}
const sizeOf = (vs: Complex[]) => vs.reduce((m, v) => Math.max(m, Math.hypot(v.re, v.im)), 0);

function derivative(g: (u: Complex) => Complex, u: Complex, n: number): Complex {
  const scale = Math.max(1, u.abs());
  if (n === 1) {
    const h = 1e-3 * scale;
    const [m2, m1, p1, p2] = [-2, -1, 1, 2].map((k) => g(u.add(k * h, 0)));
    const d = m2.sub(p2).add(p1.sub(m1).mul(8)).div(12 * h);
    // (1 + 8 + 8 + 1)/12 = 1.5 times the noise of a value, divided by h; with a safety factor 4.
    return denoise(d, (4 * 1.5 * VALUE_NOISE * sizeOf([m2, m1, p1, p2])) / h);
  }
  const r = 0.05 * scale;
  let sum = new Complex(0, 0), size = 0;
  for (let k = 0; k < CAUCHY_N; k++) {
    const th = (2 * Math.PI * k) / CAUCHY_N;
    // f(u + r e^{iθ}) e^{−inθ}
    const f = g(u.add(new Complex(r * Math.cos(th), r * Math.sin(th))));
    size = Math.max(size, Math.hypot(f.re, f.im));
    sum = sum.add(f.mul(new Complex(Math.cos(-n * th), Math.sin(-n * th))));
  }
  let fact = 1;
  for (let k = 2; k <= n; k++) fact *= k;
  const k = fact / Math.pow(r, n);
  return denoise(sum.mul(k / CAUCHY_N), 4 * VALUE_NOISE * size * k);
}

const PARTIAL_ORDER = 'Partial derivatives (∂/∂x, ∂/∂y, ∂/∂r, ∂/∂θ) go up to the second order';
/** Partial derivatives along dir (∂/∂x, ∂/∂y, and ∂/∂r, ∂/∂θ in steps of r or θ), order 1 or 2, by central differences. */
function partial(g: (u: Complex) => Complex, u: Complex, dir: Complex, n: number): Complex {
  const scale = Math.max(1, u.abs());
  if (n === 1) {
    const h = 1e-3 * scale;
    const [m2, m1, p1, p2] = [-2, -1, 1, 2].map((k) => g(u.add(dir.mul(k * h))));
    const d = m2.sub(p2).add(p1.sub(m1).mul(8)).div(12 * h);
    return denoise(d, (4 * 1.5 * VALUE_NOISE * sizeOf([m2, m1, p1, p2])) / h);
  }
  if (n === 2) {
    const h = 1e-4 * scale;
    const [a, b, c] = [g(u.add(dir.mul(h))), g(u), g(u.sub(dir.mul(h)))];
    return denoise(a.sub(b.mul(2)).add(c).div(h * h), (4 * 4 * VALUE_NOISE * sizeOf([a, b, c])) / (h * h));
  }
  throw new Error(PARTIAL_ORDER);
}

// Integrals are computed by composite 5-point Gauss–Legendre quadrature: exact for polynomials of
// degree 9 on each panel, so smooth integrands converge very fast.
const GL_X = [-0.906179845938664, -0.5384693101056831, 0, 0.5384693101056831, 0.906179845938664];
const GL_W = [0.2369268850561891, 0.4786286704993665, 0.5688888888888889, 0.4786286704993665, 0.2369268850561891];
/** Nodes and weights on [a, b] with `panels` equal panels. */
function gaussNodes(a: number, b: number, panels: number) {
  const ts: number[] = [], ws: number[] = [];
  const h = (b - a) / panels;
  for (let p = 0; p < panels; p++) {
    const mid = a + (p + 0.5) * h;
    for (let k = 0; k < 5; k++) { ts.push(mid + (GL_X[k] * h) / 2); ws.push((GL_W[k] * h) / 2); }
  }
  return { ts, ws };
}
const CONTOUR_PANELS = 120; // 600 nodes along a curve
const SEGMENT_PANELS = 24; // 120 nodes along a straight segment (cheap enough to plot w = ∫_0^z …)
const SEGMENT_NODES = gaussNodes(0, 1, SEGMENT_PANELS);

const isArr = (j: Json): j is Json[] => Array.isArray(j);
const head = (j: Json) => (isArr(j) ? j[0] : undefined);

function normalizeLatex(s: string) {
  return openFences(s)
    .replace(/\\left\\vert|\\left\\lvert|\\lvert/g, '\\left|')
    .replace(/\\right\\vert|\\right\\rvert|\\rvert/g, '\\right|')
    .replace(/\\placeholder\{\}/g, '')
    // MathLive turns a typed dt, dx, dy into its differential-d command: a plain d to us.
    .replace(/\\differentialD\s*/g, 'd')
    // Compute Engine reads arcoth as Arccot; spell it as an inverse so it means artanh(1/z).
    .replace(/\\operatorname\{ar(c?)coth\}/g, '\\coth^{-1}')
    .trim();
}

function parse(latex: string): Json {
  const json = ce.parse(latex, { canonical: false }).json;
  const err = findError(json);
  if (err) throw new Error(err);
  return withNames(json);
}
function findError(j: Json): string | null {
  if (!isArr(j)) return null;
  if (j[0] === 'Error') {
    const code = typeof j[1] === 'string' ? j[1].replace(/'/g, '') : 'syntax error';
    return humanError(code);
  }
  for (const c of j.slice(1)) {
    const e = findError(c);
    if (e) return e;
  }
  return null;
}
function humanError(code: string) {
  const map: Record<string, string> = {
    'missing': 'Incomplete expression',
    'expected-expression': 'Incomplete expression',
    'unexpected-command': 'Unknown command',
    'expected-closing-delimiter': 'Missing closing bracket',
    'unexpected-closing-delimiter': 'Unexpected closing bracket',
    'expected-open-delimiter': 'Missing opening bracket',
  };
  return map[code] || `Can’t read this (${code})`;
}

// Split at a top-level "=" (outside of braces).
function splitEquals(latex: string): [string, string] | null {
  let depth = 0;
  const hits: number[] = [];
  for (let k = 0; k < latex.length; k++) {
    const ch = latex[k];
    if (ch === '{') depth++;
    else if (ch === '}') depth--;
    else if (ch === '=' && depth === 0) hits.push(k);
  }
  if (hits.length > 1) throw new Error('Only one “=” is allowed');
  if (!hits.length) return null;
  return [latex.slice(0, hits[0]).trim(), latex.slice(hits[0] + 1).trim()];
}

// a, w, a_1  ->  name
function symbolName(j: Json): string | null {
  if (typeof j === 'string' && /^[A-Za-z]+$/.test(j)) return j;
  if (head(j) === 'At' || head(j) === 'Subscript') {
    const [, base, sub] = j as Json[];
    if (typeof base === 'string' && (typeof sub === 'number' || typeof sub === 'string')) return `${base}_${sub}`;
  }
  return null;
}

const SUBSCRIPT = '₀₁₂₃₄₅₆₇₈₉';
/** C_1 -> C₁ (a name as text). */
export const prettyName = (name: string) =>
  /_\d+$/.test(name) ? name.replace(/_(\d+)$/, (_, d: string) => d.replace(/\d/g, (c) => SUBSCRIPT[+c])) : name.replace(/_(.+)$/, '_$1');

/** The default curve names, in order: C, C_1, C_2, … */
export function* curveNameSequence() {
  yield 'C';
  for (let k = 1; ; k++) yield `C_${k}`;
}

/** Whether s appears free in j: not as the bound variable of an integral, nor as a part of t_1. */
function mentions(j: Json, s: string): boolean {
  if (j === s) return true;
  if (!Array.isArray(j)) return false;
  const h = j[0];
  if ((h === 'Subscript' || h === 'At') && symbolName(j)) return false;
  if ((h === 'Integrate' || h === 'CircularIntegrate') && head(j[2]) === 'Tuple') {
    const [, hold, lower, upper] = j[2] as Json[];
    const v = head(hold) === 'Hold' ? (hold as Json[])[1] : hold;
    if (v === s) return [lower, upper].some((x) => x !== undefined && mentions(x, s));
  }
  return j.slice(1).some((x) => mentions(x, s)) || (typeof h !== 'string' && mentions(h, s));
}

/** Names in use (a = …, f(z) = …, C_1 = …, and the default names of unnamed curves), for
 *  naming a new curve without renaming the others. */
export function definedNames(latexes: string[]): Set<string> {
  const out = new Set<string>();
  const defs = latexes.map((l) => { try { return parseLine(normalizeLatex(l)); } catch { return null; } });
  for (const d of defs) if (d && d.kind !== 'expr' && d.kind !== 'equation') out.add(d.name);
  const tDefined = defs.some((d) => d?.kind === 'assign' && d.name === 't');
  const names = curveNameSequence();
  for (const d of defs) {
    if (!d || d.kind === 'equation' || !(d.kind === 'expr' ? !tDefined && mentions(d.expr, 't') : d.name === 'z')) continue;
    let n = names.next().value as string;
    while (out.has(n)) n = names.next().value as string;
    out.add(n);
  }
  return out;
}

type Def =
  | { kind: 'expr'; expr: Json }
  | { kind: 'assign'; name: string; lhsLatex: string; expr: Json }
  | { kind: 'func'; name: string; params: string[]; expr: Json }
  /** lhs = rhs, the left side not a name or a function: an equation of a curve, x² + y² = 1. */
  | { kind: 'equation'; lhs: Json; expr: Json };

function parseLhs(lhsLatex: string): { kind: 'assign'; name: string } | { kind: 'func'; name: string; params: string[] } {
  const j = parse(lhsLatex);
  const name = symbolName(j);
  if (name) return { kind: 'assign', name };
  // f(z) -> ["InvisibleOperator", "f", ["Delimiter", "z" | ["Sequence", ...]]]
  if (head(j) === 'InvisibleOperator' && isArr(j) && j.length === 3 && head(j[2]) === 'Delimiter') {
    const fname = symbolName(j[1]);
    const inner = (j[2] as Json[])[1];
    const raw = head(inner) === 'Sequence' ? (inner as Json[]).slice(1) : [inner];
    const params = raw.map(symbolName);
    if (fname && params.length && params.every(Boolean)) return { kind: 'func', name: fname, params: params as string[] };
  }
  throw new Error('Left side should be a name (a = …) or a function (f(z) = …)');
}

function parseLine(latex: string): Def {
  const parts = splitEquals(latex);
  if (!parts) return { kind: 'expr', expr: parse(latex) };
  const [lhs, rhs] = parts;
  if (!lhs) throw new Error('Missing name before “=”');
  if (!rhs) throw new Error('Missing expression after “=”');
  const expr = parse(rhs);
  let L: ReturnType<typeof parseLhs>;
  try { L = parseLhs(lhs); } catch { return { kind: 'equation', lhs: parse(lhs), expr }; }
  return L.kind === 'assign' ? { ...L, lhsLatex: lhs, expr } : { ...L, expr };
}

/** tRanges[i]: the t interval of line i (its own, or the default), for contour integrals ∫_b. */
export type TRange = { tMin: number; tMax: number };
// (∇·w)(p), (∇×w)(p), also ∇·(w)(p), div(w)(p), ∇·w(p), typed in any of the ways MathLive may write
// them: the field (a function's name), then the point. ∇·w alone (the whole field) and the earlier
// div(p) are told apart, to say what to write.
const OP_WORD = /^(\\operatorname\{(?:\\mathrm\{)?(div|curl)\}?\}|\\mathrm\{(div|curl)\}|(div|curl)|\\nabla\s*(\\cdot|\\times))\s*/;
const OP_NAME = /^(?:\\left\(|\()\s*([A-Za-z](?:_\{?[A-Za-z0-9]+\}?)?|\\[a-zA-Z]+)\s*(?:\\right\)|\))\s*/;
const OP_BARE = /^(?!\\left|\\right)([A-Za-z](?:_\{?[A-Za-z0-9]+\}?)?|\\[a-zA-Z]+)\s*(?=\\left\(|\(|$)/;
const OP_POINT = /^(?:\\left\(|\()(.*?)(?:\\right\)|\))$/;
const OP_GROUP = /^(?:\\left\(|\()\s*(.*?)\s*(?:\\right\)|\))\s*(?=\\left\(|\()/;
/** `head`: the line up to the point, as typed, to rewrite the point when the probe is dragged. */
type OpLine = { op: 'div' | 'curl'; head: string; of: string | null; ofLatex: string; arg: string | null };
function opLine(latex: string): OpLine | null {
  // (∇·w)(p): the operator and field in brackets, then the point.
  const g = OP_GROUP.exec(latex);
  if (g) {
    const inner = opLine(g[1]);
    const p = OP_POINT.exec(latex.slice(g[0].length));
    if (inner && inner.of !== null && inner.arg === null && p) return { ...inner, head: g[0].trimEnd(), arg: p[1].trim() };
  }
  // (∇·w) alone: the whole field.
  const whole = OP_POINT.exec(latex);
  if (whole) { const inner = opLine(whole[1].trim()); if (inner && inner.arg === null) return inner; }
  const m = OP_WORD.exec(latex);
  if (!m) return null;
  const w = m[2] ?? m[3] ?? m[4];
  const op = w ? (w as 'div' | 'curl') : m[5] === '\\cdot' ? 'div' : 'curl';
  let rest = latex.slice(m[0].length);
  // ∇·(w)(p), or ∇·w(p) and ∇·w with the name bare.
  const n = OP_NAME.exec(rest) ?? OP_BARE.exec(rest);
  let of: string | null = null;
  const ofLatex = n?.[1] ?? '';
  if (n) { of = n[1].replace(/^\\/, '').replace(/_\{?([A-Za-z0-9]+)\}?$/, '_$1'); rest = rest.slice(n[0].length); }
  const head = latex.slice(0, latex.length - rest.length).trimEnd();
  if (!rest.trim()) return of ? { op, head, of, ofLatex, arg: null } : null;
  const p = OP_POINT.exec(rest);
  return p ? { op, head, of, ofLatex, arg: p[1].trim() } : null;
}

/** A probe line of an earlier version, div(p) or curl(a) (a point), as this version writes it:
 *  (∇·w)(p), (∇×w)(a). Other lines are unchanged. (Run once on saved lines: ∇·f is now a field.) */
export function upgradeOpLatex(latex: string) {
  const o = opLine(latex.trim());
  if (!o) return latex;
  const point = o.of === null ? o.arg : o.arg === null && o.of !== 'w' ? o.ofLatex : null;
  return point ? `\\left(\\nabla${o.op === 'div' ? '\\cdot' : '\\times'} w\\right)\\left(${point}\\right)` : latex;
}

/** The name a surface line gives its field, from its label: w, f(z) → f. */
export const plotName = (label: string) => label.replace(/\(.*$/, '');

export function compileProgram(latexes: string[], tRanges: (TRange | undefined)[] = [], off: readonly string[] = []): LineResult[] {
  constantsOff = new Set(off);
  type Line = {
    latex: string; index: number; empty?: boolean; error?: string; def?: Def; op?: { op: 'div' | 'curl'; head: string; of: string };
    field?: { op: 'div' | 'curl'; of: string };
  };
  const lines: Line[] = latexes.map((l, index) => {
    const latex = normalizeLatex(l), o = opLine(latex);
    if (!o) return { latex, index };
    const sym = o.op === 'div' ? '∇·' : '∇×';
    if (o.of === null) return { latex: '', index, error: `Write the field, then the point: (${sym}w)(${o.arg || '1+i'}) is ${sym}F of w at that point` };
    if (o.arg === null) return { latex: '', index, field: { op: o.op, of: o.of } };
    if (!o.arg) return { latex: '', index, error: `Write a point: (${sym}${o.of})(1+i)` };
    return { latex: o.arg, index, op: { op: o.op, head: o.head, of: o.of } };
  });

  for (const L of lines) {
    if (L.error || L.field) continue;
    if (!L.latex) { L.empty = true; continue; }
    try { L.def = parseLine(L.latex); } catch (e) { L.error = (e as Error).message; }
  }

  const vars = new Map<string, Line>();
  const funcs = new Map<string, Line>();
  // Curves with a name: C_1 = … in t (named here), and the unnamed ones (z = …, a bare
  // expression in t) named C, C_1, C_2, … in order, skipping names in use. ∫_C uses the name.
  type CurveDef = { line: Line; param: string; expr: Json };
  const curveDefs = new Map<string, CurveDef>();
  const lineCurve = new Map<Line, string>();
  const tDefined = lines.some((L) => L.def?.kind === 'assign' && L.def.name === 't');
  for (const L of lines) {
    const d = L.def;
    if (!d || L.error || d.kind === 'expr' || d.kind === 'equation') continue;
    if (d.kind === 'assign' && d.name === OUTPUT) continue; // a relation, not a definition
    if (d.name === 'z' && (d.kind === 'assign' || d.params.length === 1)) continue; // a parametric curve
    if ((d.name === 'y' || d.name === 'x') && d.kind === 'assign') continue; // a graph y = f(x) or x = f(y)
    if (d.kind === 'func' && d.name === 'z') { L.error = 'A curve has one parameter: z(t) = …'; continue; }
    if (d.kind === 'func' && d.name === OUTPUT) {
      L.error = 'w is the output variable: write w = …';
      continue;
    }
    if (BUILTIN_FUNCTION_NAMES.has(d.name)) {
      L.error = `“${d.name === 'Gamma' ? 'Γ' : 'ζ'}” is a built-in function`;
      continue;
    }
    if (RESERVED.has(d.name) && !isOff(d.name)) {
      const shown: Record<string, string> = { Pi: 'π', EulerGamma: 'γ', tau: 'τ', phi: 'ϕ', ImaginaryUnit: 'i', ExponentialE: 'e' };
      const own = d.name in CONSTANT_ID ? ': turn it off in the settings to use it as a name' : '';
      L.error = INPUT_ERRORS[d.name] ?? `“${shown[d.name] ?? d.name}” is a built-in constant${own}`;
      continue;
    }
    if (d.kind === 'func' && new Set(d.params).size !== d.params.length) { L.error = 'Parameter names must differ'; continue; }
    const existing = vars.get(d.name) || funcs.get(d.name) || curveDefs.get(d.name)?.line;
    if (existing) {
      const msg = `“${prettyName(d.name)}” is defined more than once`;
      existing.error = existing.error || msg;
      L.error = msg;
      continue;
    }
    if (d.kind === 'assign' && !tDefined && mentions(d.expr, 't')) {
      curveDefs.set(d.name, { line: L, param: 't', expr: d.expr });
      lineCurve.set(L, d.name);
      continue;
    }
    (d.kind === 'assign' ? vars : funcs).set(d.name, L);
  }
  {
    const names = curveNameSequence();
    const free = () => {
      for (;;) {
        const n = names.next().value as string;
        if (!vars.has(n) && !funcs.has(n) && !curveDefs.has(n)) return n;
      }
    };
    for (const L of lines) {
      const d = L.def;
      if (!d || L.error) continue;
      if (d.kind === 'equation') continue;
      const zCurve = d.kind !== 'expr' && d.name === 'z' && (d.kind === 'assign' || d.params.length === 1);
      if (!zCurve && !(d.kind === 'expr' && !tDefined && mentions(d.expr, 't'))) continue;
      const name = free();
      curveDefs.set(name, { line: L, param: d.kind === 'func' ? d.params[0] : 't', expr: d.expr });
      lineCurve.set(L, name);
    }
  }

  // While looking for all the undefined names of a line, the ones found so far count as 1.
  const assumed = new Set<string>();
  const ONE = new Complex(1, 0);
  const varState = new Map<string, Part | 'visiting'>();
  const funcState = new Map<string, { params: string[]; body: Fn; z: boolean } | 'visiting'>();

  function compileVar(name: string): Part {
    const L = vars.get(name)!;
    if (L.error) throw new Error(`“${name}” has an error`);
    const st = varState.get(name);
    if (st === 'visiting') throw new Error(`“${name}” is defined in terms of itself`);
    if (st) return st;
    varState.set(name, 'visiting');
    try {
      const r = node((L.def as { expr: Json }).expr, null);
      varState.set(name, r);
      return r;
    } catch (e) { varState.delete(name); throw e; }
  }

  function compileFunc(name: string) {
    const L = funcs.get(name)!;
    if (L.error) throw new Error(`“${name}” has an error`);
    const st = funcState.get(name);
    if (st === 'visiting') throw new Error(`“${name}” can’t call itself`);
    if (st) return st;
    funcState.set(name, 'visiting');
    try {
      const d = L.def as Extract<Def, { kind: 'func' }>;
      const r = node(d.expr, new Set(d.params));
      const out = { params: d.params, body: r.fn, z: r.z };
      funcState.set(name, out);
      return out;
    } catch (e) { funcState.delete(name); throw e; }
  }

  /** r and θ are the polar coordinates of z where no line defines them (r = 1 as a slider wins). */
  function isPolar(name: string) {
    return (name === 'r' || name === 'theta') && !vars.has(name) && !funcs.has(name) && !curveDefs.has(name);
  }

  function symbol(name: string, params: Set<string> | null): Part {
    if (params?.has(name)) return { fn: (env) => env[name], z: false, local: true };
    if (name === 'z') return { fn: (env) => env.z, z: true, local: false };
    if (name === 'x') return { fn: (env) => new Complex(env.z.re, 0), z: true, local: false };
    if (name === 'y') return { fn: (env) => new Complex(env.z.im, 0), z: true, local: false };
    // r and θ: the polar coordinates of z, |z| and arg z in (−π, π], unless a line defines them.
    if (isPolar(name)) {
      return name === 'r'
        ? { fn: (env) => new Complex(env.z.abs(), 0), z: true, local: false }
        : { fn: (env) => new Complex(env.z.arg(), 0), z: true, local: false };
    }
    const c = constantOf(name);
    if (c) return K(c);
    if (vars.has(name)) return compileVar(name);
    if (name === OUTPUT) throw new Error('w is the output variable, so it can’t be used inside an expression');
    if (funcs.has(name)) throw new Error(`${name} is a function: write ${name}(…)`);
    if (curveDefs.has(name)) throw new Error(`${prettyName(name)} is a curve: integrate along it with ∫_${prettyName(name)} … dz`);
    if (name === 't') throw new Error('t is the parameter of a curve: write z = … in terms of t');
    if (assumed.has(name)) return K(ONE);
    throw new UndefinedName(name);
  }

  function callUser(name: string, args: Part[]): Part {
    const F = compileFunc(name);
    if (args.length !== F.params.length) {
      throw new Error(`${name} takes ${F.params.length} argument${F.params.length > 1 ? 's' : ''}`);
    }
    const ps = F.params, body = F.body, afs = args.map((a) => a.fn);
    const fn: Fn = (env) => {
      const e: Env = { z: env.z };
      for (let k = 0; k < ps.length; k++) e[ps[k]] = afs[k](env);
      return body(e);
    };
    return mk(fn, [{ fn, z: F.z, local: false }, ...args]);
  }

  function unary(f: (a: Complex) => Complex, a: Part): Part {
    const af = a.fn;
    return mk((env) => f(af(env)), [a]);
  }

  // Arguments of a call written as  f(a, b)  or  f x.
  function argsOf(j: Json, params: Set<string> | null): Part[] {
    if (head(j) === 'Delimiter') {
      const inner = (j as Json[])[1];
      if (head(inner) === 'Sequence') return (inner as Json[]).slice(1).map((x) => node(x, params));
      return [node(inner, params)];
    }
    return [node(j, params)];
  }

  function isCallable(j: Json): string | null {
    if (typeof j !== 'string') return null;
    if (funcs.has(j)) return j;
    if (CALLABLE_SYMBOLS.has(j)) return j;
    return null;
  }

  function call(name: string, args: Part[]): Part {
    if (funcs.has(name)) return callUser(name, args);
    if (args.length !== 1) throw new Error(`${name} takes one argument`);
    const f = UNARY[name];
    if (!f) throw new Error(`Unknown function ${name}`);
    return unary(f, args[0]);
  }

  // d/dv written as \frac{d}{dv} (or \frac{d^n}{dv^n}): ["Divide", "d" | ["Power","d",n],
  // ["InvisibleOperator", "d", v | ["Power", v, n]]]. Returns the variable and the order.
  const isD = (j: Json) => j === 'd' || j === 'd_upright';
  function dOperator(j: Json): { v: string; n: number } | null {
    if (head(j) !== 'Divide' || !isArr(j)) return null;
    const [, num, den] = j;
    let n = 1;
    if (isD(num)) n = 1;
    else if (head(num) === 'Power' && isD((num as Json[])[1]) && typeof (num as Json[])[2] === 'number') n = (num as Json[])[2] as number;
    else return null;
    if (head(den) !== 'InvisibleOperator' || !isArr(den) || den.length !== 3 || !isD(den[1])) return null;
    let v = den[2], m = 1;
    if (head(v) === 'Power' && typeof (v as Json[])[2] === 'number') { m = (v as Json[])[2] as number; v = (v as Json[])[1]; }
    if (typeof v !== 'string' || m !== n || !Number.isInteger(n) || n < 1 || n > 8) return null;
    return { v, n };
  }

  /** The n-th derivative of an expression with respect to v. */
  function derive(part: Part, v: string, n: number, params: Set<string> | null): Part {
    const f = part.fn;
    if (params?.has(v)) {
      // A parameter: t of a curve, x of a graph y = …, or a function's own parameter.
      if (!part.local) return K(new Complex(0, 0));
      const fn: Fn = (env) => derivative((u) => f({ ...env, [v]: u }), env[v], n);
      return { fn, z: part.z, local: true };
    }
    if (n > 2 && (v === 'x' || v === 'y' || isPolar(v))) throw new Error(PARTIAL_ORDER);
    if (v === 'z' || v === 'x' || v === 'y') {
      if (!part.z) return K(new Complex(0, 0));
      const fn: Fn = v === 'z'
        ? (env) => derivative((u) => f({ ...env, z: u }), env.z, n)
        : (env) => partial((u) => f({ ...env, z: u }), env.z, v === 'x' ? new Complex(1, 0) : new Complex(0, 1), n);
      return { fn, z: true, local: part.local };
    }
    if (isPolar(v)) {
      // d/dr along the ray through z, d/dθ around the circle |z| = r: f as a function of the one
      // coordinate, the other held, differentiated in steps of that coordinate.
      if (!part.z) return K(new Complex(0, 0));
      const fn: Fn = v === 'r'
        ? (env) => { const th = env.z.arg(); return partial((u) => f({ ...env, z: new Complex(u.re * Math.cos(th), u.re * Math.sin(th)) }), new Complex(env.z.abs(), 0), ONE, n); }
        : (env) => { const R = env.z.abs(); return partial((u) => f({ ...env, z: new Complex(R * Math.cos(u.re), R * Math.sin(u.re)) }), new Complex(env.z.arg(), 0), ONE, n); };
      return { fn, z: true, local: part.local };
    }
    if (v === 't') throw new Error('d/dt: t is only a variable in a curve (z = … in terms of t)');
    throw new Error(`d/d${v}: ${v} isn’t a variable here`);
  }

  /** f'(a), f''(a), …: the n-th derivative of the function f (yours or a built-in) at a. */
  function primeCall(name: string, n: number, args: Part[]): Part {
    if (args.length !== 1) throw new Error(`${name}′ takes one argument`);
    const a = args[0], af = a.fn;
    if (funcs.has(name)) {
      const F = compileFunc(name);
      if (F.params.length !== 1) throw new Error(`${name}′: only functions of one variable can be differentiated`);
      const p = F.params[0], body = F.body;
      const fn: Fn = (env) => derivative((u) => body({ z: env.z, [p]: u }), af(env), n);
      return mk(fn, [{ fn, z: F.z, local: false }, a]);
    }
    const g = UNARY[name];
    if (!g) throw new Error(`“${name}” is not a function`);
    return mk((env) => derivative(g, af(env), n), [a]);
  }

  // Contour integrals ∫_b f(z) dz (also ∮) along a curve b(t) = … defined in the list, over that
  // line's t interval: ∫ f(b(t)) b'(t) dt. The curve's points and the weights w_k = (Gauss weight)·b'(t_k)
  // are computed once, so the integral is just Σ w_k f(z_k).
  const contours = new Map<string, { zs: Complex[]; ws: Complex[] } | 'visiting'>();
  function contour(name: string) {
    const cached = contours.get(name);
    const shown = prettyName(name);
    if (cached === 'visiting') throw new Error(`∫_${shown} is used inside the curve ${shown} itself`);
    if (cached) return cached;
    contours.set(name, 'visiting');
    try {
      const out = contourOf(name, shown);
      contours.set(name, out);
      return out;
    } catch (e) { contours.delete(name); throw e; }
  }
  function contourOf(name: string, shown: string) {
    let path: (u: Complex) => Complex, index: number;
    const cd = curveDefs.get(name);
    if (cd) {
      const r = node(cd.expr, new Set([cd.param]));
      if (r.z) throw new Error(`∫_${shown}: the curve ${shown} depends on z; a curve depends only on ${cd.param}`);
      const p = cd.param, f = r.fn;
      path = (u) => f({ z: ZERO, [p]: u });
      index = cd.line.index;
    } else if (funcs.has(name)) {
      const F = compileFunc(name);
      if (F.params.length !== 1 || F.z) throw new Error(`∫_${shown}: ${shown} should be a curve ${shown}(t) = … in one parameter`);
      const p = F.params[0], body = F.body;
      path = (u) => body({ z: ZERO, [p]: u });
      index = funcs.get(name)!.index;
    } else {
      if (vars.has(name)) throw new Error(`∫_${shown}: ${shown} is a number; integrate along a curve, like ${shown} = e^(it)`);
      throw new Error(`∫_${shown}: no curve is called ${shown}. Curves without a name are C, C₁, C₂, … in order; or name one: ${shown} = e^(it)`);
    }
    const range = tRanges[index] ?? { tMin: 0, tMax: 2 * Math.PI };
    const { ts, ws } = gaussNodes(range.tMin, range.tMax, CONTOUR_PANELS);
    // b'(t) by a 4-point central difference with a step finer than derivative()'s: the curve is
    // evaluated directly (no noise from an outer function), so truncation is what matters.
    const speed = (t: number) => {
      const h = 2e-4 * Math.max(1, Math.abs(t));
      const at = (k: number) => path(new Complex(t + k * h, 0));
      return at(-2).sub(at(2)).add(at(1).sub(at(-1)).mul(8)).div(12 * h);
    };
    return {
      zs: ts.map((t) => path(new Complex(t, 0))),
      ws: ts.map((t, k) => speed(t).mul(ws[k])),
    };
  }

  /** ∫ integrand d(v) along a curve (lower only: its name) or a straight segment lower → upper. */
  function integral(integrand: Json, v: string, lower: Json, upper: Json | undefined, params: Set<string> | null): Part {
    // The integration variable is bound inside: compile with v as a parameter. Whether the result
    // still depends on the outer parameters (t of a curve, …) shows by compiling with v alone.
    let outerLocal = false;
    try { node(integrand, new Set([v])); } catch { outerLocal = !!params; }
    const inner = node(integrand, new Set([...(params ?? []), v]));
    const f = inner.fn;
    // x and y read the z of the environment: with v = z they are the parts of the bound z.
    const outerZ = v === 'z' ? false : inner.z;
    // One environment per evaluation of the integral, with the bound variable set node by node.
    const scope = (env: Env) => ({ ...env });
    const at = (e: Env, u: Complex) => { e[v] = u; if (v === 'z') e.z = u; return f(e); };

    if (upper === undefined) {
      const cname = symbolName(lower);
      if (!cname) throw new Error('∫ below needs the name of a curve (∫_C with C = …), or both limits (∫_a^b)');
      const C = contour(cname);
      const fn: Fn = (env) => {
        const e = scope(env);
        let re = 0, im = 0;
        for (let k = 0; k < C.zs.length; k++) {
          const g = at(e, C.zs[k]), w = C.ws[k];
          re += g.re * w.re - g.im * w.im;
          im += g.re * w.im + g.im * w.re;
        }
        return new Complex(re, im);
      };
      return outerZ || outerLocal ? { fn, z: outerZ, local: outerLocal } : K(fn({ z: ZERO }));
    }
    // Straight segment from a to b: z = a + (b − a)s, dz = (b − a) ds.
    const a = node(lower, params), b = node(upper, params), af = a.fn, bf = b.fn;
    const { ts, ws } = SEGMENT_NODES;
    const fn: Fn = (env) => {
      const za = af(env), d = bf(env).sub(za), e = scope(env);
      let re = 0, im = 0;
      for (let k = 0; k < ts.length; k++) {
        const g = at(e, new Complex(za.re + d.re * ts[k], za.im + d.im * ts[k]));
        re += g.re * ws[k];
        im += g.im * ws[k];
      }
      return new Complex(re, im).mul(d);
    };
    const z = outerZ || a.z || b.z, local = outerLocal || a.local || b.local;
    return z || local ? { fn, z, local } : K(fn({ z: ZERO }));
  }

  function product(items: Json[], params: Set<string> | null): Part {
    // Juxtaposition: a z, 2 i z, f(z), \exp z, (z-1)(z+1)
    // Thin spaces (\, before dz) are only typography.
    items = items.filter((x) => head(x) !== 'HorizontalSpacing');
    if (items.length === 1) return node(items[0], params);
    const parts: Part[] = [];
    for (let k = 0; k < items.length; k++) {
      // d/dz applies to everything after it: \frac{d}{dz}\left(z^2\right), \frac{d}{dz} f(z)
      const D = dOperator(items[k]);
      if (D) {
        const rest = items.slice(k + 1);
        if (!rest.length) throw new Error(`Write d/d${D.v} followed by what to differentiate`);
        const operand = rest.length === 1 ? node(rest[0], params) : product(rest, params);
        parts.push(derive(operand, D.v, D.n, params));
        break;
      }
      // f'(a): ["Prime", "f", n?] (["Derivative", "Gamma", n?] for some built-ins) followed by its argument
      if ((head(items[k]) === 'Prime' || head(items[k]) === 'Derivative') && k + 1 < items.length) {
        const [, fname, order] = items[k] as Json[];
        const name = typeof fname === 'string' ? fname : null;
        if (!name) throw new Error('Only a function name can carry a prime: f′(z)');
        parts.push(primeCall(name, typeof order === 'number' ? order : 1, argsOf(items[k + 1], params)));
        k++;
        continue;
      }
      const fname = isCallable(items[k]);
      if (fname && k + 1 < items.length) {
        parts.push(call(fname, argsOf(items[k + 1], params)));
        k++;
      } else {
        parts.push(node(items[k], params));
      }
    }
    return parts.reduce((acc, p) => {
      const af = acc.fn, bf = p.fn;
      return mk((env) => af(env).mul(bf(env)), [acc, p]);
    });
  }

  function node(j: Json, params: Set<string> | null): Part {
    if (typeof j === 'number') return K(new Complex(j, 0));
    if (typeof j === 'string') {
      if (j.startsWith("'")) throw new Error('Unexpected text');
      return symbol(j, params);
    }
    if (j && typeof j === 'object' && !isArr(j)) {
      const o = j as { num?: string; sym?: string };
      if (o.num !== undefined) return K(new Complex(parseFloat(o.num), 0));
      if (o.sym !== undefined) return symbol(o.sym, params);
    }
    if (!isArr(j)) throw new Error('Can’t read this expression');

    const [h, ...a] = j;
    const sub = (x: Json) => node(x, params);
    switch (h) {
      case 'Add': {
        const ps = a.map(sub);
        return ps.reduce((acc, p) => { const af = acc.fn, bf = p.fn; return mk((env) => af(env).add(bf(env)), [acc, p]); });
      }
      case 'Subtract': {
        const [x, y] = a.map(sub);
        return mk((env) => x.fn(env).sub(y.fn(env)), [x, y]);
      }
      case 'Multiply':
        return a.map(sub).reduce((acc, p) => { const af = acc.fn, bf = p.fn; return mk((env) => af(env).mul(bf(env)), [acc, p]); });
      case 'InvisibleOperator':
        return product(a, params);
      case 'Divide': {
        if (dOperator(j)) throw new Error('Write d/dz followed by what to differentiate');
        // df/dz (or d(…)/dz): ["Divide", ["InvisibleOperator", "d" | ["Power","d",n], f], ["InvisibleOperator", "d", v]]
        const [num, den] = a;
        if (head(num) === 'InvisibleOperator' && isArr(num) && num.length === 3) {
          const D = dOperator(['Divide', num[1], den]);
          if (D) {
            const what = num[2];
            if (typeof what === 'string' && (funcs.has(what) || UNARY[what])) return primeCall(what, D.n, [node(D.v, params)]);
            return derive(node(what, params), D.v, D.n, params);
          }
        }
        const [x, y] = a.map(sub);
        return mk((env) => x.fn(env).div(y.fn(env)), [x, y]);
      }
      case 'Power': {
        const [x, y] = a.map(sub);
        return mk((env) => x.fn(env).pow(y.fn(env)), [x, y]);
      }
      case 'Square': {
        const x = sub(a[0]);
        return unary((v) => v.mul(v), x);
      }
      case 'Root': {
        const [x, n] = a.map(sub);
        return mk((env) => x.fn(env).pow(new Complex(1, 0).div(n.fn(env))), [x, n]);
      }
      case 'Delimiter': {
        if (head(a[0]) === 'Sequence') throw new Error('Unexpected comma');
        return sub(a[0]);
      }
      case 'At':
      case 'Subscript': {
        const name = symbolName(j);
        if (!name) throw new Error('Unsupported subscript');
        return symbol(name, params);
      }
      case 'Sequence':
        if (a.length === 1) return sub(a[0]);
        throw new Error('Unexpected comma');
      case 'Integrate':
      case 'CircularIntegrate': {
        // ["Integrate", f, ["Tuple", ["Hold", v], lower, upper?]]
        const [integrand, spec] = a;
        if (head(spec) !== 'Tuple' || !isArr(spec)) throw new Error('Write the integral with its limits and dz: ∫_b f(z) dz');
        const [, hold, lower, upper] = spec;
        const v = head(hold) === 'Hold' ? (hold as Json[])[1] : hold;
        if (typeof v !== 'string') throw new Error('End the integral with dz (or dt, …)');
        if (lower === undefined) throw new Error('∫ needs a curve below (∫_b … dz, with b(t) = …) or limits ∫_a^b');
        return integral(integrand, v, lower, upper, params);
      }
      case 'Equal':
        throw new Error('Only one “=” is allowed');
      case 'Prime':
        throw new Error(`Write ${typeof a[0] === 'string' ? a[0] : 'f'}′ with its argument: ${typeof a[0] === 'string' ? a[0] : 'f'}′(z)`);
      case 'Log': {
        if (a.length < 2) break;
        const [x, b] = a.map(sub);
        return mk((env) => x.fn(env).log().div(b.fn(env).log()), [x, b]);
      }
      case 'Apply': {
        // \sin'(z): ["Apply", ["Derivative", "Sin", n?], z]
        if (head(a[0]) === 'Derivative') {
          const [, fname, order] = a[0] as Json[];
          if (typeof fname !== 'string') throw new Error('Only a function name can carry a prime: f′(z)');
          return primeCall(fname, typeof order === 'number' ? order : 1, a.slice(1).map(sub));
        }
        const f = a[0], name = head(f) === 'InverseFunction' ? (f as Json[])[1] : null;
        const inv = typeof name === 'string' ? INVERSE[name] : undefined;
        if (!inv) throw new Error('This inverse function isn’t supported');
        if (a.length !== 2) throw new Error('Inverse functions take one argument');
        return unary(inv, sub(a[1]));
      }
    }
    if (typeof h === 'string') {
      if (UNARY[h] || funcs.has(h)) return call(h, a.map(sub));
      throw new Error(`“${h}” isn’t supported yet`);
    }
    throw new Error('Can’t read this expression');
  }

  // Parametric curve z(t): may use constants and functions, but not the input z, x or y.
  const ZERO = new Complex(0, 0);
  function curve(expr: Json, param: string, name: string): LineResult {
    const r = node(expr, new Set([param]));
    if (r.z) throw new Error(`A curve depends only on ${param}, not on z, x, y, r or θ`);
    const f = r.fn, shown = prettyName(name);
    return { kind: 'curve', label: `${shown}(${param})`, name: shown, param, fn: (t) => f({ z: ZERO, [param]: new Complex(t, 0) }) };
  }

  // Real graph y = f(x): x is a real number. Or x = f(y), the other way. One that uses its own
  // coordinate or z (y = sin(x y), y = |z|) is an equation instead.
  function graph(expr: Json, axis: 'x' | 'y' = 'y'): LineResult {
    if (axis === 'x') {
      const r = node(expr, new Set(['y']));
      if (r.z) return implicit('x', expr);
      const f = r.fn;
      return { kind: 'graph', label: 'x', axis, fn: (y) => f({ z: ZERO, y: new Complex(y, 0) }) };
    }
    const r = node(expr, new Set(['x']));
    if (r.z) return implicit('y', expr);
    const f = r.fn;
    return { kind: 'graph', label: 'y', axis, fn: (x) => f({ z: ZERO, x: new Complex(x, 0) }) };
  }

  /** lhs = rhs: the curve where the two sides, real numbers at each point z = x + iy, are equal. */
  function implicit(lhs: Json, rhs: Json): LineResult {
    const l = node(lhs, null), r = node(rhs, null);
    if (!l.z && !r.z) throw new Error('An equation of a curve uses z, x or y: x² + y² = 1, |z − 1| = 2');
    const diff = (x: number, y: number) => { const env = { z: new Complex(x, y) }; return l.fn(env).sub(r.fn(env)); };
    // Its sides must be real: a complex equation (z² = 1) holds only at points, not along a curve.
    for (const [x, y] of [[0.37, 0.61], [-1.3, 0.8], [2.1, -1.7], [-0.6, -2.4], [1.1, 0.2]]) {
      let d: Complex;
      try { d = diff(x, y); } catch { continue; }
      if (isFinite(d.re) && isFinite(d.im) && Math.abs(d.im) > 1e-9 * Math.max(1, Math.abs(d.re))) {
        throw new Error('An equation of a curve compares real numbers: take Re, Im or |…| of complex ones (|z| = 1, Re(z²) = 1)');
      }
    }
    return {
      kind: 'implicit', label: 'curve',
      fn: (x, y) => {
        const d = diff(x, y);
        return Math.abs(d.im) <= 1e-9 * Math.max(1, Math.abs(d.re)) ? d.re : NaN;
      },
    };
  }

  const wrap = (fn: Fn) => (x: number, y: number) => fn({ z: new Complex(x, y) });
  const isRealLiteral = (e: Json) => typeof e === 'number' || (head(e) === 'Negate' && typeof (e as Json[])[1] === 'number');
  // Numbers and i, π, e only (no names): such a value can be dragged on the plane.
  const isConstant = (e: Json): boolean =>
    typeof e === 'number' ? true
      : typeof e === 'string' ? ['i', 'e', 'Pi', 'ImaginaryUnit', 'ExponentialE', 'EulerGamma', 'tau', 'phi'].includes(e) && !isOff(e)
      : Array.isArray(e) ? e.slice(1).every(isConstant)
      : typeof e === 'object' && e !== null && 'num' in e;

  return lines.map((L): LineResult => {
    if (L.field) return { kind: 'opField', ...L.field };
    if (L.empty) return { kind: 'empty' };
    if (L.error) return { kind: 'error', error: L.error };
    try {
      const r = build(L);
      if (!L.op) return r;
      if (r.kind !== 'value') return { kind: 'error', error: `The point is a number, like (${L.op.op === 'div' ? '∇·' : '∇×'}${L.op.of})(1+i) or (${L.op.op === 'div' ? '∇·' : '∇×'}${L.op.of})(a)` };
      return { kind: 'op', op: L.op.op, of: L.op.of, head: L.op.head, at: r.value, constant: r.constant };
    } catch (e) {
      if (!(e instanceof UndefinedName)) return { kind: 'error', error: (e as Error).message };
      // Every undefined name of the line, not just the first: compile again with the names found
      // so far set to 1, until it compiles or fails otherwise. Then forget what that cached.
      const names = [e.name];
      for (let k = 0; k < 12; k++) {
        assumed.add(names[names.length - 1]);
        try { build(L); break; } catch (e2) {
          if (!(e2 instanceof UndefinedName) || names.includes(e2.name)) break;
          names.push(e2.name);
        }
      }
      assumed.clear();
      varState.clear(); funcState.clear(); contours.clear();
      const missing = names.flatMap((n) => {
        const latex = nameLatex(n);
        return latex ? [{ name: n, latex, label: nameLabel(n) }] : [];
      });
      const shown = names.map((n) => `“${nameLabel(n)}”`);
      const error = shown.length === 1 ? `${shown[0]} is not defined`
        : `${shown.slice(0, -1).join(', ')} and ${shown[shown.length - 1]} are not defined`;
      return { kind: 'error', error, missing };
    }
  });

  function build(L: Line): LineResult {
    const d = L.def!;
    {
      if (d.kind === 'assign' && (d.name === 'y' || d.name === 'x')) return graph(d.expr, d.name);
      if (d.kind === 'equation') return implicit(d.lhs, d.expr);
      const cname = lineCurve.get(L);
      if (cname) {
        if (d.kind === 'expr' && node(d.expr, new Set(['t'])).z) throw new Error('Use either z (a surface) or t (a curve), not both');
        return curve(d.expr, curveDefs.get(cname)!.param, cname);
      }
      if (d.kind === 'assign' && d.name === OUTPUT) {
        const r = node(d.expr, null);
        return { kind: 'plot', label: 'w', fn: wrap(r.fn) };
      }
      if (d.kind === 'assign') {
        const r = compileVar(d.name);
        if (r.z) return { kind: 'plot', label: d.name, fn: wrap(r.fn) };
        return { kind: 'value', name: d.name, lhsLatex: d.lhsLatex, value: r.value!, slider: isRealLiteral(d.expr), constant: isConstant(d.expr) };
      }
      if (d.kind === 'func') {
        const F = compileFunc(d.name);
        // f(x, y) = … and f(r, θ) = … are surfaces too, their parameters the coordinates of z,
        // Cartesian or polar (in either order), as well as functions the other lines can call.
        const coords = coordParams(d.params);
        if (coords) {
          const [a, b] = d.params;
          return {
            kind: 'plot',
            label: `${d.name}(${d.params.map((q) => (q === 'theta' ? 'θ' : q)).join(', ')})`,
            fn: (x, y) => {
              const z = new Complex(x, y);
              const c: Record<string, Complex> = coords === 'polar'
                ? { r: new Complex(z.abs(), 0), theta: new Complex(z.arg(), 0) }
                : { x: new Complex(x, 0), y: new Complex(y, 0) };
              return F.body({ z, [a]: c[a], [b]: c[b] });
            },
          };
        }
        if (d.params.length !== 1) return { kind: 'funcdef', name: d.name };
        const p = d.params[0];
        // b(t) = … is a curve, like z = … in t (and still a function the other lines can call).
        if (p === 't' && !F.z) {
          return { kind: 'curve', label: `${prettyName(d.name)}(t)`, name: prettyName(d.name), param: 't', fn: (t) => F.body({ z: ZERO, t: new Complex(t, 0) }) };
        }
        return {
          kind: 'plot',
          label: `${d.name}(${p})`,
          fn: (x, y) => { const z = new Complex(x, y); return F.body({ z, [p]: z }); },
        };
      }
      const r = node(d.expr, null);
      if (r.z) return { kind: 'plot', label: 'w', fn: wrap(r.fn) };
      return { kind: 'value', value: r.value!, slider: false, constant: isConstant(d.expr) };
    }
  }
}

/** The parameters (x, y) or (r, θ), in either order: a function of the point z, in Cartesian or polar coordinates. */
function coordParams(params: string[]): 'cartesian' | 'polar' | null {
  if (params.length !== 2) return null;
  const key = [...params].sort().join(',');
  return key === 'x,y' ? 'cartesian' : key === 'r,theta' ? 'polar' : null;
}

/** A name used but defined by no line. */
class UndefinedName extends Error {
  readonly name: string;
  constructor(name: string) {
    super(`“${name}” is not defined`);
    this.name = name;
  }
}

const GREEK = ['alpha', 'beta', 'gamma', 'delta', 'epsilon', 'varepsilon', 'eta', 'theta', 'vartheta', 'iota', 'kappa', 'lambda', 'mu',
  'nu', 'xi', 'omicron', 'pi', 'rho', 'sigma', 'tau', 'upsilon', 'phi', 'varphi', 'chi', 'psi', 'omega',
  'Delta', 'Theta', 'Lambda', 'Xi', 'Sigma', 'Upsilon', 'Phi', 'Psi', 'Omega'];
const GREEK_CHAR: Record<string, string> = {
  alpha: 'α', beta: 'β', gamma: 'γ', delta: 'δ', epsilon: 'ε', varepsilon: 'ε', eta: 'η', theta: 'θ', vartheta: 'ϑ', iota: 'ι',
  kappa: 'κ', lambda: 'λ', mu: 'μ', nu: 'ν', xi: 'ξ', omicron: 'ο', pi: 'π', rho: 'ρ', sigma: 'σ', tau: 'τ', upsilon: 'υ', phi: 'ϕ',
  varphi: 'φ', chi: 'χ', psi: 'ψ', omega: 'ω', Delta: 'Δ', Theta: 'Θ', Lambda: 'Λ', Xi: 'Ξ', Sigma: 'Σ',
  Upsilon: 'Υ', Phi: 'Φ', Psi: 'Ψ', Omega: 'Ω',
};

/** The LaTeX of a name (z_1 -> z_{1}, alpha -> \alpha), or null if “name = 1” wouldn't define it. */
function nameLatex(name: string): string | null {
  const m = /^([A-Za-z]+)(?:_(.+))?$/.exec(name);
  if (!m) return null;
  const base = m[1].length > 1 ? (GREEK.includes(m[1]) ? `\\${m[1]}` : null) : m[1];
  if (!base) return null;
  const latex = m[2] !== undefined ? `${base}_{${m[2]}}` : base;
  try {
    const d = parseLine(normalizeLatex(`${latex}=1`));
    return d.kind === 'assign' && d.name === name ? latex : null;
  } catch { return null; }
}

/** A name as text: z_1 -> z₁, alpha -> α. */
function nameLabel(name: string): string {
  const m = /^([A-Za-z]+)(_.+)?$/.exec(name);
  if (!m) return name;
  return prettyName((GREEK_CHAR[m[1]] ?? m[1]) + (m[2] ?? ''));
}
