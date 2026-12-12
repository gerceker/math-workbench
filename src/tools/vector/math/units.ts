// The unit vectors i, j, k are written bold with a hat, î ĵ k̂, so they stand apart from variables.
// In a line each is one symbol of its own, \ui, \uj, \uk (MathLive macros, UNIT_MACROS): drawn with a
// dotless ı and ȷ so the hat sits where the dot would be, and k̂'s hat moved over the k (centred on
// its box it looks off to the right). The compiler reads them as i, j, k. Typing does most of it
// (the shortcuts below); hatUnits tidies up a line when it is left.

/** How \ui, \uj, \uk are drawn. */
export const UNIT_MACROS: Record<string, string> = {
  ui: '\\hat{\\mathbf{\\imath}}',
  uj: '\\hat{\\mathbf{\\jmath}}',
  uk: '\\hat{\\mathbf{k}\\mkern-6mu}\\mkern6mu',
};

/** The unit vector î, ĵ or k̂ in a line. */
export const HAT = (c: string) => `\\u${c}`;
/** The same, written out: for places without the macros (Functions panel labels). */
export const HAT_SHOWN = (c: string) => UNIT_MACROS[`u${c}`];

/** Typed i, j, k become î, ĵ, k̂: alone after a number, an operator, a bracket or at the start, and
 *  straight after x, y, z, t and the letters for which letter + i/j/k starts no word MathLive or the
 *  compiler knows (x i is x times i). Not after s, p, m, … so sin, pi and min still type as words;
 *  those are caught by hatUnits when the line is left. (t i gives up MathLive's "times" for ×;
 *  \times still types it.) */
export const UNIT_SHORTCUTS: Record<string, { value: string; after: string } | string> = {};
for (const c of 'ijk') {
  UNIT_SHORTCUTS[c] = { value: HAT(c), after: 'nothing|digit|binop|relop|punct|openfence|closefence|space|frac|surd' };
  for (const v of 'xyztabcgoquw') UNIT_SHORTCUTS[v + c] = v + HAT(c);
}

/** The same choice made from what is in the line, for a key i, j or k: MathLive's shortcuts only
 *  see letters typed one after the other, so x, Backspace … i, or i typed after moving the caret,
 *  stayed a plain i until the line was left. `prefix` is the LaTeX from the start of the line to the
 *  caret, `prev` the last thing before the caret in its own group ('' at the start of one), `value`
 *  the whole line. Returns what to insert: î, ĵ, k̂, the plain letter (first in a subscript, power or
 *  denominator: F_i, e^{i…}, an index), or null to type the key as usual. */
/** Words of the tool typed as letters that have an i, j or k in them, turned into a symbol when complete. */
const SPELLED = ['partial'];

export function unitForKey(key: string, prefix: string, prev: string, value: string): string | null {
  if (!/^[ijk]$/.test(key)) return null;
  const clean = (t: string) => t.replace(/\\placeholder\{\}/g, '').replace(/\s+/g, '');
  const p = clean(prefix), b = clean(prev), v = clean(value);
  const last = /(\\[a-zA-Z]+|\\.|\S)$/.exec(p)?.[1] ?? '';
  // Spelling a word with i, j or k in it (partial: the t before the i would make it t î).
  const run = /(?:^|[^a-zA-Z\\])([a-zA-Z]+)$/.exec(p)?.[1];
  if (run && SPELLED.some((w) => w.startsWith(run + key))) return null;
  // At the start of a group that is not a bracket: just after F in F_{…} (the rest of the line starts
  // with the script), or inside a structure the text before the caret is cut from (a denominator).
  if (b === '' && p !== '' && (/^[_^]/.test(v.slice(p.length)) || !v.startsWith(p))) return /^[)\]}]$/.test(last) ? HAT(key) : key;
  const ok =
    last === '' || // the start of the line
    /^[\d.]$/.test(last) || // a number
    /^[xyztabcgoquw]$/.test(last) || // the letters above
    /^[+\-=,([]$/.test(last) || /^\\(?:cdot|times|pm|left)$/.test(last) || // an operator, an open bracket
    /^[)\]}]$/.test(last) || // a closing bracket, a fraction, a root, a vector's name
    /^\\u[ijk]$/.test(last); // another unit vector
  return ok ? HAT(key) : null;
}

/** Commands whose braced argument is a name or text, not maths: left as it is. */
const VERBATIM = new Set(['\\operatorname', '\\operatorname*', '\\mathrm', '\\text', '\\textrm', '\\begin', '\\end']);

/** Every i, j, k in a line written as î ĵ k̂ (HAT): plain letters, \hat i, \vec i, \mathbf i, and
 *  \hat{\mathbf{i}}, \hat{\mathbf{\imath}} as earlier versions wrote them.
 *  Names and text (\operatorname{sign}), subscripts (F_i) and powers are left alone. */
export function hatUnits(latex: string): string {
  // A unit vector already found is held as MARK + I/J/K, so the scan below doesn't see a bare letter.
  const MARK = '\u0001';
  const held = (_: string, c: string) => MARK + c.toUpperCase();
  // The canonical form and the other ways of writing a unit vector, out of the way first.
  const s = latex
    .replace(/\\u([ijk])(?![a-zA-Z])\s?/g, held)
    .replace(/\\hat\{\\(?:mathbf|boldsymbol|bm)\{\\([ij])math\}\}/g, held)
    .replace(/\\hat\{\\mathbf\{([ijk])\}\}/g, held)
    .replace(/\\(?:hat|vec|mathbf|boldsymbol|bm)\s*\{\s*(?:\\mathbf\{|\\boldsymbol\{)?([ijk])\}?\s*\}/g, held)
    .replace(/\\(?:hat|vec)\s*\{\\([ij])math\}/g, held);
  const tokens = s.match(/\\[a-zA-Z]+\*?|\\.|\s+|[^]/g) ?? [];
  let out = '';
  for (let t = 0; t < tokens.length; t++) {
    const tok = tokens[t];
    // A braced group or single token copied as it is (after a verbatim command, _ or ^).
    const copyArg = () => {
      let k = t + 1;
      while (k < tokens.length && /^\s+$/.test(tokens[k])) k++;
      if (tokens[k] === '{') {
        let depth = 0;
        for (; k < tokens.length; k++) {
          if (tokens[k] === '{') depth++;
          else if (tokens[k] === '}' && --depth === 0) break;
        }
      }
      out += tokens.slice(t + 1, k + 1).join('');
      t = k;
    };
    out += tok;
    if (VERBATIM.has(tok) || tok === '_' || tok === '^') copyArg();
    else if (/^[ijk]$/.test(tok)) out = out.slice(0, -1) + MARK + tok.toUpperCase();
  }
  // A letter right after \ui would make it another command (\uix): keep them apart with a space.
  return out.replace(new RegExp(`${MARK}([IJK])([a-zA-Z])?`, 'g'), (_, c: string, after?: string) => HAT(c.toLowerCase()) + (after ? ` ${after}` : ''));
}
