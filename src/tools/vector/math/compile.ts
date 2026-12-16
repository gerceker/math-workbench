import { ComputeEngine } from '@cortex-js/compute-engine';
import type { ConstantId } from '../../../shared/constants';
import { openFences } from '../../../shared/latex';
import { GREEK as GREEK_CHAR } from '../../../shared/shortcuts';
import { EULER_GAMMA, erf, erfc, gamma } from './special';

// The expression list of the vector field tool, compiled to plain JavaScript functions of x, y, z.
//
// A line is one of:
//   a field      (u, v)            F = (u, v)        F(x, y) = (u, v)        F = u i + v j
//                (u, v, w)         F = (u, v, w)     F(x, y, z) = (u, v, w)  F = u i + v j + w k
//                (also \vec F, F_1, and i, j, k written as \hat i, \vec i or bold i)
//   a value      a = 2             (a slider when it is a plain number)
//   a variable   r = \sqrt{x^2 + y^2}     (depends on x, y, z; usable in fields)
//   a function   g(x, y) = x y            (called as g(1, 2) or g(x, y))
//   a vector     a = (2, 1)   a = 2 î + ĵ      (a constant with a lowercase name: one arrow from the
//                                              origin; with a capital, F = (1, 0), a uniform field)
//                vectors add, subtract and scale: F = a + (−y, x), G = 2F, H = F / |F|
//   div, curl    div(F), curl(F), also div(F(x, y, z)), ∇·F, ∇×F, D = div(F), G = curl(F): the
//                divergence (a number at each point: a heat map) and the curl (in 2D the number
//                ∂v/∂x − ∂u/∂y, a heat map; in 3D a new field). Worked out numerically.
//                At a point: div(F)(1, 2), curl(F)(1, 2, 0), its value there.
//   partials     ∂/∂x (x²y), ∂f/∂x, ∂²f/∂x², ∂²f/∂x∂y, ∂ₓf: of a number, a number at each point; of a
//                vector, a vector (∂F/∂x is a field), component by component. Up to the third order.
//                At a point: ∂f/∂x(1, 2). Worked out numerically.
//   circulation  ∮_C F · dr (also ∫_C, d\vec r, any field after it: ∮_C (−y, x) · dr): the line integral
//                ∫ F(r(t)) · r′(t) dt along the curve C of the list over its t interval, a number.
//   arc length   ∫_C f ds: ∫ f(r(t)) |r′(t)| dt, a number (∫_C ds: the length of C); of a vector,
//                ∫_C F ds, a vector, component by component. (F · ds, with the dot, is the circulation.)
//   flux (2D)    ∮_C F · n ds (n̂, \vec n): ∫ F · n |r′| dt across a plane curve, n to the right of its
//                direction (outward around an anticlockwise loop): ∫ (u y′ − v x′) dt.
//   a graph      y = f(x) (x = f(y)): a line in the plane; in 3D on the plane z = 0, or a wall along z
//   a surface    z = f(x, y): a surface in 3D, level curves in 2D
//   a curve      (x(t), y(t), z(t))   r = (…)   r(t) = (…)   x(t) i + y(t) j + z(t) k   (or 2D)
//                a list in t: named, or C, C_1, C_2, … in order; r(s) = … uses s instead of t
// The components of a field may use x, y, z, the names defined by other lines, and the usual
// functions; a curve's only t (unless a line defines t = …, which makes t a number). In a field or
// curve written with i, j, k those three are the unit vectors.

type Json = unknown;
const ce = new ComputeEngine();

/** Writes F(x, y, z) into out; false where F is not defined there. */
export type FieldFn = (x: number, y: number, z: number, out: [number, number, number]) => boolean;
/** Writes the point r(t) into out (z = 0 for a 2D curve); false where it is not defined. */
export type CurveFn = (t: number, out: [number, number, number]) => boolean;

export type Missing = { name: string; latex: string; label: string };
export type LineResult =
  | { kind: 'empty' }
  | { kind: 'error'; error: string; missing?: Missing[] }
  | { kind: 'field'; name: string; dim: 2 | 3; fn: FieldFn }
  /** A constant vector. grad: the gradient of a function (of: its name, or '') at the point at, drawn
   *  there; constant: the point is written in numbers (it can be dragged). */
  | { kind: 'vector'; name: string; dim: 2 | 3; value: [number, number, number]; grad?: { of: string; at: number[]; constant: boolean } }
  | { kind: 'curve'; name: string; dim: 2 | 3; fn: CurveFn; param: string }
  | { kind: 'value'; name: string; value: number; slider: boolean }
  | { kind: 'variable'; name: string }
  /** y = f(x) (axis 'y'; fn takes x) or x = f(y) (axis 'x'; fn takes y). */
  | { kind: 'graph'; axis: 'x' | 'y'; fn: (u: number) => number }
  /** z = f(x, y); name: a function of the list, f(x, y) = … (still one other lines can call). */
  | { kind: 'surface'; fn: (x: number, y: number) => number; name?: string }
  /** An equation f = g of x, y (a curve, dim 2) or of x, y, z (a surface, dim 3): fn is f − g, the
   *  curve or surface its zero set. */
  | { kind: 'implicit'; dim: 2 | 3; fn: ScalarFn }
  | { kind: 'function'; name: string; params: string[] }
  /** div(F) or curl(F). scalar: the divergence, or the curl's z component (the 2D curl), at each
   *  point; fn: the curl as a field (3D), null for div. dim: that of F. */
  | { kind: 'calc'; op: 'div' | 'curl'; name: string; of: string; dim: 2 | 3; scalar: ScalarFn; fn: FieldFn | null }
  /** div(F)(p) or curl(F)(p): the value at the point p, a number (a 3D field's curl: a vector). */
  | { kind: 'calcAt'; op: 'div' | 'curl'; of: string; at: number[]; value: number[]; constant: boolean };

/** A number at each point of space; NaN where it is not defined. */
export type ScalarFn = (x: number, y: number, z: number) => number;

type Env = { x: number; y: number; z: number; args: number[] };
type Fn = (e: Env) => number;
/** A compiled vector: its components (the third is 0 for a 2D one). */
type Vec = { dim: 2 | 3; fs: [Fn, Fn, Fn] };
const ZERO: Fn = () => 0;

const AXES = new Set(['x', 'y', 'z']);
const UNIT: Record<string, 0 | 1 | 2> = { i: 0, j: 1, k: 2 };

// ---------------------------------------------------------------- reading MathJSON

const isArr = (j: Json): j is Json[] => Array.isArray(j);
const head = (j: Json) => (isArr(j) ? j[0] : null);

// Names Compute Engine gives a meaning the user did not mean here.
const RENAME: Record<string, string> = { CatalanConstant: 'G', GoldenRatio: 'phi', EulerGamma: 'gamma' };
// The constants that can be turned off in the settings (shared/constants.ts), by the names they are
// read as; off, they are plain names (Pi → pi) for the user to define.
const CONSTANT_ID: Record<string, ConstantId> = { Pi: 'pi', Pi2: 'pi', ExponentialE: 'e', e: 'e', gamma: 'gamma', tau: 'tau', phi: 'phi' };
const PLAIN: Record<string, string> = { Pi: 'pi', ExponentialE: 'e' };
/** The constants turned off, for the compileProgram call under way. */
let constantsOff: ReadonlySet<string> = new Set();
const isOff = (name: string) => name in CONSTANT_ID && constantsOff.has(CONSTANT_ID[name]);
/** Whether a name is a constant that is on (π, e, γ, τ): then it can't be defined. */
const isConstant = (name: string) => name in CONSTANT_ID && !isOff(name);

/** The name a node stands for: a, F, F_1, \vec F, x_{12}, α. Null if it is not a plain name. */
function nameOf(j: Json): string | null {
  if (typeof j === 'string') {
    const n = RENAME[j] ?? j;
    return isOff(n) ? PLAIN[n] ?? n : n;
  }
  if (head(j) === 'OverVector' && isArr(j) && j.length === 2) return nameOf(j[1]);
  if (head(j) === 'At' && isArr(j) && j.length === 3) {
    const b = nameOf(j[1]), s = j[2];
    if (b && (typeof s === 'number' || typeof s === 'string')) return `${b}_${s}`;
  }
  if (head(j) === 'Subscript' && isArr(j) && j.length === 3) {
    const b = nameOf(j[1]), s = j[2];
    if (b && (typeof s === 'number' || typeof s === 'string')) return `${b}_${s}`;
  }
  return null;
}

/** Name and parameters of a left side `F(x, y)` (also `\vec F(x, y)`), or null. */
function callOf(j: Json): { name: string; args: Json[] } | null {
  if (head(j) !== 'InvisibleOperator' || !isArr(j)) return null;
  let parts = j.slice(1);
  if (head(parts[0]) === 'OverVector' && isArr(parts[0]) && parts[0].length === 1) parts = parts.slice(1); // \vec F(x,y)
  if (parts.length !== 2 || head(parts[1]) !== 'Delimiter') return null;
  const name = nameOf(parts[0]);
  if (!name) return null;
  return { name, args: delimited(parts[1] as Json[]) };
}

/** The items of a parenthesised list: (a) -> [a], (a, b) -> [a, b]. */
function delimited(d: Json[]): Json[] {
  const inner = d[1];
  if (inner === undefined) return [];
  return head(inner) === 'Sequence' && isArr(inner) ? inner.slice(1) : [inner];
}

const CALC = new Set(['div', 'curl', 'grad']);
type CalcOp = 'div' | 'curl' | 'grad';

type Axis = 'x' | 'y' | 'z';
// A partial derivative is rewritten (normalize) to an operator named Pd and its axes, Pdx, Pdxy,
// which then applies to what follows it, as d/dx does: ∂/∂x x²y, 2 ∂f/∂x + y.
const PD_ORDER = 'Pdorder'; // the orders on top and below don't match: ∂²f/∂x
const isPd = (n: string | null): n is string => !!n && (n === PD_ORDER || /^Pd[xyz]+$/.test(n));
const pdAxes = (n: string) => [...n.slice(2)] as Axis[];
/** How a partial derivative is shown in a message: ∂/∂x, ∂²/∂x∂y. */
function pdShown(axes: Axis[]) {
  const sup = ['', '', '²', '³', '⁴', '⁵', '⁶', '⁷', '⁸', '⁹'];
  const runs: { a: Axis; k: number }[] = [];
  for (const a of axes) { const last = runs[runs.length - 1]; if (last?.a === a) last.k++; else runs.push({ a, k: 1 }); }
  return `∂${sup[axes.length] ?? ''}/${runs.map(({ a, k }) => `∂${a}${sup[k] ?? ''}`).join('')}`;
}
/** div(F) or curl(F) (also div F, div(F(x, y, z))), or grad f (∇f, ∇(x² + y²)): the operation and
 *  the vector (for grad the function) it is taken of; with a point after it, div(F)(1, 2), also that
 *  point's coordinates. */
function calcOf(j: Json): { op: CalcOp; arg: Json; at?: Json[] } | null {
  // (∇·F) in brackets: the same.
  if (head(j) === 'Delimiter' && isArr(j)) { const items = delimited(j); return items.length === 1 ? calcOf(items[0]) : null; }
  if (head(j) !== 'InvisibleOperator' || !isArr(j)) return null;
  const parts = j.slice(1).filter((f) => head(f) !== 'HorizontalSpacing');
  // At a point: div(F)(1, 2), ∇·(F)(1, 2), (∇·F)(1, 2).
  if (parts.length === 3 && head(parts[1]) === 'Delimiter' && head(parts[2]) === 'Delimiter') {
    const c = calcOf(['InvisibleOperator', parts[0], parts[1]]);
    return c && { ...c, at: delimited(parts[2] as Json[]) };
  }
  if (parts.length === 2 && head(parts[0]) === 'Delimiter' && head(parts[1]) === 'Delimiter') {
    const c = calcOf(parts[0]);
    return c && !c.at ? { ...c, at: delimited(parts[1] as Json[]) } : null;
  }
  const op = parts.length >= 2 ? nameOf(parts[0]) : null;
  if (!op || !CALC.has(op)) return null;
  // ∇·F(2, 3): the divergence of F(2, 3) (a constant vector), not the value at a point.
  let arg = parts.length === 2 ? parts[1] : ['InvisibleOperator', ...parts.slice(1)];
  if (head(arg) === 'Delimiter' && isArr(arg)) {
    const items = delimited(arg);
    if (items.length === 1) arg = items[0];
  }
  // F(x, y, z): the field F itself.
  const call = callOf(arg);
  if (call && call.args.length && call.args.every((a) => { const n = nameOf(a); return n !== null && AXES.has(n); })) arg = call.name;
  // ∇f(1, 2): the gradient of f at the point (that of the number f(1, 2) would be 0).
  else if (op === 'grad' && call && call.args.length && !call.args.some((a) => [...AXES].some((x) => mentions(a, x)))) {
    return { op, arg: call.name, at: call.args };
  }
  return { op: op as CalcOp, arg };
}

