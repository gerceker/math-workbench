import type { ComponentProps } from 'react';
import { MathInput as SharedMathInput } from '../../../shared/MathInput';

// The math input moved to src/shared/MathInput.tsx (shared by every tool). The complex grapher adds
// its own word shortcuts.
export { insertInto, lastFocusedRow } from '../../../shared/MathInput';

// Typing these words turns them into operators instead of a product of letters.
const EXTRA_SHORTCUTS = {
  conj: '\\operatorname{conj}',
  Re: '\\operatorname{Re}',
  Im: '\\operatorname{Im}',
  real: '\\operatorname{real}',
  imag: '\\operatorname{imag}',
  arg: '\\arg',
  Gamma: '\\Gamma',
  zeta: '\\zeta',
  erf: '\\operatorname{erf}',
  erfc: '\\operatorname{erfc}',
  // Integrals with only the lower slot: a contour goes there (∫_b f(z) dz); type ^ for ∫_a^b.
  int: '\\int_{#?}',
  oint: '\\oint_{#?}',
  // Vector mode probes: div(p), curl(p).
  div: '\\operatorname{div}',
  curl: '\\operatorname{curl}',
};

export function MathInput(props: Omit<ComponentProps<typeof SharedMathInput>, 'shortcuts'>) {
  return <SharedMathInput {...props} shortcuts={EXTRA_SHORTCUTS} />;
}
