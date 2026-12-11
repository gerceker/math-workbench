// Which typed words turn into symbols in a tool's math input: the functions of the tool's own
// Functions panel and the tool's own words (cross → ×), at once; Greek letters only when chosen from a
// suggestion (Enter), as pi is as often p times i. Any other word stays letters, a name the user can
// define. MathLive's other words (sh → sinh, ii, xx → ×, dx, NN …) are left out.

import type { CatalogGroup } from './catalog';

export type Shortcut = string | null | { value: string; after: string };

/** Greek letters by the word typed for them: how each is drawn in the suggestion. */
export const GREEK: Record<string, string> = {
  alpha: 'α', beta: 'β', gamma: 'γ', Gamma: 'Γ', delta: 'δ', Delta: 'Δ', epsilon: 'ϵ', varepsilon: 'ε',
  zeta: 'ζ', eta: 'η', theta: 'θ', Theta: 'Θ', vartheta: 'ϑ', iota: 'ι', kappa: 'κ', lambda: 'λ',
  Lambda: 'Λ', mu: 'μ', nu: 'ν', xi: 'ξ', Xi: 'Ξ', pi: 'π', Pi: 'Π', rho: 'ρ', sigma: 'σ', Sigma: 'Σ',
  tau: 'τ', upsilon: 'υ', phi: 'ϕ', Phi: 'Φ', varphi: 'φ', chi: 'χ', psi: 'ψ', Psi: 'Ψ', omega: 'ω',
  Omega: 'Ω',
};

/** The Greek letters a tool's input suggests: all but the words the tool uses itself (x i is x î in
 *  the vector tool, not ξ). */
export const greekWords = (extra: Record<string, Shortcut> | undefined) =>
  Object.keys(GREEK).filter((w) => !extra || !(w in extra));

// Commands in the catalog that are structure, not something typed as a word.
const STRUCTURE = new Set(['left', 'right', 'cdot', 'times', 'frac', 'overline', 'placeholder', 'ui', 'uj', 'uk']);

/** The words a catalog's functions are typed as, and what each becomes: \sin → sin, \operatorname{erf}
 *  → erf, \sin^{-1} → arcsin. MathLive's own value is kept where it has one (sqrt → \sqrt{#0}). */
function catalogWords(catalog: CatalogGroup[], defaults: Record<string, unknown>) {
  const words: Record<string, Shortcut> = {};
  for (const group of catalog) {
    for (const { latex } of group.items) {
      for (const m of latex.matchAll(/\\operatorname\{([A-Za-z0-9]+)\}|\\([A-Za-z]+)(\^\{-1\})?/g)) {
        if (m[1]) { words[m[1]] = `\\operatorname{${m[1]}}`; continue; }
        const name = m[2];
        if (STRUCTURE.has(name)) continue;
        if (m[3]) words[`arc${name}`] = `\\${name}^{-1}`;
        else words[name] = (defaults[name] as Shortcut) ?? `\\${name}`;
      }
    }
  }
  return words;
}

/** The words of a tool's math input that turn into symbols at once, from MathLive's (`defaults`), the
 *  tool's catalog and its own words (`extra`; null drops a word). Greek letters are suggested instead
 *  (greekWords), even where the catalog has them (π, Γ(z)), unless the tool uses the word itself. */
export function toolShortcuts(defaults: Record<string, unknown>, catalog: CatalogGroup[] | undefined, extra: Record<string, Shortcut> | undefined) {
  const kept: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(defaults)) {
    // Symbols typed with keys that aren't letters (>=, !=, +-, primes) stay.
    if (!/[A-Za-z]/.test(k)) kept[k] = v;
  }
  const all: Record<string, unknown> = { ...kept, ...(catalog ? catalogWords(catalog, defaults) : {}), ...extra };
  for (const [k, v] of Object.entries(all)) if (v === null || (k in GREEK && !(extra && k in extra))) delete all[k];
  return all;
}

/** Whether a word is the start of a longer shortcut (sin of sinh): then it can grow after it has turned
 *  into a symbol; otherwise it is final. */
export const grows = (word: string, shortcuts: Record<string, unknown>) =>
  Object.keys(shortcuts).some((k) => k.length > word.length && k.startsWith(word));
