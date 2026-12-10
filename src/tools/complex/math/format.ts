import type Complex from 'complex.js';

export function fmtNum(x: number): string {
  if (!isFinite(x)) return isNaN(x) ? 'undefined' : x > 0 ? '∞' : '−∞';
  if (Math.abs(x) < 1e-10) return '0';
  const ax = Math.abs(x);
  const s = ax >= 1e6 || ax < 1e-4 ? x.toExponential(4).replace(/\.?0+e/, 'e') : String(+x.toPrecision(6));
  return s.replace('-', '−');
}

export function fmtComplex(c: Complex): string {
  let re = c.re, im = c.im;
  if (!isFinite(re) || !isFinite(im)) return 'undefined';
  if (Math.abs(re) < 1e-10) re = 0;
  if (Math.abs(im) < 1e-10) im = 0;
  if (im === 0) return fmtNum(re);
  const ia = Math.abs(im);
  const imStr = (Math.abs(ia - 1) < 1e-12 ? '' : fmtNum(ia)) + 'i';
  if (re === 0) return (im < 0 ? '−' : '') + imStr;
  return `${fmtNum(re)} ${im < 0 ? '−' : '+'} ${imStr}`;
}
