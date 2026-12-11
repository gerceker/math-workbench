// Names that hold vectors (a = (1, 2), F = …, r(t) = …) are written bold with an arrow, \vec{\mathbf{a}},
// wherever they appear in the list; a name that stops being a vector goes back to a plain letter.

const GREEK = new Set(['alpha', 'beta', 'gamma', 'delta', 'epsilon', 'varepsilon', 'zeta', 'eta', 'theta', 'vartheta', 'iota',
  'kappa', 'lambda', 'mu', 'nu', 'xi', 'pi', 'rho', 'sigma', 'tau', 'upsilon', 'phi', 'varphi', 'chi', 'psi', 'omega']);

/** Commands whose braced argument is a name or text, not maths: left as it is. */
const VERBATIM = new Set(['\\operatorname', '\\operatorname*', '\\mathrm', '\\text', '\\textrm', '\\begin', '\\end']);

/** How a vector's name is written: bold with an arrow (Greek letters with \boldsymbol). */
const decorated = (base: string) => (base.startsWith('\\') ? `\\vec{\\boldsymbol{${base}}}` : `\\vec{\\mathbf{${base}}}`);

/** The line with every vector name back to a plain letter: \vec{\mathbf{a}}, \vec{a}, \mathbf{a} -> a
 *  (not \hat{\mathbf{k}}, a unit vector). */
export function plainVectors(latex: string): string {
  // A letter right after a command needs a space, or it joins it: \times\vec{b} -> \times b, not \timesb.
  const name = (b: string, at: number, s: string) => (/^[a-zA-Z]/.test(b) && /\\[a-zA-Z]+$/.test(s.slice(0, at)) ? ' ' : '') + b;
  return latex
    .replace(/\\vec\s*\{\s*\\(?:mathbf|boldsymbol|bm)\s*\{\s*(\\?[a-zA-Z]+)\s*\}\s*\}/g, (_, b: string, at: number, s: string) => name(b, at, s))
    .replace(/\\vec\s*\{\s*(\\?[a-zA-Z]+)\s*\}/g, (_, b: string, at: number, s: string) => name(b, at, s))
    .replace(/(?<!\\hat\{)\\(?:mathbf|boldsymbol|bm)\s*\{\s*([a-zA-Z]|\\[a-zA-Z]+)\s*\}/g, (m, b: string, at: number, s: string) => (b.length === 1 || GREEK.has(b.slice(1)) ? name(b, at, s) : m));
}

/** The line with every name in `vectors` (as the compiler names them: a, F_1, alpha) written as a
 *  vector, and every other name plain. Commands, text, \operatorname{…} and powers are left alone. */
export function decorateVectors(latex: string, vectors: Set<string>): string {
  const plain = plainVectors(latex);
  const tokens = plain.match(/\\[a-zA-Z]+\*?|\\.|\s+|[^]/g) ?? [];
  let out = '';
  // The extent of a braced group or single token after position k (skipping spaces): [start, end].
  const argEnd = (k: number) => {
    let i = k + 1;
    while (i < tokens.length && /^\s+$/.test(tokens[i])) i++;
    if (tokens[i] !== '{') return i;
    for (let depth = 0; i < tokens.length; i++) {
      if (tokens[i] === '{') depth++;
      else if (tokens[i] === '}' && --depth === 0) break;
    }
    return i;
  };
  for (let t = 0; t < tokens.length; t++) {
    const tok = tokens[t];
    if (VERBATIM.has(tok) || tok === '^') {
      const e = argEnd(t);
      out += tokens.slice(t, e + 1).join('');
      t = e;
      continue;
    }
    const greek = tok.startsWith('\\') && GREEK.has(tok.slice(1));
    if (!/^[a-zA-Z]$/.test(tok) && !greek) { out += tok; continue; }
    // A name: the letter and its subscript, a_1 or F_{12}.
    let name = greek ? tok.slice(1) : tok;
    let sub = '';
    if (tokens[t + 1] === '_') {
      const e = argEnd(t + 1);
      sub = tokens.slice(t + 1, e + 1).join('');
      const inner = tokens.slice(t + 2, e + 1).join('').replace(/^\s*\{|\}\s*$/g, '').trim();
      name += `_${inner}`;
    }
    out += (vectors.has(name) ? decorated(tok) : tok) + sub;
    if (sub) t = argEnd(t + 1);
  }
  return out;
}