/** The unit vector a node is (i, \hat i, \vec i, bold i), or null. */
function unitOf(j: Json): 0 | 1 | 2 | null {
  let s: Json = j;
  if ((head(s) === 'OverHat' || head(s) === 'OverVector') && isArr(s) && s.length === 2) s = s[1];
  if (typeof s !== 'string') return null;
  const base = s.replace(/_bold$/, '').replace(/^ImaginaryUnit$/, 'i');
  return base in UNIT ? UNIT[base] : null;
}

/** \cos t î is read as cos(t î): the function takes the unit vector into its argument. Give it
 *  back: [Cos, t î] -> cos(t) î (also \sin 2t ĵ, \cos \sin t k̂). Other terms are unchanged. */
function liftUnit(t: Json): Json {
  if (!isArr(t) || t.length !== 2 || typeof t[0] !== 'string' || !(t[0] in UNARY)) return t;
  const arg = liftUnit(t[1]);
  if ((head(arg) === 'InvisibleOperator' || head(arg) === 'Multiply') && isArr(arg) && arg.length > 2) {
    const last = arg[arg.length - 1];
    if (unitOf(last) !== null) {
      const rest = arg.slice(1, -1);
      return ['InvisibleOperator', [t[0], rest.length === 1 ? rest[0] : [arg[0], ...rest]], last];
    }
  }
  return arg === t[1] ? t : [t[0], arg];
}

/** × between two factors is read as · CrossMark · (normalize), so it stays one product with · and
 *  binds as tightly; the compiler then takes the factors on either side of the mark as a cross product. */
const CROSS = 'CrossMark';

/** Whether a coefficient holds a vector (a name in vecs) or a ×: then it is not a plain number times
 *  î or a list, and the term is read as a product of vectors instead (a · î, a × (1, 0, 0)). */
function hasVecPart(j: Json, vecs?: Set<string>): boolean {
  if (head(j) === 'LineIntegral') return arcOfVector(j, vecs); // a number, but ∫_C F ds of a vector
  const n = nameOf(j);
  if (n !== null) return n === CROSS || !!vecs?.has(n);
  return isArr(j) && j.slice(1).some((c) => hasVecPart(c, vecs));
}

/** u i + v j (+ w k) -> [u, v, w] (missing parts are 0), or null if it is not written that way. */
function unitSum(j: Json, vecs?: Set<string>): Json[] | null {
  const terms: { sign: number; t: Json }[] = [];
  const collect = (t: Json, sign: number) => {
    if (head(t) === 'Add' && isArr(t)) t.slice(1).forEach((u) => collect(u, sign));
    else if (head(t) === 'Subtract' && isArr(t)) { collect(t[1], sign); t.slice(2).forEach((u) => collect(u, -sign)); }
    else if (head(t) === 'Negate' && isArr(t)) collect(t[1], -sign);
    else terms.push({ sign, t });
  };
  collect(j, 1);
  const parts: Json[][] = [[], [], []];
  let any = false;
  for (const { sign, t: term } of terms) {
    let t = liftUnit(term);
    // 2 \sin t î: the function is one factor of a product; lift there too and flatten.
    if ((head(t) === 'InvisibleOperator' || head(t) === 'Multiply') && isArr(t)) {
      const fs = t.slice(1).map(liftUnit).flatMap((f) => (head(f) === 'InvisibleOperator' && isArr(f) ? f.slice(1) : [f]));
      t = [t[0], ...fs];
    }
    // The unit vector is one factor of the term: y i, 2 x j, \frac{x}{r} i, (x + y) k, -i.
    const factors = (head(t) === 'InvisibleOperator' || head(t) === 'Multiply') && isArr(t) ? t.slice(1) : [t];
    const units = factors.map(unitOf);
    const at = units.findIndex((u) => u !== null);
    if (at < 0 || units.filter((u) => u !== null).length > 1) return null;
    any = true;
    const rest = factors.filter((f, k) => k !== at && head(f) !== 'HorizontalSpacing');
    if (rest.some((f) => hasVecPart(f, vecs))) return null;
    // Side by side, the factors stay so (u(x, y) î: a call, not u times a list).
    const coef: Json = rest.length === 0 ? 1 : rest.length === 1 ? rest[0] : [head(t) === 'InvisibleOperator' ? 'InvisibleOperator' : 'Multiply', ...rest];
    parts[units[at]!].push(sign < 0 ? ['Negate', coef] : coef);
  }
  if (!any) return null;
  const dim = parts[2].length ? 3 : 2;
  return parts.slice(0, dim).map((p) => (p.length === 0 ? 0 : p.length === 1 ? p[0] : ['Add', ...p]));
}

/** The components of a field written as (u, v), (u, v, w) or with i, j, k; null if it is not a field. */
/** Whether a name in front of a bracket calls a function, g(x, y), rather than multiplying it. */
const isCall = (n: string | null, funcs?: { has(n: string): boolean }) => !!n && (!!funcs?.has(n) || !!WORD[n] || !!UNARY[n] || isPd(n));

function components(j: Json, vecs?: Set<string>, funcs?: { has(n: string): boolean }): Json[] | null {
  if (calcOf(j)) return null;
  if (head(j) === 'Delimiter' && isArr(j)) {
    const items = delimited(j);
    if (items.length === 2 || items.length === 3) return items;
    return null;
  }
  // A factor times a list: a(-y, x), \frac{1}{r}(x, y), 2 (1, 0): the factor multiplies each component.
  // (With · it is a product like any other: a · (1, 0) may be a dot product.)
  if (head(j) === 'InvisibleOperator' && isArr(j)) {
    const factors = j.slice(1).filter((f) => head(f) !== 'HorizontalSpacing');
    if (factors.some((f) => isPd(nameOf(f)))) return null; // ∂/∂x (u, v): a derivative, worked out in vec
    const lists = factors.map((f) => (head(f) === 'Delimiter' && isArr(f) ? delimited(f) : null));
    const at = lists.findIndex((l) => l !== null && (l.length === 2 || l.length === 3));
    if (at >= 0 && at === factors.length - 1 && lists.filter((l) => l && l.length > 1).length === 1 && !(at > 0 && isCall(nameOf(factors[at - 1]), funcs))) {
      const rest = factors.slice(0, at);
      if (rest.length && !rest.some((f) => hasVecPart(f, vecs))) return lists[at]!.map((c) => ['Multiply', ...rest, c]);
    }
  }
  return unitSum(j, vecs);
}

/** What a partial derivative takes, from the factors after it: what it differentiates, and the point
 *  it is taken at if one is written after that, ∂f/∂x(1, 2). */
function pdTarget(after: Json[]): { target: Json | null; at: Json[] | null } {
  let rest = after.filter((f) => head(f) !== 'HorizontalSpacing');
  let at: Json[] | null = null;
  if (rest.length === 2 && head(rest[0]) === 'Delimiter' && head(rest[1]) === 'Delimiter' && delimited(rest[0] as Json[]).length === 1) {
    const items = delimited(rest[1] as Json[]);
    if (items.length === 2 || items.length === 3) { at = items; rest = [rest[0]]; }
  }
  return { target: rest.length === 0 ? null : rest.length === 1 ? rest[0] : ['InvisibleOperator', ...rest], at };
}

/** Whether a line integral (or an integral not yet written as one) appears in j. */
const hasLineInt = (j: Json): boolean =>
  head(j) === 'LineIntegral' || head(j) === 'Integrate' || head(j) === 'CircularIntegrate' || (isArr(j) && j.slice(1).some(hasLineInt));

/** Whether a partial derivative appears in j. */
const hasPd = (j: Json): boolean => isPd(nameOf(j)) || (isArr(j) && j.slice(1).some(hasPd));

/** Whether the name s appears in j (t in a curve, …). */
function mentions(j: Json, s: string): boolean {
  const n = nameOf(j);
  if (n !== null) return n === s; // a whole name: a_t is not t
  if (!isArr(j)) return false;
  return j.some((c, k) => (k > 0 || typeof c !== 'string') && mentions(c, s));
}

/** Whether a line integral node is ∫_C F ds of a vector (a vector; every other kind is a number). */
function arcOfVector(j: Json, vecs?: Set<string>, funcs?: Map<string, unknown>): boolean {
  if (!isArr(j) || j[4] !== 'arc' || head(j[3]) !== 'Delimiter') return false;
  const items = delimited(j[3] as Json[]);
  if (items.length !== 1) return items.length === 2 || items.length === 3;
  return funcs ? isVec(items[0], vecs ?? new Set(), funcs) : hasVecPart(items[0], vecs) || components(items[0], vecs) !== null;
}

/** Whether a product with · and × is a vector: × first joins its neighbours (a vector unless both are
 *  numbers: a × b, or 2 × a), then the factors multiply left to right, two vectors making a number
 *  (a · b). So it is a vector when an odd number of the joined factors are. */
function productIsVec(factors: Json[], vecs: Set<string>, funcs: Map<string, unknown>): boolean {
  const parts: boolean[] = [];
  let cross = false;
  for (const f of factors) {
    if (head(f) === 'HorizontalSpacing') continue;
    if (nameOf(f) === CROSS) { cross = true; continue; }
    const v = isVec(f, vecs, funcs);
    if (cross && parts.length) parts.push(parts.pop()! || v);
    else parts.push(v);
    cross = false;
  }
  return parts.filter(Boolean).length % 2 === 1;
}

/** Whether an expression is a vector (from its form, and the names that are vectors): a list or
 *  î ĵ k̂ sum, a vector's name, or a sum, multiple or quotient with one. A call g(…) is a number. */
function isVec(j: Json, vecs: Set<string>, funcs: Map<string, unknown>): boolean {
  const c = calcOf(j);
  if (c) return c.op === 'grad' || (c.op === 'curl' && !c.at);
  if (components(j, vecs, funcs)) return true;
  const n = nameOf(j);
  if (n !== null) return vecs.has(n);
  if (!isArr(j)) return false;
  const h = j[0], args = j.slice(1);
  switch (h) {
    case 'Add': case 'Subtract': case 'Negate': return args.some((a) => isVec(a, vecs, funcs));
    case 'Divide': return isVec(args[0], vecs, funcs);
    case 'LineIntegral': return arcOfVector(j, vecs, funcs);
    case 'Delimiter': { const items = delimited(j); return items.length === 1 && isVec(items[0], vecs, funcs); }
    case 'Multiply': return productIsVec(args, vecs, funcs);
    case 'InvisibleOperator': {
      // a ∂/∂x b: a vector if one of a and what ∂/∂x takes is (not the point it is taken at).
      const pk = args.findIndex((a) => isPd(nameOf(a)));
      if (pk >= 0) {
        const { target } = pdTarget(args.slice(pk + 1));
        return args.slice(0, pk).some((a) => isVec(a, vecs, funcs)) !== (target !== null && isVec(target, vecs, funcs));
      }
      // a(…) with a a vector is a·(…); g(…) of a function is a number.
      return args.some((a, k) => {
        const name = nameOf(a);
        if (name !== null && head(args[k + 1]) === 'Delimiter' && (funcs.has(name) || WORD[name] || UNARY[name])) return false;
        if (head(a) === 'Delimiter' && k > 0 && nameOf(args[k - 1]) !== null && funcs.has(nameOf(args[k - 1])!)) return false;
        return isVec(a, vecs, funcs);
      });
    }
  }
  return false;
}

// ---------------------------------------------------------------- lines

type Def =
  | { kind: 'expr'; expr: Json }
  | { kind: 'assign'; name: string; expr: Json; latexName: string }
  | { kind: 'func'; name: string; params: string[]; expr: Json }
  /** lhs = rhs, the left side not a name: an equation of x, y (and z), x² + y² = 1. */
  | { kind: 'equation'; lhs: Json; rhs: Json; expr: Json };

/** A list (a, b) where a number is needed: in a fraction (typed 1/x, y: the comma went into the
 *  denominator), raised to a power, or with too many parts to be a field. */
function listError(n: number) {
  return n > 3 || n === 0 ? 'A field has 2 or 3 components: (u, v) or (u, v, w)'
    : 'A list (a, b) is a vector, where a number is needed. Typed in a fraction? → leaves it';
}

