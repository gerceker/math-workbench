// Which typed words turn into symbols in a tool's math input: Greek letters, the functions of the
// tool's own Functions panel, and the tool's own words (cross → ×). Any other word stays letters,
// a name the user can define. MathLive's other words (sh → sinh, ii, xx → ×, dx, NN …) are left out.

import type { CatalogGroup } from './catalog';

export type Shortcut = string | null | { value: string; after: string };

const GREEK = new Set(
  ('alpha beta gamma Gamma delta Delta epsilon varepsilon zeta eta theta Theta vartheta iota kappa lambda Lambda ' +
    'mu nu xi Xi pi Pi rho sigma Sigma tau upsilon phi Phi varphi chi psi Psi omega Omega').split(' ')
);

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

/** The shortcuts of a tool's math input, from MathLive's (`defaults`), the tool's catalog and its own
 *  words (`extra`; null drops a word). */
export function toolShortcuts(defaults: Record<string, unknown>, catalog: CatalogGroup[] | undefined, extra: Record<string, Shortcut> | undefined) {
  const kept: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(defaults)) {
    // Symbols typed with keys that aren't letters (>=, !=, +-, primes) stay; of the words, Greek letters.
    if (!/[A-Za-z]/.test(k) || GREEK.has(k)) kept[k] = v;
  }
  const all: Record<string, unknown> = { ...kept, ...(catalog ? catalogWords(catalog, defaults) : {}), ...extra };
  for (const [k, v] of Object.entries(all)) if (v === null) delete all[k];
  return all;
}

/** Whether a word is the start of a longer shortcut (sin of sinh): then it can grow after it has turned
 *  into a symbol; otherwise it is final. */
export const grows = (word: string, shortcuts: Record<string, unknown>) =>
  Object.keys(shortcuts).some((k) => k.length > word.length && k.startsWith(word));
