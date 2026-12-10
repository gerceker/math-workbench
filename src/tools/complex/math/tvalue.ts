// Values of the curve parameter t: shown and typed as multiples of π where that reads better.
import { fmtNum } from './format';

/** v as a multiple of π ("π/2", "−3π/4", "2π") when it is a simple one, else null. */
export function piFraction(v: number): string | null {
  if (v === 0) return '0';
  const q = v / Math.PI;
  for (const den of [1, 2, 3, 4, 6, 8, 12]) {
    const num = Math.round(q * den);
    if (num !== 0 && Math.abs(q * den - num) < 1e-9) {
      const sign = num < 0 ? '−' : '';
      const a = Math.abs(num);
      return `${sign}${a === 1 ? '' : a}π${den === 1 ? '' : `/${den}`}`;
    }
  }
  return null;
}

export const fmtT = (t: number) => piFraction(t) ?? fmtNum(t);

// "2π", "-pi/2", "3.5", "π/4", "1e3", "tau", "τ/4"  ->  number (null if unreadable). τ = 2π.
export function parseT(text: string): number | null {
  const s = text.trim().replace(/−/g, '-').replace(/pi/gi, 'π').replace(/tau/gi, 'τ').replace(/\s+/g, '');
  const m = /^([+-]?)(\d+\.?\d*(?:e[+-]?\d+)?|\.\d+)?\*?([πτ])?(?:\/(\d+\.?\d*))?$/i.exec(s);
  if (!m || (!m[2] && !m[3])) return null;
  const unit = m[3] === 'π' ? Math.PI : m[3] === 'τ' ? 2 * Math.PI : 1;
  const v = ((m[1] === '-' ? -1 : 1) * (m[2] ? Number(m[2]) : 1) * unit) / (m[4] ? Number(m[4]) : 1);
  return isFinite(v) ? v : null;
}
