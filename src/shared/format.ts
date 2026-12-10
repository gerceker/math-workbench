/** A number for display: up to 6 significant digits, exponent form when very large or small, a real minus sign. */
export function fmtNum(x: number): string {
  if (!isFinite(x)) return isNaN(x) ? 'undefined' : x > 0 ? '∞' : '−∞';
  if (Math.abs(x) < 1e-10) return '0';
  const ax = Math.abs(x);
  const s = ax >= 1e6 || ax < 1e-4 ? x.toExponential(4).replace(/\.?0+e/, 'e') : String(+x.toPrecision(6));
  return s.replace('-', '−');
}
