import type { ComponentProps } from 'react';
import { MathInput as SharedMathInput } from '../../../shared/MathInput';
import { CATALOG } from '../math/catalog';

// The math input moved to src/shared/MathInput.tsx (shared by every tool). The complex grapher adds
// its own word shortcuts.
export { insertInto, lastFocusedRow } from '../../../shared/MathInput';

// The tool's own words that turn into symbols as they are typed; the functions of its Functions panel
// (CATALOG) and Greek letters do too (shared/shortcuts.ts).
const EXTRA_SHORTCUTS = {
  // Integrals with only the lower slot: a contour goes there (∫_b f(z) dz); type ^ for ∫_a^b.
  int: '\\int_{#?}',
  oint: '\\oint_{#?}',
  // Vector mode probes: div(p), curl(p).
  div: '\\operatorname{div}',
  curl: '\\operatorname{curl}',
};

export function MathInput(props: Omit<ComponentProps<typeof SharedMathInput>, 'shortcuts'>) {
  return <SharedMathInput {...props} catalog={CATALOG} shortcuts={EXTRA_SHORTCUTS} />;
}