/** What to say about things Compute Engine reads but this tool doesn't work out. */
const UNSUPPORTED: Record<string, string> = {
  Sum: 'Sums (Σ) are not supported yet', Product: 'Products (Π) are not supported yet',
  Integrate: 'Write a line integral as ∫_C F · dr (circulation) or ∫_C F · n ds (flux), with a curve C of the list',
  CircularIntegrate: 'Write a line integral as ∮_C F · dr (circulation) or ∮_C F · n ds (flux), with a curve C of the list', D: 'Derivatives are not supported here: write them out',
  Derivative: 'Derivatives are not supported here: write them out', Prime: "Primes (f') are not supported here",
  PartialDerivative: 'Write a partial derivative as ∂/∂x (…), ∂f/∂x or ∂²f/∂x∂y',
  OverHat: 'î, ĵ, k̂ are vectors: write the field as u î + v ĵ, not inside (u, v)',
  OverBar: 'Bars (x̄) are not supported', Matrix: 'Write the field as (u, v), not as a matrix',
  Binomial: 'Binomials are not supported yet', Limit: 'Limits are not supported',
};

// \frac{\partial^n body}{\partial x \partial y^2 …}: the order, what is differentiated (if written on
// top) and the axes below.
const PD_FRAC = /\\frac\s*\{\s*\\partial\s*(?:\^\s*\{?\s*(\d)\s*\}?)?\s*((?:[^{}]|\{(?:[^{}]|\{[^{}]*\})*\})*?)\s*\}\s*\{((?:\s*\\partial\s*(?:[xyz]|\{\s*[xyz]\s*\})\s*(?:\^\s*\{?\s*\d\s*\}?)?\s*(?:\\[,;:!]\s*)*)+)\}/g;
const PD_BELOW = /\\partial\s*\{?\s*([xyz])\s*\}?\s*(?:\^\s*\{?\s*(\d)\s*\}?)?/g;

// \int_{C} body \cdot d r: closed (\oint), the curve under it, the field, and the letter after d (r, \vec r,
// \mathbf r, or another name).
const LINE_INT = /\\(o?)int\s*_\s*(\{(?:[^{}]|\{(?:[^{}]|\{[^{}]*\})*\})*\}|[A-Za-z]|\\[a-zA-Z]+)\s*(.*?)\s*\\cdot\s*d\s*(?:\\vec\s*\{\s*([a-zA-Z])\s*\}|\\vec\s*([a-zA-Z])|\\(?:mathbf|boldsymbol|bm)\s*\{\s*([a-zA-Z])\s*\}|([a-zA-Z])(?![a-zA-Z]))/g;
// \oint_{C} body \cdot n \, ds (n, \hat n, \vec n, \mathbf n): the flux across C.
const FLUX_INT = /\\(o?)int\s*_\s*(\{(?:[^{}]|\{(?:[^{}]|\{[^{}]*\})*\})*\}|[A-Za-z]|\\[a-zA-Z]+)\s*(.*?)\s*\\cdot\s*(?:\\(?:hat|vec)\s*\{\s*(?:\\(?:mathbf|boldsymbol|bm)\s*\{\s*n\s*\}|n)\s*\}|\\(?:hat|vec)\s*n|\\(?:mathbf|boldsymbol|bm)\s*\{\s*n\s*\}|n)\s*(?:\\[,;:!]\s*)*d\s*s(?![a-zA-Z])/g;
// \int_{C} body ds, no dot: by the arc length (what is left after the two above).
const ARC_INT = /\\(o?)int\s*_\s*(\{(?:[^{}]|\{(?:[^{}]|\{[^{}]*\})*\})*\}|[A-Za-z]|\\[a-zA-Z]+)\s*(.*?)\s*(?:\\[,;:!]\s*)*d\s*s(?![a-zA-Z])/g;
/** A differential that is not dr: ∫_C F · dd. */
const LINE_INT_D = 'LineIntD';

function normalize(latex: string) {
  return openFences(latex)
    .replace(/\\left\\vert|\\left\\lvert|\\lvert/g, '\\left|')
    .replace(/\\right\\vert|\\right\\rvert|\\rvert/g, '\\right|')
    .replace(/\\placeholder\{\}/g, '')
    // \mathrm{x}: the letter x (Compute Engine would read a name x_upright).
    .replace(/\\(?:mathrm|mathit|text)\{\s*([a-zA-Z])\s*\}/g, '$1')
    // MathLive writes a one-character subscript bare, a_1; Compute Engine would read all that follows
    // as the subscript (a_{1 = (1, 1)}).
    .replace(/_\s*([a-zA-Z0-9]|\\[a-zA-Z]+)/g, '_{$1}')
    .replace(/\\differentialD\s*/g, 'd')
    // Partial derivatives, ∂/∂x, ∂f/∂x, ∂²f/∂x∂y and ∂ₓ: the operator Pd and its axes (see isPd).
    .replace(PD_FRAC, (_, order: string | undefined, body: string, below: string) => {
      const axes = [...below.matchAll(PD_BELOW)].flatMap(([, a, k]) => Array<string>(Number(k ?? 1)).fill(a));
      const op = `\\operatorname{${Number(order ?? 1) === axes.length ? `Pd${axes.join('')}` : PD_ORDER}}`;
      return body.trim() ? `${op}\\left(${body.trim()}\\right)` : `${op} `;
    })
    .replace(/\\partial\s*_\{\s*([xyz]+)\s*\}/g, '\\operatorname{Pd$1} ')
    // ∇·F and ∇×F: div and curl. And div, curl typed as letters (d î v: the i was taken for î).
    .replace(/\\nabla\s*(?:\\cdot|\\bullet|\\circ)\s*/g, '\\operatorname{div}')
    .replace(/\\nabla\s*\\times\s*/g, '\\operatorname{curl}')
    // ∇ alone: the gradient (also typed as the word grad).
    .replace(/\\nabla\s*/g, '\\operatorname{grad}')
    .replace(/(?<![\\{a-zA-Z])g\s*r\s*a\s*d(?![a-zA-Z}])/g, '\\operatorname{grad}')
    .replace(/(?<![\\{a-zA-Z])d\s*(?:i|\\ui)\s*v(?![a-zA-Z}])/g, '\\operatorname{div}')
    .replace(/(?<![\\{a-zA-Z])c\s*u\s*r\s*l(?![a-zA-Z}])/g, '\\operatorname{curl}')
    // × (cross product): a mark in the product, see CROSS.
    .replace(/\\times(?![a-zA-Z])\s*/g, `\\cdot\\operatorname{${CROSS}}\\cdot `)
    // Compute Engine reads arcoth as Arccot; spell it as an inverse so it means artanh(1/x).
    .replace(/\\operatorname\{ar(c?)coth\}/g, '\\coth^{-1}')
    // A vector's name, written \vec{\mathbf{a}} (decorate.ts): Compute Engine reads \vec{a}.
    .replace(/\\vec\s*\{\s*\\(?:mathbf|boldsymbol|bm)\s*\{([^{}]*)\}\s*\}/g, '\\vec{$1}')
    // The unit vectors \ui, \uj, \uk (macros of the tool's lines, see units.ts).
    .replace(/\\u([ijk])(?![a-zA-Z])/g, '\\hat{\\mathbf{$1}}')
    // î, ĵ written with a dotless ı, ȷ under the hat, which Compute Engine can't read: plain i, j.
    // (MathLive writes the bold one back as \bm{\imath}.)
    .replace(/\\(?:mathbf|boldsymbol|bm)\{\\([ij])math\}/g, '\\mathbf{$1}')
    .replace(/\\([ij])math(?![a-zA-Z])/g, '$1')
    // ∮_C F · dr and ∫_C F · dr: the operator LineInt (LineOint) with the curve and the field in
    // brackets, read as one node by lineIntegrals (Compute Engine can't read F · dr).
    .replace(FLUX_INT, (_, o: string, curve: string, body: string) => {
      const c = curve.startsWith('{') ? curve.slice(1, -1) : curve;
      return `\\operatorname{${o ? 'FluxOint' : 'FluxInt'}}\\left(${c}\\right)\\left(${body.trim() || '\\placeholder{}'}\\right)`;
    })
    .replace(LINE_INT, (_, o: string, curve: string, body: string, ...ds: (string | undefined)[]) => {
      const c = curve.startsWith('{') ? curve.slice(1, -1) : curve;
      // d and r (the point of the curve), s or l (the step along it, as a vector), or the curve's own
      // name: ∮_γ F · dγ.
      const d = ds.slice(0, 4).find(Boolean);
      const own = c.replace(/\\vec\s*\{\s*([a-zA-Z])\s*\}|\\vec\s*([a-zA-Z])/, '$1$2').replace(/_.*$/, '').trim();
      const op = d !== 'r' && d !== 's' && d !== 'l' && d !== own ? LINE_INT_D : o ? 'LineOint' : 'LineInt';
      return `\\operatorname{${op}}\\left(${c}\\right)\\left(${body.trim() || '\\placeholder{}'}\\right)`;
    })
    // ∫_C f ds: ArcInt (ArcOint); nothing before ds is the length, ∫_C 1 ds.
    .replace(ARC_INT, (_, o: string, curve: string, body: string) => {
      const c = curve.startsWith('{') ? curve.slice(1, -1) : curve;
      return `\\operatorname{${o ? 'ArcOint' : 'ArcInt'}}\\left(${c}\\right)\\left(${body.trim() || '1'}\\right)`;
    })
    .trim();
}

function parse(latex: string): Json {
  if (/\\left\|\s*\\right\|/.test(latex)) throw new Error('Something is missing'); // | | with nothing in it yet
  // An operator with nothing after it yet: x + , (x + ), a ×.
  if (/(?:[+\-=,*/]|\\cdot|\\times|\\cdot\\operatorname\{CrossMark\}\\cdot)\s*(?:\\right[)\]|.]|\}|$)/.test(latex)) throw new Error('Something is missing');
  const json = ce.parse(latex, { canonical: false }).json as Json;
  const err = findError(json);
  if (err) throw new Error(err);
  return lineIntegrals(json);
}

/** LineInt (C) (F), side by side in a product, as one node ["LineIntegral", closed, C, F, kind]: kind
 *  'flux' (F · n ds), 'arc' (f ds) or none (F · dr). */
function lineIntegrals(j: Json): Json {
  if (!isArr(j)) return j;
  const kids = j.map((c, k) => (k === 0 ? c : lineIntegrals(c)));
  if (kids[0] !== 'InvisibleOperator') return kids;
  const out: Json[] = ['InvisibleOperator'];
  for (let k = 1; k < kids.length; k++) {
    const n = nameOf(kids[k]);
    if (n === 'FluxInt' || n === 'FluxOint' || n === 'ArcInt' || n === 'ArcOint') {
      out.push(['LineIntegral', n.endsWith('Oint'), kids[k + 1], kids[k + 2], n.startsWith('Flux') ? 'flux' : 'arc']);
      k += 2;
    } else if (n === 'LineInt' || n === 'LineOint' || n === LINE_INT_D) {
      if (n === LINE_INT_D) throw new Error('A line integral ends in dr, the step along the curve: ∮_C F · dr');
      out.push(['LineIntegral', n === 'LineOint', kids[k + 1], kids[k + 2]]);
      k += 2;
    } else out.push(kids[k]);
  }
  return out.length === 2 ? out[1] : out;
}
function findError(j: Json): string | null {
  if (!isArr(j)) return null;
  if (j[0] === 'Error') {
    const code = typeof j[1] === 'string' ? j[1].replace(/'/g, '') : 'syntax error';
    return code === 'missing' ? 'Something is missing' : code === 'unexpected-command' ? 'Unknown command' : `Can't read this (${code})`;
  }
  for (const c of j.slice(1)) { const e = findError(c); if (e) return e; }
  return null;
}

function parseLine(latex: string): Def {
  const j = parse(latex);
  if (head(j) === 'Equal' && isArr(j) && j.length === 3) {
    const [, lhs, rhs] = j;
    const name = nameOf(lhs);
    if (name) return { kind: 'assign', name, expr: rhs, latexName: latex.split('=')[0].trim() };
    const call = callOf(lhs);
    if (call) {
      const params = call.args.map(nameOf);
      if (params.every((p): p is string => !!p)) return { kind: 'func', name: call.name, params, expr: rhs };
    }
    return { kind: 'equation', lhs, rhs, expr: ['Subtract', lhs, rhs] };
  }
  return { kind: 'expr', expr: j };
}

// ---------------------------------------------------------------- compiling expressions

class UndefinedName extends Error {
  readonly name: string;
  constructor(name: string) {
    super(`“${name}” is not defined`);
    this.name = name;
  }
}

const UNARY: Record<string, (a: number) => number> = {
  Sin: Math.sin, Cos: Math.cos, Tan: Math.tan,
  Cot: (a) => 1 / Math.tan(a), Sec: (a) => 1 / Math.cos(a), Csc: (a) => 1 / Math.sin(a),
  Arcsin: Math.asin, Arccos: Math.acos, Arctan: Math.atan, Arccot: (a) => Math.atan(1 / a),
  Sinh: Math.sinh, Cosh: Math.cosh, Tanh: Math.tanh, Coth: (a) => 1 / Math.tanh(a),
  Sech: (a) => 1 / Math.cosh(a), Csch: (a) => 1 / Math.sinh(a),
  Arsinh: Math.asinh, Arcosh: Math.acosh, Artanh: Math.atanh,
  Arccsc: (a) => Math.asin(1 / a), Arcsec: (a) => Math.acos(1 / a),
  Arcoth: (a) => Math.atanh(1 / a), Arsech: (a) => Math.acosh(1 / a), Arcsch: (a) => Math.asinh(1 / a),
  Exp: Math.exp, Ln: Math.log, Lb: Math.log2, Lg: Math.log10, Sqrt: Math.sqrt, Abs: Math.abs,
  Floor: Math.floor, Ceil: Math.ceil, Ceiling: Math.ceil, Round: Math.round, Sign: Math.sign,
  Square: (a) => a * a,
  Gamma: gamma, Erf: erf, Erfc: erfc,
};
// Typed as words (\operatorname{…} or plain letters MathLive turned into a command).
const WORD: Record<string, (...a: number[]) => number> = {
  sin: Math.sin, cos: Math.cos, tan: Math.tan, exp: Math.exp, ln: Math.log, log: Math.log10, sqrt: Math.sqrt,
  abs: Math.abs, sign: Math.sign, sgn: Math.sign, floor: Math.floor, ceil: Math.ceil, round: Math.round,
  min: Math.min, max: Math.max, atan2: Math.atan2, arctan2: Math.atan2, mod: (a, b) => a - b * Math.floor(a / b),
  sinh: Math.sinh, cosh: Math.cosh, tanh: Math.tanh, asin: Math.asin, acos: Math.acos, atan: Math.atan,
  csc: UNARY.Csc, sec: UNARY.Sec, cot: UNARY.Cot, csch: UNARY.Csch, sech: UNARY.Sech, coth: UNARY.Coth,
  arcsin: Math.asin, arccos: Math.acos, arctan: Math.atan, arccot: UNARY.Arccot,
  arsinh: Math.asinh, arcosh: Math.acosh, artanh: Math.atanh, asinh: Math.asinh, acosh: Math.acosh, atanh: Math.atanh,
  arcsinh: Math.asinh, arccosh: Math.acosh, arctanh: Math.atanh,
  arcsch: UNARY.Arcsch, arsech: UNARY.Arsech, arcoth: UNARY.Arcoth,
  erf, erfc,
};
/** f⁻¹ written as \sin^{-1}: the inverse functions. */
const INVERSE: Record<string, string> = {
  Sin: 'Arcsin', Cos: 'Arccos', Tan: 'Arctan', Cot: 'Arccot', Csc: 'Arccsc', Sec: 'Arcsec',
  Sinh: 'Arsinh', Cosh: 'Arcosh', Tanh: 'Artanh', Coth: 'Arcoth', Sech: 'Arsech', Csch: 'Arcsch',
};
const CONST: Record<string, number> = { Pi: Math.PI, ExponentialE: Math.E, e: Math.E, Pi2: 2 * Math.PI, tau: 2 * Math.PI, phi: (1 + Math.sqrt(5)) / 2 };

/** An error for the user: a slip in the program itself (reading a property of undefined…) is not theirs to fix. */
const readable = (e: unknown) =>
  e instanceof TypeError || e instanceof RangeError || e instanceof ReferenceError || !(e instanceof Error)
    ? "This line can't be read" : e.message;

/** tRanges[i]: the t interval of line i (its own, or the default), for line integrals along its curve. */
export function compileProgram(latexes: string[], off: readonly string[] = [], tRanges: ({ tMin: number; tMax: number } | undefined)[] = []): LineResult[] {
  constantsOff = new Set(off);
  type Line = { index: number; latex: string; empty?: boolean; error?: string; def?: Def };
  const lines: Line[] = latexes.map((l, index) => ({ index, latex: normalize(l) }));
  for (const L of lines) {
    if (!L.latex) { L.empty = true; continue; }
    try { L.def = parseLine(L.latex); } catch (e) {
      // Empty slots still to fill (from the Functions panel: □ × □) are what is wrong.
      L.error = /\\placeholder/.test(latexes[L.index]) ? 'Something is missing' : readable(e);
    }
  }

  // Names defined by the lines: values and variables (a = …), functions (g(x, y) = …), and vectors:
  // fields and constant vectors (a = (1, 2), F(x, y) = …, G = 2a + F). A vector is not a number.
  const vars = new Map<string, Line>();
  const funcs = new Map<string, Line>();
  const vecLines = new Map<string, Line>(); // named vectors (fields and constants)
  // Curves: a vector in t (the parameter `param`); a line t = … makes t a number instead.
  const curveParam = new Map<Line, string>();
  const curveNames = new Set<string>();
  const vecNames = () => new Set(vecLines.keys());
  const graphLines = new Set<Line>(); // y = …, x = …, z = …
  // Every function the lines define, before they are sorted: g(1, 2) calls g, it is not g times a list.
  const funcLines = new Set(lines.flatMap((L) => (L.def?.kind === 'func' ? [L.def.name] : [])));
  const tDefined = lines.some((L) => L.def?.kind === 'assign' && L.def.name === 't' && !components(L.def.expr, undefined, funcLines));
  for (const L of lines) {
    const d = L.def;
    if (!d || L.error || d.kind === 'expr' || d.kind === 'equation') continue;
    // y = f(x), x = f(y), z = f(x, y): graphs and surfaces (the coordinates keep their meaning elsewhere).
    if (AXES.has(d.name)) {
      if (d.kind === 'assign') graphLines.add(L);
      else L.error = `${d.name} is a coordinate: write ${d.name} = …, a ${d.name === 'z' ? 'surface' : 'graph'}`;
      continue;
    }
    if (isConstant(d.name)) {
      const shown: Record<string, string> = { Pi: 'π', Pi2: 'π', ExponentialE: 'e', gamma: 'γ', tau: 'τ', phi: 'ϕ' };
      L.error = `${shown[d.name] ?? d.name} is a built-in constant: turn it off in the settings to use it as a name`;
      continue;
    }
    // One name, one line: a second F(x, y) = … would quietly replace the first.
    if (vars.has(d.name) || funcs.has(d.name) || vecLines.has(d.name) || curveNames.has(d.name)) { L.error = `${d.name} is defined twice`; continue; }
    if (d.kind === 'func' && components(d.expr, undefined, funcLines)) {
      if (d.params.length === 1 && !AXES.has(d.params[0])) { curveParam.set(L, d.params[0]); curveNames.add(d.name); continue; }
      if (!d.params.every((p) => AXES.has(p))) { L.error = 'A field takes the coordinates, F(x, y) or F(x, y, z); a curve one parameter, r(t)'; continue; }
      vecLines.set(d.name, L);
      continue;
    }
    const map = d.kind === 'assign' ? vars : funcs;
    if (WORD[d.name] || UNARY[d.name] || CALC.has(d.name)) { L.error = `${d.name} is a built-in function`; continue; }
    map.set(d.name, L);
  }
  // a = … lines that are vectors: written as one, or built from other vectors (G = 2a), in any order.
  for (let changed = true; changed;) {
    changed = false;
    for (const [name, L] of vars) {
      const d = L.def as Extract<Def, { kind: 'assign' }>;
      if (!isVec(d.expr, vecNames(), funcs)) continue;
      vars.delete(name);
      changed = true;
      if (!tDefined && mentions(d.expr, 't')) { curveParam.set(L, 't'); curveNames.add(name); } else vecLines.set(name, L);
    }
    // r(t) = a × (…), F(x, y) = a + (y, x): vectors built from others, as curves and fields.
    for (const [name, L] of funcs) {
      const d = L.def as Extract<Def, { kind: 'func' }>;
      if (!isVec(d.expr, vecNames(), funcs)) continue;
      funcs.delete(name);
      changed = true;
      if (d.params.length === 1 && !AXES.has(d.params[0])) { curveParam.set(L, d.params[0]); curveNames.add(name); }
      else if (d.params.every((p) => AXES.has(p))) vecLines.set(name, L);
      else L.error = 'A field takes the coordinates, F(x, y) or F(x, y, z); a curve one parameter, r(t)';
    }
  }
  for (const L of lines) {
    if (L.def?.kind === 'expr' && !L.error && !tDefined && mentions(L.def.expr, 't') && isVec(L.def.expr, vecNames(), funcs)) curveParam.set(L, 't');
  }

  const assumed = new Set<string>(); // names taken as 1 while collecting every undefined name of a line
  const varCache = new Map<string, Fn>();
  const vecCache = new Map<string, Vec>();
  const funcCache = new Map<string, { params: string[]; body: Fn }>();
  const visiting = new Set<string>();

  function compileVar(name: string): Fn {
    const hit = varCache.get(name);
    if (hit) return hit;
    if (visiting.has(name)) throw new Error(`${name} is defined in terms of itself`);
    visiting.add(name);
    try {
      const L = vars.get(name)!;
      if (L.error) throw new Error(`${name} has an error`);
      const f = node((L.def as Extract<Def, { kind: 'assign' }>).expr, []);
      varCache.set(name, f);
      return f;
    } finally { visiting.delete(name); }
  }
  function compileVec(name: string): Vec {
    const hit = vecCache.get(name);
    if (hit) return hit;
    if (visiting.has(name)) throw new Error(`${name} is defined in terms of itself`);
    visiting.add(name);
    try {
      const L = vecLines.get(name)!;
      if (L.error) throw new Error(`${name} has an error`);
      const v = vec((L.def as Extract<Def, { kind: 'assign' | 'func' }>).expr, []);
      vecCache.set(name, v);
      return v;
    } finally { visiting.delete(name); }
  }
  function compileFunc(name: string) {
    const hit = funcCache.get(name);
    if (hit) return hit;
    if (visiting.has(name)) throw new Error(`${name} is defined in terms of itself`);
    visiting.add(name);
    try {
      const L = funcs.get(name)!;
      if (L.error) throw new Error(`${name} has an error`);
      const d = L.def as Extract<Def, { kind: 'func' }>;
      const r = { params: d.params, body: node(d.expr, d.params) };
      funcCache.set(name, r);
      return r;
    } finally { visiting.delete(name); }
  }

  /** A node as a function of the environment. `params`: the names that are arguments here. */
  function node(j: Json, params: string[]): Fn {
    if (typeof j === 'number') return () => j;
    if (typeof j === 'object' && j !== null && !isArr(j) && 'num' in (j as object)) {
      const v = parseFloat((j as { num: string }).num);
      return () => v;
    }
    const n = nameOf(j);
    if (n !== null) {
      const p = params.indexOf(n);
      if (p >= 0) return (e) => e.args[p];
      if (n === 'x') return (e) => e.x;
      if (n === 'y') return (e) => e.y;
      if (n === 'z') return (e) => e.z;
      if (n in CONST && !isOff(n)) { const v = CONST[n]; return () => v; }
      if (vars.has(n)) return compileVar(n);
      // γ is the Euler–Mascheroni constant, unless it is turned off in the settings.
      if (n === 'gamma' && !isOff(n)) return () => EULER_GAMMA;
      if (vecLines.has(n)) throw new Error(`${n} is a vector: |${n}| is its length`);
      if (curveNames.has(n)) throw new Error(`${n} is a curve: use its components here`);
      if (n === 't') throw new Error('t is the parameter of a curve: write (x(t), y(t), z(t)), or define t = …');
      if (n in UNIT) throw new Error(`${n} is a unit vector: write the field as u î + v ĵ`);
      if (n === CROSS) throw new Error('× goes between two vectors: a × b');
      if (CALC.has(n)) throw new Error(n === 'grad' ? '∇ takes a function: ∇f, ∇(x² + y²)' : `${n} takes a field: ${n}(F)`);
      if (isPd(n)) pdApply(n, [], params); // says what is missing
      if (/Infinity$/.test(n)) throw new Error('∞ is not a number a field can take: write a large number instead');
      if (n.startsWith("'")) throw new Error("Text can't be part of a field");
      if (assumed.has(n)) return () => 1;
      throw new UndefinedName(n);
    }
    if (!isArr(j)) throw new Error("Can't read this");
    const h = j[0] as string;
    const args = j.slice(1);
    const sub = (k: number) => node(args[k], params);
    switch (h) {
      case 'Delimiter': {
        const items = delimited(j);
        if (items.length !== 1) throw new Error(listError(items.length));
        return node(items[0], params);
      }
      case 'Add': { const fs = args.map((a) => node(a, params)); return (e) => { let s = 0; for (const f of fs) s += f(e); return s; }; }
      case 'Subtract': { const a = sub(0), b = sub(1); return (e) => a(e) - b(e); }
      case 'Negate': { const a = sub(0); return (e) => -a(e); }
      case 'Multiply': {
        // With vectors in it: a · b, (a × b) · c, a · î.
        if (args.some((a) => nameOf(a) === CROSS || isVec(a, vecNames(), funcs))) {
          const r = product(args, params);
          if ('v' in r) throw new Error('This is a vector, where a number is needed: |…| is its length');
          return r.s;
        }
        const fs = args.map((a) => node(a, params));
        return (e) => { let s = 1; for (const f of fs) s *= f(e); return s; };
      }
      case 'Divide': case 'Rational': { const a = sub(0), b = sub(1); return (e) => a(e) / b(e); }
      case 'Power': {
        const a = sub(0), b = sub(1);
        return (e) => Math.pow(a(e), b(e));
      }
      case 'Sqrt': { const a = sub(0); return (e) => Math.sqrt(a(e)); }
      case 'Root': { const a = sub(0), n = sub(1); return (e) => { const v = a(e), k = n(e); return v < 0 && k % 2 === 1 ? -Math.pow(-v, 1 / k) : Math.pow(v, 1 / k); }; }
      case 'Log': {
        const a = sub(0);
        if (args.length > 1) { const b = sub(1); return (e) => Math.log(a(e)) / Math.log(b(e)); }
        return (e) => Math.log10(a(e));
      }
      case 'Max': case 'Min': { const fs = args.map((a) => node(a, params)); const m = h === 'Max' ? Math.max : Math.min; return (e) => m(...fs.map((f) => f(e))); }
      case 'Mod': { const a = sub(0), b = sub(1); return (e) => { const x = a(e), m = b(e); return x - m * Math.floor(x / m); }; }
      case 'Arctan2': { const a = sub(0), b = sub(1); return (e) => Math.atan2(a(e), b(e)); }
      case 'InvisibleOperator': {
        const c = calcOf(j);
        if (c?.op === 'grad') throw new Error('∇f is a vector: |∇f| is its length');
        if (c?.at) throw new Error(`${c.op}(F)(p), the value at a point, goes on a line of its own`);
        if (c?.op === 'div') return divergence(c.arg, params);
        if (c) throw new Error('curl F is a vector: |curl F| is its length');
        return invisible(args, params);
      }
      case 'Abs': {
        // |a| of a vector: its length.
        if (args.length === 1 && isVec(args[0], vecNames(), funcs)) {
          const v = vec(args[0], params);
          return (e) => { const [a, b, c] = v.fs; return Math.hypot(a(e), b(e), c(e)); };
        }
        break;
      }
      case 'Factorial': { const a = sub(0); return (e) => gamma(a(e) + 1); }
      case 'Apply': {
        // \sin^{-1}(x): Apply(InverseFunction(Sin), x)
        const fnName = head(args[0]) === 'InverseFunction' ? INVERSE[String((args[0] as Json[])[1])] : undefined;
        if (fnName && args.length === 2) { const a = sub(1), f = UNARY[fnName]; return (e) => f(a(e)); }
        break;
      }
      case 'Sequence': throw new Error(listError(args.length));
      // \arctan(y, x): the angle of (x, y), as atan2.
      case 'Arctan': if (args.length === 2) { const a = sub(0), b = sub(1); return (e) => Math.atan2(a(e), b(e)); } break;
      case 'Equal': throw new Error('Only one = in a line');
      case 'LineIntegral': {
        if (args[3] === 'arc') { const r = arcIntegral(args[0] === true, args[1], args[2], params); if ('v' in r) throw new Error('∫_C F ds of a vector is a vector, where a number is needed: |…| is its length'); return r.s; }
        return lineIntegral(args[0] === true, args[1], args[2], params, args[3] === 'flux');
      }
    }
    if (UNARY[h] && args.length === 1) { const a = sub(0), f = UNARY[h]; return (e) => f(a(e)); }
    throw new Error(UNSUPPORTED[h] ?? `This tool can't work out ${h} yet`);
  }

  /** Products written side by side (2xy, x\sin y) and calls: g(x, y), \operatorname{max}(a, b). */
  function invisible(items: Json[], params: string[]): Fn {
    const fs: Fn[] = [];
    for (let k = 0; k < items.length; k++) {
      const it = items[k];
      if (head(it) === 'HorizontalSpacing') continue;
      // ∂/∂x: the partial derivative of all that follows it.
      const pd = nameOf(it);
      if (isPd(pd)) {
        const r = pdApply(pd, items.slice(k + 1), params);
        if ('v' in r) throw new Error('This is a vector, where a number is needed: |…| is its length');
        fs.push(r.s);
        break;
      }
      const next = items[k + 1];
      const n = nameOf(it) ?? (head(it) === 'Operator' || head(it) === 'OperatorName' ? nameOf((it as Json[])[1]) : null);
      if (n && head(next) === 'Delimiter') {
        // A call: a function of the list, or a built-in word.
        const argFs = delimited(next as Json[]).map((a) => node(a, params));
        k++;
        if (funcs.has(n)) {
          const F = compileFunc(n);
          if (F.params.length !== argFs.length) throw new Error(`${n} takes ${F.params.length} argument${F.params.length === 1 ? '' : 's'}`);
          const body = F.body;
          fs.push((e) => body({ x: e.x, y: e.y, z: e.z, args: argFs.map((f) => f(e)) }));
          continue;
        }
        // A built-in word, or a function the parser named (\exp( … ) comes as Exp then a bracket).
        const w = WORD[n] ?? (argFs.length === 1 ? UNARY[n] : undefined);
        if (w) { fs.push((e) => w(...argFs.map((f) => f(e)))); continue; }
        if (vecLines.has(n) || curveNames.has(n)) throw new Error(`${n} is a ${vecLines.has(n) ? 'vector' : 'curve'}: use its components here`);
        // Not a function: a product, a·(…).
        const a = node(it, params);
        const inner = node(next, params);
        fs.push((e) => a(e) * inner(e));
        continue;
      }
      fs.push(node(it, params));
    }
    return (e) => { let s = 1; for (const f of fs) s *= f(e); return s; };
  }

  /** A vector expression as three component functions (z = 0 for a 2D one): a list or î ĵ k̂ sum,
   *  a vector's name, and sums, differences, multiples and quotients of those. */
  function vec(j: Json, params: string[]): Vec {
    const comps = components(j, vecNames(), funcs);
    if (comps) {
      const fs = comps.map((c) => node(c, params));
      return { dim: fs.length as 2 | 3, fs: [fs[0], fs[1], fs[2] ?? ZERO] };
    }
    const c = calcOf(j);
    if (c?.op === 'grad') {
      const g = gradOf(c.arg, params);
      if (!c.at) return g;
      // At a point: a constant vector.
      const at = gradPoint(c, g.dim);
      const v = g.fs.map((f) => tidyDerivative(f({ x: at[0], y: at[1], z: at[2] ?? 0, args: [] })));
      return { dim: g.dim, fs: [() => v[0], () => v[1], () => v[2]] };
    }
    if (c?.at) throw new Error(`${c.op}(F)(p), the value at a point, goes on a line of its own`);
    if (c?.op === 'curl') return curlOf(c.arg, params);
    if (c) throw new Error('div F is a number at each point, not a vector');
    const n = nameOf(j);
    if (n !== null && vecLines.has(n) && !params.includes(n)) return compileVec(n);
    if (n !== null && curveNames.has(n)) throw new Error(`${n} is a curve: it can't be used in another line yet`);
    if (!isArr(j)) throw new Error("Can't read this as a vector");
    const h = j[0], args = j.slice(1);
    const vs = (h === 'Add' || h === 'Subtract' || h === 'Negate') ? args.map((a) => {
      if (!isVec(a, vecNames(), funcs)) throw new Error("A vector and a number can't be added: write a vector like (a, b) or a î");
      return vec(a, params);
    }) : [];
    const dimOf = (xs: Vec[]) => (xs.some((x) => x.dim === 3) ? 3 : 2) as 2 | 3;
    const map3 = (f: (k: number) => Fn): Vec['fs'] => [f(0), f(1), f(2)];
    switch (h) {
      case 'Delimiter': {
        const items = delimited(j);
        if (items.length === 1) return vec(items[0], params);
        break;
      }
      case 'Add': return { dim: dimOf(vs), fs: map3((k) => { const fs = vs.map((v) => v.fs[k]); return (e) => { let s = 0; for (const f of fs) s += f(e); return s; }; }) };
      case 'Subtract': return { dim: dimOf(vs), fs: map3((k) => { const a = vs[0].fs[k], b = vs[1].fs[k]; return (e) => a(e) - b(e); }) };
      case 'Negate': return { dim: vs[0].dim, fs: map3((k) => { const a = vs[0].fs[k]; return (e) => -a(e); }) };
      case 'Multiply': {
        const r = product(args, params);
        if ('s' in r) throw new Error('This is a number (a dot product), where a vector is needed');
        return r.v;
      }
      case 'InvisibleOperator': {
        // One vector factor times numbers: 2a, x F, \frac{1}{r} a.
        const factors = args.filter((f) => head(f) !== 'HorizontalSpacing');
        // ∂F/∂x, 2 ∂/∂x (x², y): the partial derivative of what follows, times what is before it.
        const pk = factors.findIndex((f) => isPd(nameOf(f)));
        if (pk >= 0) {
          const r = pdApply(nameOf(factors[pk])!, factors.slice(pk + 1), params);
          if ('s' in r) throw new Error('This is a number at each point, where a vector is needed');
          const before = factors.slice(0, pk);
          if (!before.length) return r.v;
          if (before.some((f) => isVec(f, vecNames(), funcs))) throw new Error('Between two vectors write a · b (dot product) or a × b (cross product)');
          const c = node(before.length === 1 ? before[0] : [h, ...before], params);
          return { dim: r.v.dim, fs: map3((q) => { const a = r.v.fs[q]; return (e) => c(e) * a(e); }) };
        }
        const called = fieldCall(factors, params);
        if (called) return called;
        const at = factors.map((f) => isVec(f, vecNames(), funcs));
        if (at.filter(Boolean).length !== 1) throw new Error('Between two vectors write a · b (dot product) or a × b (cross product)');
        const k = at.indexOf(true);
        const v = vec(factors[k], params);
        const rest = factors.filter((_, i) => i !== k);
        if (!rest.length) return v;
        const c = node(rest.length === 1 ? rest[0] : [h, ...rest], params);
        return { dim: v.dim, fs: map3((q) => { const a = v.fs[q]; return (e) => c(e) * a(e); }) };
      }
      case 'LineIntegral': {
        const r = args[3] === 'arc' ? arcIntegral(args[0] === true, args[1], args[2], params) : null;
        if (r && 'v' in r) return r.v;
        break;
      }
      case 'Divide': {
        if (isVec(args[1], vecNames(), funcs)) throw new Error("A vector can't divide: divide by its length, a / |a|");
        const v = vec(args[0], params), c = node(args[1], params);
        return { dim: v.dim, fs: map3((q) => { const a = v.fs[q]; return (e) => a(e) / c(e); }) };
      }
    }
    throw new Error("Can't read this as a vector");
  }

  /** The vector div or curl is taken of, compiled (it has to be one). */
  function calcArg(arg: Json, params: string[], op: string): Vec {
    const n = nameOf(arg);
    if (n !== null && !vecLines.has(n) && !vars.has(n) && !funcs.has(n) && !curveNames.has(n) && !params.includes(n)) {
      // An unnamed field, (u, v), is shown as F (F₁, …), but that label is not a name to use.
      if (/^F(_\d+)?$/.test(n) && lines.some((L) => L.def?.kind === 'expr' && components(L.def.expr, vecNames(), funcs))) {
        throw new Error(`The field shown as ${nameLabel(n)} has no name yet: write it as ${n} = (u, v)`);
      }
      throw new Error(`“${nameLabel(n)}” is not defined: write the field first, ${n} = (u, v)`);
    }
    if (!isVec(arg, vecNames(), funcs)) throw new Error(`${op} takes a vector field: ${op}(F), ${op}(F(x, y, z)) or ${op}((u, v, w))`);
    return vec(arg, params);
  }
  /** ∇f = (∂f/∂x, ∂f/∂y, ∂f/∂z) of a function: a name of the list (f(x, y) = …, also h = x² y) or an
   *  expression. 3D when f takes three coordinates or uses z. f: the function itself. */
  function gradOf(arg: Json, params: string[]): Vec & { f: Fn } {
    const n = nameOf(arg);
    if (n !== null && !params.includes(n)) {
      if (vecLines.has(n)) throw new Error(`${nameLabel(n)} is a vector field: ∇ takes a function. Of a field, ∇·${nameLabel(n)} is the divergence, ∇×${nameLabel(n)} the curl`);
      if (curveNames.has(n)) throw new Error(`${nameLabel(n)} is a curve: ∇ takes a function of x, y (and z)`);
    }
    let f: Fn, dim: 2 | 3;
    if (n !== null && funcs.has(n) && !params.includes(n)) {
      const ps = (funcs.get(n)!.def as Extract<Def, { kind: 'func' }>).params;
      if (ps.length < 2 || ps.length > 3) throw new Error(`∇${nameLabel(n)} takes a function of x, y (and z): ${nameLabel(n)}(x, y) = …`);
      const coords = ['x', 'y', 'z'].slice(0, ps.length);
      f = node(['InvisibleOperator', n, ['Delimiter', ['Sequence', ...coords]]], params);
      dim = ps.length === 3 ? 3 : 2;
    } else {
      if (isVec(arg, vecNames(), funcs)) throw new Error('∇ takes a function, a number at each point: ∇f, ∇(x² + y²). Of a field, ∇·F is the divergence, ∇×F the curl');
      f = node(arg, params);
      dim = moves(f, 'z') ? 3 : 2;
    }
    return { dim, f, fs: [partial(f, 'x'), partial(f, 'y'), dim === 3 ? partial(f, 'z') : ZERO] };
  }
  /** The point of ∇f(p): 2 or 3 numbers (3 for a function of x, y, z). */
  function gradPoint(c: { arg: Json; at?: Json[] }, dim: 2 | 3): number[] {
    const of = nameOf(c.arg);
    const shown = of ? `∇${nameLabel(of)}` : '∇f';
    const at = c.at!;
    if (at.length < 2 || at.length > 3) throw new Error(`Write the point after it: ${shown}(1, 2), or (1, 2, 3) in space`);
    if (dim === 3 && at.length === 2) throw new Error(`${of ? nameLabel(of) : 'It'} is a function of x, y and z: the point is (x, y, z)`);
    const fs = at.map((a) => node(a, []));
    const e0: Env = { x: 0, y: 0, z: 0, args: [] }, e1: Env = { x: 0.731, y: -1.37, z: 0.517, args: [] };
    if (fs.some((f) => !Object.is(f(e0), f(e1)))) throw new Error('The point is numbers: x, y, z are not set here');
    const p = fs.map((f) => f(e0));
    if (!p.every(Number.isFinite)) throw new Error('The point is too far out: its coordinates are not finite numbers');
    return p;
  }
  /** ∂f/∂(axis) by central differences, with a step that grows with the coordinate. */
  function partial(f: Fn, axis: 'x' | 'y' | 'z'): Fn {
    const p: Env = { x: 0, y: 0, z: 0, args: [] }, q: Env = { x: 0, y: 0, z: 0, args: [] };
    return (e) => {
      const h = 1e-5 * Math.max(1, Math.abs(e[axis]));
      p.x = q.x = e.x; p.y = q.y = e.y; p.z = q.z = e.z; p.args = q.args = e.args;
      p[axis] += h; q[axis] -= h;
      return (f(p) - f(q)) / (2 * h);
    };
  }
  /** ∂u/∂x + ∂v/∂y (+ ∂w/∂z). */
  function divergence(arg: Json, params: string[]): Fn {
    const v = calcArg(arg, params, 'div');
    const ds = [partial(v.fs[0], 'x'), partial(v.fs[1], 'y'), ...(v.dim === 3 ? [partial(v.fs[2], 'z')] : [])];
    return (e) => { let s = 0; for (const d of ds) s += d(e); return s; };
  }
  /** (∂w/∂y − ∂v/∂z, ∂u/∂z − ∂w/∂x, ∂v/∂x − ∂u/∂y): a 3D vector (for a 2D field, (0, 0, ∂v/∂x − ∂u/∂y)). */
  function curlOf(arg: Json, params: string[]): Vec {
    const v = calcArg(arg, params, 'curl');
    const [u, w, s] = v.fs;
    const vx = partial(w, 'x'), uy = partial(u, 'y');
    const zc: Fn = (e) => vx(e) - uy(e);
    if (v.dim === 2) return { dim: 3, fs: [ZERO, ZERO, zc] };
    const sy = partial(s, 'y'), wz = partial(w, 'z'), uz = partial(u, 'z'), sx = partial(s, 'x');
    return { dim: 3, fs: [(e) => sy(e) - wz(e), (e) => uz(e) - sx(e), zc] };
  }

  /** A curve of the list by name (an unnamed one by the name it is shown with, C, C₁, …), with its
   *  points and velocities at the Gauss nodes of its t interval, worked out once. */
  const pathCache = new Map<string, { pts: number[][]; vel: number[][]; ws: number[]; dim: 2 | 3 } | 'visiting'>();
  function path(name: string, sign: string) {
    const hit = pathCache.get(name);
    const shown = nameLabel(name);
    if (hit === 'visiting') throw new Error(`${sign}_${shown} is used in the curve ${shown} itself`);
    if (hit) return hit;
    const L = curveByName.get(name);
    if (!L) {
      if (vecLines.has(name)) throw new Error(`${sign}_${shown}: ${shown} is a field; under ${sign} goes a curve, like C = (cos t, sin t)`);
      if (vars.has(name) || funcs.has(name)) throw new Error(`${sign}_${shown}: ${shown} is not a curve; write one, ${shown}(t) = (cos t, sin t)`);
      throw new Error(`${sign}_${shown}: no curve is called ${shown}. Curves without a name are C, C₁, C₂, … in order`);
    }
    pathCache.set(name, 'visiting');
    try {
      const { fn, dim } = curve(L.def!.expr, curveParam.get(L)!);
      const range = tRanges[L.index] ?? { tMin: 0, tMax: 2 * Math.PI };
      const { ts, ws } = gaussNodes(range.tMin, range.tMax, LINE_PANELS);
      const o: [number, number, number] = [0, 0, 0];
      const at = (t: number) => { if (!fn(t, o)) throw new Error(`${shown} is not defined at t = ${+t.toPrecision(4)}`); return [o[0], o[1], o[2]]; };
      // r′(t) by a 4-point central difference (the curve is evaluated directly, so truncation is what matters).
      const vel = ts.map((t) => {
        const h = 2e-4 * Math.max(1, Math.abs(t));
        const [a, b, c, d] = [-2, -1, 1, 2].map((k) => at(t + k * h));
        return [0, 1, 2].map((q) => (a[q] - d[q] + 8 * (c[q] - b[q])) / (12 * h));
      });
      const out = { pts: ts.map(at), vel, ws, dim };
      pathCache.set(name, out);
      return out;
    } catch (e) { pathCache.delete(name); throw e; }
  }
  /** ∮_C F · dr: Σ w_k F(r(t_k)) · r′(t_k); the flux ∮_C F · n ds: Σ w_k (u y′ − v x′), n ds being
   *  r′ turned a quarter clockwise. Worked out once unless F uses parameters of a function. */
  function lineIntegral(closed: boolean, curveJ: Json, bodyJ: Json, params: string[], flux = false): Fn {
    const sign = closed ? '∮' : '∫';
    const cs = delimited(curveJ as Json[]);
    const name = cs.length === 1 ? nameOf(cs[0]) : null;
    if (!name) throw new Error(`Under ${sign} goes the name of a curve of the list: ${sign}_C F · dr`);
    const items = delimited(bodyJ as Json[]);
    const body: Json = items.length === 1 ? items[0] : bodyJ;
    if (items.length === 0 || (items.length === 1 && head(items[0]) === 'Error')) throw new Error(`Write the field: ${sign}_C F · dr`);
    const tail = flux ? 'n ds' : 'dr';
    if (!isVec(body, vecNames(), funcs)) throw new Error(`${sign}_C … · ${tail} takes a vector field: ${sign}_C F · ${tail} or ${sign}_C (−y, x) · ${tail}`);
    const v = vec(body, params);
    const P = path(name, sign);
    if (flux && P.dim === 3) throw new Error(`The flux across a curve is for plane curves: ${nameLabel(name)} is a 3D curve. In 3D, flux goes through a surface (not in the tool yet)`);
    const [fu, fv, fw] = v.fs;
    const fn: Fn = (e) => {
      const env: Env = { x: 0, y: 0, z: 0, args: e.args };
      let s = 0;
      for (let k = 0; k < P.ws.length; k++) {
        const p = P.pts[k], r = P.vel[k];
        env.x = p[0]; env.y = p[1]; env.z = p[2];
        const d = flux ? fu(env) * r[1] - fv(env) * r[0] : fu(env) * r[0] + fv(env) * r[1] + (v.dim === 3 ? fw(env) * r[2] : 0);
        if (!Number.isFinite(d)) return NaN;
        s += P.ws[k] * d;
      }
      return s;
    };
    if (params.length) return fn;
    const value = fn({ x: 0, y: 0, z: 0, args: [] });
    if (!Number.isFinite(value)) throw new Error(`The field is not defined (or blows up) somewhere on ${nameLabel(name)}: ${sign} has no value`);
    const tidy = Math.abs(value) < 1e-10 ? 0 : value;
    return () => tidy;
  }

  /** ∫_C f ds = Σ w_k f(r(t_k)) |r′(t_k)|: a number, or of a vector a vector, component by component.
   *  Worked out once unless it uses parameters of a function. */
  function arcIntegral(closed: boolean, curveJ: Json, bodyJ: Json, params: string[]): { s: Fn } | { v: Vec } {
    const sign = closed ? '∮' : '∫';
    const cs = delimited(curveJ as Json[]);
    const name = cs.length === 1 ? nameOf(cs[0]) : null;
    if (!name) throw new Error(`Under ${sign} goes the name of a curve of the list: ${sign}_C f ds`);
    const items = delimited(bodyJ as Json[]);
    const body: Json = items.length === 1 ? items[0] : bodyJ;
    const P = path(name, sign);
    const speed = P.vel.map((r) => Math.hypot(r[0], r[1], r[2]));
    const sum = (f: Fn): Fn => (e) => {
      const env: Env = { x: 0, y: 0, z: 0, args: e.args };
      let s = 0;
      for (let k = 0; k < P.ws.length; k++) {
        const p = P.pts[k];
        env.x = p[0]; env.y = p[1]; env.z = p[2];
        const d = f(env) * speed[k];
        if (!Number.isFinite(d)) return NaN;
        s += P.ws[k] * d;
      }
      return s;
    };
    const once = (f: Fn): Fn => {
      if (params.length) return f;
      const value = f({ x: 0, y: 0, z: 0, args: [] });
      if (!Number.isFinite(value)) throw new Error(`The integrand is not defined (or blows up) somewhere on ${nameLabel(name)}: ${sign} has no value`);
      const tidy = Math.abs(value) < 1e-10 ? 0 : value;
      return () => tidy;
    };
    if (isVec(body, vecNames(), funcs)) {
      const v = vec(body, params);
      return { v: { dim: v.dim, fs: v.fs.map((f, q) => (q === 2 && v.dim === 2 ? ZERO : once(sum(f)))) as Vec['fs'] } };
    }
    return { s: once(sum(node(body, params))) };
  }

  /** ∂ⁿf/∂(axes) by nested central differences, the step growing with the order so that rounding
   *  stays small next to it. What is below the rounding noise of the differences is 0 (so ∂²x/∂x²
   *  is 0, not specks of 10⁻⁹). An axis that is a parameter here (g(x, y) = ∂/∂x …) is that argument. */
  function pdFn(f: Fn, axes: Axis[], params: string[]): Fn {
    const n = axes.length;
    const base = n === 1 ? 1e-5 : n === 2 ? 1e-4 : 1e-3;
    const idx = axes.map((a) => params.indexOf(a));
    const ownArgs = idx.some((i) => i >= 0);
    const env: Env = { x: 0, y: 0, z: 0, args: [] };
    const h = axes.map(() => 0);
    let big = 0;
    const get = (k: number) => (idx[k] >= 0 ? env.args[idx[k]] : env[axes[k]]);
    const set = (k: number, v: number) => { if (idx[k] >= 0) env.args[idx[k]] = v; else env[axes[k]] = v; };
    const rec = (k: number): number => {
      if (k === n) { const v = f(env); if (Math.abs(v) > big) big = Math.abs(v); return v; }
      const c = get(k);
      set(k, c + h[k]); const p = rec(k + 1);
      set(k, c - h[k]); const q = rec(k + 1);
      set(k, c);
      return (p - q) / (2 * h[k]);
    };
    return (e) => {
      env.x = e.x; env.y = e.y; env.z = e.z; env.args = ownArgs ? e.args.slice() : e.args;
      let den = 1;
      for (let k = 0; k < n; k++) { h[k] = base * Math.max(1, Math.abs(get(k))); den *= 2 * h[k]; }
      big = 0;
      const d = rec(0);
      return Math.abs(d) < (ROUNDING * 2 ** n * big) / den ? 0 : d;
    };
  }
  /** A partial derivative (the operator Pd…, see isPd) of the factors after it: a number, or a vector
   *  component by component. A function of the coordinates is taken at them (∂g/∂x: of g(x, y)); a
   *  point after it, ∂f/∂x(1, 2), gives the value there. */
  function pdApply(op: string, after: Json[], params: string[]): { s: Fn } | { v: Vec } {
    if (op === PD_ORDER) throw new Error('The orders don’t match: ∂²f/∂x∂y has 2 on top and 2 below');
    const axes = pdAxes(op), shown = pdShown(axes);
    if (axes.length > 3) throw new Error('Partial derivatives go up to the third order');
    const split = pdTarget(after);
    if (split.target === null) throw new Error(`${shown} needs what it differentiates after it: ${shown} (x²y), or ∂f/∂x`);
    let target = split.target;
    const at = split.at; // ∂f/∂x(1, 2): at that point
    const bare = head(target) === 'Delimiter' && delimited(target as Json[]).length === 1 ? delimited(target as Json[])[0] : target;
    const fname = nameOf(bare);
    if (fname && funcs.has(fname) && !params.includes(fname)) {
      const ps = (funcs.get(fname)!.def as Extract<Def, { kind: 'func' }>).params;
      if (!ps.every((q) => AXES.has(q))) throw new Error(`${fname} is a function of ${ps.join(', ')}: write ${shown} ${fname}(x, y)`);
      target = ['InvisibleOperator', fname, ['Delimiter', ps.length === 1 ? ps[0] : ['Sequence', ...ps]]];
    }
    const atFs = at?.map((a) => node(a, params));
    const there = (d: Fn): Fn => {
      if (!atFs) return d;
      const inner: Env = { x: 0, y: 0, z: 0, args: [] };
      return (e) => { inner.x = atFs[0](e); inner.y = atFs[1](e); inner.z = atFs[2] ? atFs[2](e) : 0; inner.args = e.args; return d(inner); };
    };
    if (isVec(target, vecNames(), funcs)) {
      const v = vec(target, params);
      return { v: { dim: v.dim, fs: v.fs.map((f) => there(pdFn(f, axes, params))) as Vec['fs'] } };
    }
    return { s: there(pdFn(node(target, params), axes, params)) };
  }

  /** F(2, 3) or F(2x, y, 1): a field (named with a capital, or written F(x, y) = …) at a point, a
   *  vector; null if the factors are not such a call. */
  function fieldCall(factors: Json[], params: string[]): Vec | null {
    if (factors.length !== 2 || head(factors[1]) !== 'Delimiter') return null;
    const n = nameOf(factors[0]);
    const L = n !== null && !params.includes(n) ? vecLines.get(n) : undefined;
    if (!L || !(L.def?.kind === 'func' || /^[A-Z]/.test(n!))) return null;
    const items = delimited(factors[1] as Json[]);
    const F = compileVec(n!);
    const want = L.def?.kind === 'func' ? L.def.params.length : F.dim;
    if (items.length !== want && !(items.length === 3 && want === 2)) {
      throw new Error(`${n} takes ${want} coordinates: ${n}(${want === 2 ? 'x, y' : 'x, y, z'})`);
    }
    const at = items.map((a) => node(a, params));
    const map3 = (k: number): Fn => {
      const inner: Env = { x: 0, y: 0, z: 0, args: [] }, f = F.fs[k];
      return (e) => { inner.x = at[0](e); inner.y = at[1](e); inner.z = at[2] ? at[2](e) : 0; return f(inner); };
    };
    return { dim: F.dim, fs: [map3(0), map3(1), map3(2)] };
  }

  /** A product written with · and ×, of numbers and vectors (see productIsVec): × first, then left
   *  to right. Two vectors: · is the dot product (a number), × the cross product (a 3D vector; a 2D
   *  vector has z = 0). With a number either is the usual product. */
  function product(factors: Json[], params: string[]): { s: Fn } | { v: Vec } {
    type Val = { s: Fn } | { v: Vec };
    const scale = (c: Fn, v: Vec): Val => ({ v: { dim: v.dim, fs: v.fs.map((a) => (e: Env) => c(e) * a(e)) as Vec['fs'] } });
    const times = (a: Val, b: Val, cross: boolean): Val => {
      if ('s' in a && 's' in b) { const f = a.s, g = b.s; return { s: (e) => f(e) * g(e) }; }
      if ('s' in a) return scale(a.s, (b as { v: Vec }).v);
      if ('s' in b) return scale(b.s, a.v);
      const [a1, a2, a3] = a.v.fs, [b1, b2, b3] = b.v.fs;
      if (!cross) return { s: (e) => a1(e) * b1(e) + a2(e) * b2(e) + a3(e) * b3(e) };
      return {
        v: {
          dim: 3,
          fs: [
            (e) => a2(e) * b3(e) - a3(e) * b2(e),
            (e) => a3(e) * b1(e) - a1(e) * b3(e),
            (e) => a1(e) * b2(e) - a2(e) * b1(e),
          ],
        },
      };
    };
    const parts: Val[] = [];
    let cross = false;
    for (const f of factors) {
      if (head(f) === 'HorizontalSpacing') continue;
      if (nameOf(f) === CROSS) {
        if (!parts.length || cross) throw new Error('× goes between two vectors: a × b');
        cross = true;
        continue;
      }
      const val: Val = isVec(f, vecNames(), funcs) ? { v: vec(f, params) } : { s: node(f, params) };
      parts.push(cross ? times(parts.pop()!, val, true) : val);
      cross = false;
    }
    if (cross || !parts.length) throw new Error('× goes between two vectors: a × b');
    return parts.reduce((a, b) => times(a, b, false));
  }

  /** A field: a vector expression in x, y, z. */
  function field(j: Json): { fn: FieldFn; dim: 2 | 3 } {
    const { dim, fs: [fu, fv, fw] } = vec(j, []);
    const env: Env = { x: 0, y: 0, z: 0, args: [] };
    const fn: FieldFn = (x, y, z, out) => {
      env.x = x; env.y = y; env.z = z;
      out[0] = fu(env); out[1] = fv(env); out[2] = dim === 3 ? fw(env) : 0;
      return Number.isFinite(out[0]) && Number.isFinite(out[1]) && Number.isFinite(out[2]);
    };
    return { fn, dim };
  }

  /** A curve: a vector expression in its parameter; it may not depend on x, y or z. */
  function curve(j: Json, param: string): { fn: CurveFn; dim: 2 | 3 } {
    const { dim, fs } = vec(j, [param]);
    for (const f of fs) {
      const a = f({ x: 0, y: 0, z: 0, args: [0.613] }), b = f({ x: 0.731, y: -1.37, z: 0.517, args: [0.613] });
      if (!Object.is(a, b)) throw new Error(`A curve depends only on ${param}: use either x, y, z (a field) or ${param} (a curve)`);
    }
    const env: Env = { x: 0, y: 0, z: 0, args: [0] };
    const [fx, fy, fz] = fs;
    const fn: CurveFn = (t, out) => {
      env.args[0] = t;
      out[0] = fx(env); out[1] = fy(env); out[2] = dim === 3 ? fz(env) : 0;
      return Number.isFinite(out[0]) && Number.isFinite(out[1]) && Number.isFinite(out[2]);
    };
    return { fn, dim };
  }

  /** Whether a compiled expression changes with x, y or z (tried at two points). */
  /** Whether f changes with one coordinate (tried at two points). */
  const moves = (f: Fn, axis: Axis) => [[0.613, -0.37, 0.41], [-1.27, 0.83, -0.59]].some(([x, y, z]) => {
    const e: Env = { x, y, z, args: [] }, a = f(e);
    e[axis] += 0.731;
    const b = f(e);
    return !Object.is(a, b) && !(Number.isNaN(a) && Number.isNaN(b));
  });
  /** y = f(x), x = f(y): a graph; z = f(x, y): a surface. Of a number, without the coordinate it gives.
   *  With it (y = sin(x y)), or a graph with z (y = x + z), the line is an equation instead. */
  function graph(d: Extract<Def, { kind: 'assign' }>): LineResult {
    const v = d.name as Axis;
    if (isVec(d.expr, vecNames(), funcs)) throw new Error(`${v} = … takes a number, not a vector`);
    const f = node(d.expr, []);
    if (moves(f, v) || (v !== 'z' && moves(f, 'z'))) return implicit(v, d.expr);
    if (v === 'z') {
      const e: Env = { x: 0, y: 0, z: 0, args: [] };
      return { kind: 'surface', fn: (x, y) => { e.x = x; e.y = y; return f(e); } };
    }
    const e: Env = { x: 0, y: 0, z: 0, args: [] };
    return v === 'y'
      ? { kind: 'graph', axis: 'y', fn: (u) => { e.x = u; return f(e); } }
      : { kind: 'graph', axis: 'x', fn: (u) => { e.y = u; return f(e); } };
  }

  /** lhs = rhs: the curve (of x, y) or surface (of x, y, z) where lhs − rhs = 0. */
  function implicit(lhs: Json, rhs: Json): LineResult {
    if (isVec(lhs, vecNames(), funcs) || isVec(rhs, vecNames(), funcs)) throw new Error('An equation of a curve or surface compares numbers, not vectors: |F| = 1, a · r = 0 …');
    const l = node(lhs, []), r = node(rhs, []);
    const f: Fn = (e) => l(e) - r(e);
    const [mx, my, mz] = (['x', 'y', 'z'] as Axis[]).map((a) => moves(f, a));
    if (!mx && !my && !mz) throw new Error('An equation of a curve uses x and y (x² + y² = 1), of a surface also z (x² + y² + z² = 1)');
    const e: Env = { x: 0, y: 0, z: 0, args: [] };
    return { kind: 'implicit', dim: mz ? 3 : 2, fn: (x, y, z) => { e.x = x; e.y = y; e.z = z; return f(e); } };
  }

  const varies = (f: Fn) => {
    const a = f({ x: 0, y: 0, z: 0, args: [] }), b = f({ x: 0.731, y: -1.37, z: 0.517, args: [] });
    return !Object.is(a, b);
  };

  // Unnamed fields, (u, v), are called F, F_1, F_2, … in order, and unnamed curves C, C_1, C_2, …,
  // skipping names other lines use.
  const taken = new Set([...vecLines.keys(), ...curveNames, ...vars.keys(), ...funcs.keys()]);
  const autoIndex: Record<string, number> = { F: 0, C: 0 };
  const autoName = new Map<Line, string>(); // a line keeps its name when it is built again
  const nextName = (base: 'F' | 'C', L: Line) => {
    const had = autoName.get(L);
    if (had) return had;
    for (;;) {
      const k = autoIndex[base]++;
      const n = k === 0 ? base : `${base}_${k}`;
      if (!taken.has(n)) { taken.add(n); autoName.set(L, n); return n; }
    }
  };
  // Curves by the names they are shown with (for ∮_C), unnamed ones named in order first.
  const curveByName = new Map<string, Line>();
  for (const L of lines) {
    if (!curveParam.has(L) || !L.def) continue;
    curveByName.set(L.def.kind === 'expr' || L.def.kind === 'equation' ? nextName('C', L) : L.def.name, L);
  }
  const build = (L: Line): LineResult => {
    const d = L.def!;
    if (graphLines.has(L)) return graph(d as Extract<Def, { kind: 'assign' }>);
    if (d.kind === 'equation') return implicit(d.lhs, d.rhs);
    const param = curveParam.get(L);
    if (param) {
      const { fn, dim } = curve(d.expr, param);
      return { kind: 'curve', name: d.kind === 'expr' ? nextName('C', L) : d.name, dim, fn, param };
    }
    const c = d.kind !== 'func' ? calcOf(d.expr) : null;
    if (c?.op === 'grad') {
      // ∇f: a field (a named one other lines can use); ∇f(1, 2): the vector there, drawn at the point.
      const g = gradOf(c.arg, []);
      const of = nameOf(c.arg) ?? '';
      const name = d.kind === 'assign' ? d.name : '';
      if (!c.at) {
        const { fn, dim } = field(d.expr);
        return { kind: 'field', name: name || `∇${of || '(…)'}`, dim, fn };
      }
      const at = gradPoint(c, g.dim);
      const e: Env = { x: at[0], y: at[1], z: at[2] ?? 0, args: [] };
      // Where f is not defined (a pole), neither is its gradient.
      const singular = !Number.isFinite(g.f(e));
      const v = g.fs.map((f) => (singular ? NaN : tidyDerivative(f(e))));
      const lit = (a: Json): boolean => typeof a === 'number' || (typeof a === 'object' && a !== null && !isArr(a) && 'num' in (a as object))
        || (head(a) === 'Negate' && isArr(a) && lit(a[1]));
      return { kind: 'vector', name, dim: g.dim, value: [v[0], v[1], v[2]], grad: { of, at, constant: c.at!.every(lit) } };
    }
    if (c?.at) {
      // At a point: the coordinates are numbers (or values of other lines), 2 or 3 of them.
      const src = calcArg(c.arg, [], c.op);
      const of = nameOf(c.arg) ?? '';
      if (d.kind === 'assign') throw new Error(`Write ${c.op}(${of || 'F'})(1, 2) without a name`);
      if (c.at.length < 2 || c.at.length > 3) throw new Error(`Write the point after it: ${c.op}(${of || 'F'})(1, 2) or (1, 2, 3)`);
      const fs = c.at.map((a) => node(a, []));
      if (fs.some(varies)) throw new Error('The point is numbers: x, y, z are not set here');
      const at = fs.map((f) => f({ x: 0, y: 0, z: 0, args: [] }));
      if (!at.every(Number.isFinite)) throw new Error('The point is too far out: its coordinates are not finite numbers');
      const e: Env = { x: at[0], y: at[1], z: at[2] ?? 0, args: [] };
      // Where the field itself is not defined (a pole of 1/x at 0), neither are its derivatives:
      // the differences around the point would give a large number of no meaning.
      const singular = !src.fs.every((f) => Number.isFinite(f(e)));
      // Written in numbers, the point can be dragged on the plane (its line rewritten).
      const lit = (a: Json): boolean => typeof a === 'number' || (typeof a === 'object' && a !== null && !isArr(a) && 'num' in (a as object))
        || (head(a) === 'Negate' && isArr(a) && lit(a[1]));
      const constant = c.at.every(lit);
      if (c.op === 'div') return { kind: 'calcAt', op: 'div', of, at, value: [singular ? NaN : tidyZero(divergence(c.arg, [])(e))], constant };
      const cv = curlOf(c.arg, []).fs.map((f) => (singular ? NaN : tidyZero(f(e))));
      return { kind: 'calcAt', op: 'curl', of, at, value: src.dim === 2 ? [cv[2]] : cv, constant };
    }
    if (c) {
      const src = calcArg(c.arg, [], c.op);
      const of = nameOf(c.arg) ?? '';
      const env: Env = { x: 0, y: 0, z: 0, args: [] };
      const name = d.kind === 'assign' ? d.name : '';
      if (c.op === 'div') {
        const f = divergence(c.arg, []);
        // Of a constant vector (F(2, 3), (1, 2)): a number, 0.
        if (!varies(f)) return { kind: 'value', name, value: tidyZero(f({ x: 0, y: 0, z: 0, args: [] })), slider: false };
        const scalar: ScalarFn = (x, y, z) => { env.x = x; env.y = y; env.z = z; return f(env); };
        return { kind: 'calc', op: 'div', name, of, dim: src.dim, scalar, fn: null };
      }
      const cv = curlOf(c.arg, []);
      if (!cv.fs.some(varies)) {
        const p = cv.fs.map((g) => tidyZero(g({ x: 0, y: 0, z: 0, args: [] })));
        // A vector, as other lines use it (C + F), with its name if it has one.
        return { kind: 'vector', name, dim: 3, value: [p[0], p[1], p[2]] };
      }
      const { fn } = field(d.expr);
      const zc = cv.fs[2];
      const scalar: ScalarFn = (x, y, z) => { env.x = x; env.y = y; env.z = z; return zc(env); };
      return { kind: 'calc', op: 'curl', name, of, dim: src.dim, scalar, fn };
    }
    if (d.kind === 'expr') {
      if (isVec(d.expr, vecNames(), funcs)) {
        // Worked out from named vectors and constant (a × b, 2a − b): its value, as a vector with no
        // name. Written out ((1, 0), 2î): a field, the same arrow everywhere.
        if (hasVecPart(d.expr, vecNames())) {
          const v = vec(d.expr, []);
          const at = (x: number, y: number, z: number) => v.fs.map((f) => f({ x, y, z, args: [] }));
          const p = at(0, 0, 0), q = at(0.731, -1.37, 0.517);
          if (p.every((c, k) => Object.is(c, q[k])) && p.every(Number.isFinite)) return { kind: 'vector', name: '', dim: v.dim, value: [p[0], p[1], v.dim === 3 ? p[2] : 0] };
        }
        const { fn, dim } = field(d.expr);
        return { kind: 'field', name: nextName('F', L), dim, fn };
      }
      if (mentions(d.expr, 't') && !tDefined) throw new Error('Write a curve as a list in t: (x(t), y(t), z(t)) or x(t) î + y(t) ĵ + z(t) k̂');
      // A number worked out from the list (a · b, |a × b|): its value.
      let f: Fn | null = null;
      try { f = node(d.expr, []); } catch (e) { if (e instanceof UndefinedName || hasLineInt(d.expr)) throw e; }
      if (f && !varies(f)) {
        const value = f({ x: 0, y: 0, z: 0, args: [] });
        if (Number.isFinite(value)) return { kind: 'value', name: '', value, slider: false };
      }
      if (f && hasPd(d.expr)) throw new Error('This is a number at each point: name it, h = ∂f/∂x, or make a field of it, (∂f/∂x, ∂f/∂y)');
      throw new Error('Write a field: (u, v), F = (u, v) or F = u î + v ĵ');
    }
    if (d.kind === 'func') {
      if (vecLines.get(d.name) === L) {
        const { fn, dim } = field(d.expr);
        if (d.params.length === 3 && dim === 2) throw new Error(`${d.name} has 2 components: write ${d.name}(x, y) = (u, v), or give it a third`);
        return { kind: 'field', name: d.name, dim, fn };
      }
      compileFunc(d.name);
      // f(x, y) = …, a function of the coordinates of the plane: also the surface z = f(x, y).
      if (d.params.length === 2 && d.params.every((p) => p === 'x' || p === 'y') && d.params[0] !== d.params[1]) {
        const f = node(['InvisibleOperator', d.name, ['Delimiter', ['Sequence', ...d.params]]], []);
        const e: Env = { x: 0, y: 0, z: 0, args: [] };
        return { kind: 'surface', name: d.name, fn: (x, y) => { e.x = x; e.y = y; return f(e); } };
      }
      return { kind: 'function', name: d.name, params: d.params };
    }
    if (vecLines.get(d.name) === L) {
      // A named vector. A constant one (no x, y, z) with a lowercase name, a = (1, 2), is a vector,
      // drawn from the origin; a capital name is a field, as usual (F = a: the same arrow everywhere).
      const v = compileVec(d.name);
      const at = (x: number, y: number, z: number) => v.fs.map((f) => f({ x, y, z, args: [] }));
      const p = at(0, 0, 0), q = at(0.731, -1.37, 0.517);
      if (/^[a-z]/.test(d.name) && p.every((c, k) => Object.is(c, q[k]))) {
        if (!p.every(Number.isFinite)) throw new Error(`${d.name} is not defined`);
        return { kind: 'vector', name: d.name, dim: v.dim, value: [p[0], p[1], v.dim === 3 ? p[2] : 0] };
      }
      const { fn, dim } = field(d.expr);
      return { kind: 'field', name: d.name, dim, fn };
    }
    const f = compileVar(d.name);
    if (varies(f)) return { kind: 'variable', name: d.name };
    const value = f({ x: 0, y: 0, z: 0, args: [] });
    const slider = typeof d.expr === 'number' || (head(d.expr) === 'Negate' && typeof (d.expr as Json[])[1] === 'number')
      || (typeof d.expr === 'object' && d.expr !== null && !isArr(d.expr) && 'num' in (d.expr as object));
    return { kind: 'value', name: d.name, value, slider };
  };

  return lines.map((L): LineResult => {
    if (L.empty) return { kind: 'empty' };
    if (L.error) return { kind: 'error', error: L.error };
    try {
      return build(L);
    } catch (e) {
      if (!(e instanceof UndefinedName)) return { kind: 'error', error: readable(e) };
      // Every undefined name of the line, not just the first: try again with them taken as 1.
      const names = [e.name];
      for (let k = 0; k < 12; k++) {
        assumed.add(names[names.length - 1]);
        varCache.clear(); funcCache.clear();
        try { build(L); break; } catch (e2) {
          if (!(e2 instanceof UndefinedName) || names.includes(e2.name)) break;
          names.push(e2.name);
        }
      }
      assumed.clear(); varCache.clear(); funcCache.clear();
      const missing = names.map((n) => ({ name: n, latex: nameLatex(n), label: nameLabel(n) }));
      const shown = names.map((n) => `“${nameLabel(n)}”`);
      const error = shown.length === 1 ? `${shown[0]} is not defined`
        : `${shown.slice(0, -1).join(', ')} and ${shown[shown.length - 1]} are not defined`;
      return { kind: 'error', error, missing };
    }
  });
}

const GREEK = new Set(['alpha', 'beta', 'gamma', 'delta', 'epsilon', 'zeta', 'eta', 'theta', 'iota', 'kappa', 'lambda', 'mu',
  'nu', 'xi', 'pi', 'rho', 'sigma', 'tau', 'upsilon', 'phi', 'chi', 'psi', 'omega']);
/** The LaTeX of a name, for “name = 1” lines: a_1 -> a_{1}, alpha -> \alpha. */
/** A name as text: alpha -> α, F_1 -> F₁. */
function nameLabel(name: string) {
  const m = /^([A-Za-z]+)(_.+)?$/.exec(name);
  return prettyName(m ? (GREEK_CHAR[m[1]] ?? m[1]) + (m[2] ?? '') : name);
}

function nameLatex(name: string) {
  const m = /^([A-Za-z]+)(?:_(.+))?$/.exec(name);
  if (!m) return name;
  const base = GREEK.has(m[1]) ? `\\${m[1]}` : m[1];
  return m[2] !== undefined ? `${base}_{${m[2]}}` : base;
}

/** Divergence and curl of a field at a point, by central differences. In 2D the curl is the
 *  z component, ∂v/∂x − ∂u/∂y; in 3D it is the vector (∂w/∂y − ∂v/∂z, ∂u/∂z − ∂w/∂x, ∂v/∂x − ∂u/∂y). */
export function divCurl(fn: FieldFn, dim: 2 | 3, x: number, y: number, z: number, scale: number) {
  const h = Math.max(1e-7, scale * 1e-5) * Math.max(1, Math.hypot(x, y, z) / scale);
  const a: [number, number, number] = [0, 0, 0], b: [number, number, number] = [0, 0, 0];
  const d = (axis: 0 | 1 | 2): [number, number, number] | null => {
    const p = [x, y, z], q = [x, y, z];
    p[axis] += h; q[axis] -= h;
    if (!fn(p[0], p[1], p[2], a) || !fn(q[0], q[1], q[2], b)) return null;
    return [(a[0] - b[0]) / (2 * h), (a[1] - b[1]) / (2 * h), (a[2] - b[2]) / (2 * h)];
  };
  const dx = d(0), dy = d(1), dz = dim === 3 ? d(2) : [0, 0, 0] as [number, number, number];
  if (!dx || !dy || !dz) return null;
  const div = dx[0] + dy[1] + (dim === 3 ? dz[2] : 0);
  const curl: [number, number, number] = [dy[2] - dz[1], dz[0] - dx[2], dx[1] - dy[0]];
  return { div, curl };
}

// Line integrals by composite 5-point Gauss–Legendre quadrature, as the complex grapher's contour
// integrals: exact for polynomials of degree 9 on each panel, so smooth integrands converge fast.
const GL_X = [-0.906179845938664, -0.5384693101056831, 0, 0.5384693101056831, 0.906179845938664];
const GL_W = [0.2369268850561891, 0.4786286704993665, 0.5688888888888889, 0.4786286704993665, 0.2369268850561891];
const LINE_PANELS = 120; // 600 nodes along a curve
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

/** The rounding of a value, relative to its size (a few times the machine epsilon). */
const ROUNDING = 1e-15;

/** A derivative worked out numerically: what is left of 0 by rounding (1e-11) is 0. */
const tidyZero = (v: number) => (Math.abs(v) < 1e-7 ? 0 : v);
/** A derivative at a point: also the round-off of the differences in its last digits (4.000000000004 → 4). */
const tidyDerivative = (v: number) => (Number.isFinite(v) ? +tidyZero(v).toPrecision(10) : v);

/** How a div or curl line is named in the legend and probe: its own name (D = div F), else ∇·F, ∇×F. */
export function calcLabel(r: { op: 'div' | 'curl'; name: string; of: string }) {
  return r.name ? prettyName(r.name) : `${r.op === 'div' ? '∇·' : '∇×'}${r.of ? prettyName(r.of) : '(…)'}`;
}

const SUB: Record<string, string> = { 0: '₀', 1: '₁', 2: '₂', 3: '₃', 4: '₄', 5: '₅', 6: '₆', 7: '₇', 8: '₈', 9: '₉' };
/** A name for display: F_1 -> F₁, F_ab -> F_ab. */
export function prettyName(name: string) {
  return name.replace(/_(\w+)$/, (_, s: string) => (/^\d+$/.test(s) ? [...s].map((c) => SUB[c]).join('') : `_${s}`));
}
