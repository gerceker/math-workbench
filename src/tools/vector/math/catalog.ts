// The Functions panel of the vector field tool: only what its compiler understands (compile.ts).

import { call, item, op, type CatalogGroup } from '../../../shared/catalog';
import { HAT, HAT_SHOWN } from './units';

export const CATALOG: CatalogGroup[] = [
  {
    name: 'Fields',
    items: [
      item('\\left(\\square,\\square\\right)', '\\left(#0,#?\\right)', '2D field (u, v), or a curve (x(t), y(t))'),
      item('\\left(\\square,\\square,\\square\\right)', '\\left(#0,#?,#?\\right)', '3D field (u, v, w), or a curve (x(t), y(t), z(t))'),
      item(`\\square${HAT_SHOWN('i')}+\\square${HAT_SHOWN('j')}`, `#0${HAT('i')}+#?${HAT('j')}`, '2D field u î + v ĵ'),
      item(`\\square${HAT_SHOWN('i')}+\\square${HAT_SHOWN('j')}+\\square${HAT_SHOWN('k')}`, `#0${HAT('i')}+#?${HAT('j')}+#?${HAT('k')}`, '3D field u î + v ĵ + w k̂'),
      item(HAT_SHOWN('i'), HAT('i'), 'unit vector î, along x'),
      item(HAT_SHOWN('j'), HAT('j'), 'unit vector ĵ, along y'),
      item(HAT_SHOWN('k'), HAT('k'), 'unit vector k̂, along z'),
      item('\\square\\cdot\\square', '#0\\cdot #?', 'dot product a · b: a number (type *)'),
      item('\\square\\times\\square', '#0\\times #?', 'cross product a × b: a 3D vector (type cross)'),
    ],
  },
  {
    name: 'Calculus',
    items: [
      item('\\nabla\\cdot\\square', '\\nabla\\cdot #0', 'divergence ∇·F = ∂u/∂x + ∂v/∂y + ∂w/∂z: a heat map (type div)'),
      item('\\nabla\\times\\square', '\\nabla\\times #0', 'curl ∇×F: in 2D ∂v/∂x − ∂u/∂y as a heat map, in 3D a new field (type curl)'),
      item('\\left(\\nabla\\cdot\\square\\right)\\left(\\square\\right)', '\\left(\\nabla\\cdot #0\\right)\\left(#?\\right)', 'divergence at a point, (∇·F)(1, 2)'),
      item('\\left(\\nabla\\times\\square\\right)\\left(\\square\\right)', '\\left(\\nabla\\times #0\\right)\\left(#?\\right)', 'curl at a point, (∇×F)(1, 2)'),
      item('\\frac{\\partial\\square}{\\partial x}', '\\frac{\\partial #0}{\\partial #?}', 'partial derivative ∂f/∂x of a name: a number at each point, or of a field ∂F/∂x a new field (type del, then Enter)'),
      item('\\frac{\\partial}{\\partial x}\\square', '\\frac{\\partial}{\\partial #0}\\left(#?\\right)', 'partial derivative of what follows, ∂/∂x (x²y), ∂/∂y (u, v)'),
      item('\\frac{\\partial^2\\square}{\\partial x\\partial y}', '\\frac{\\partial^2 #0}{\\partial #?\\partial #?}', 'second partial derivative, ∂²f/∂x², ∂²f/∂x∂y (up to the third order)'),
      item('\\frac{\\partial\\square}{\\partial x}\\left(\\square\\right)', '\\frac{\\partial #0}{\\partial #?}\\left(#?\\right)', 'partial derivative at a point, ∂f/∂x(1, 2)'),
    ],
  },
  {
    name: 'Trigonometric',
    items: [
      item('\\sin', call('\\sin'), 'sine'),
      item('\\cos', call('\\cos'), 'cosine'),
      item('\\tan', call('\\tan'), 'tangent'),
      item('\\csc', call('\\csc'), 'cosecant'),
      item('\\sec', call('\\sec'), 'secant'),
      item('\\cot', call('\\cot'), 'cotangent'),
      item('\\sin^{-1}', call('\\sin^{-1}'), 'arcsine'),
      item('\\cos^{-1}', call('\\cos^{-1}'), 'arccosine'),
      item('\\tan^{-1}', call('\\tan^{-1}'), 'arctangent'),
      item('\\csc^{-1}', call('\\csc^{-1}'), 'arccosecant'),
      item('\\sec^{-1}', call('\\sec^{-1}'), 'arcsecant'),
      item('\\cot^{-1}', call('\\cot^{-1}'), 'arccotangent'),
      item(op('atan2'), `${op('atan2')}\\left(#0,#?\\right)`, 'atan2(y, x): the angle of the point (x, y), in (−π, π]'),
    ],
  },
  {
    name: 'Hyperbolic',
    items: [
      item('\\sinh', call('\\sinh'), 'hyperbolic sine'),
      item('\\cosh', call('\\cosh'), 'hyperbolic cosine'),
      item('\\tanh', call('\\tanh'), 'hyperbolic tangent'),
      item(op('csch'), call(op('csch')), 'hyperbolic cosecant'),
      item(op('sech'), call(op('sech')), 'hyperbolic secant'),
      item('\\coth', call('\\coth'), 'hyperbolic cotangent'),
      item(op('arsinh'), call(op('arsinh')), 'inverse hyperbolic sine'),
      item(op('arcosh'), call(op('arcosh')), 'inverse hyperbolic cosine'),
      item(op('artanh'), call(op('artanh')), 'inverse hyperbolic tangent'),
      item(op('arcsch'), call(op('arcsch')), 'inverse hyperbolic cosecant'),
      item(op('arsech'), call(op('arsech')), 'inverse hyperbolic secant'),
      item(op('arcoth'), call(op('arcoth')), 'inverse hyperbolic cotangent'),
    ],
  },
  {
    name: 'Exponential & logarithm',
    items: [
      item('e^{\\square}', 'e^{#0}', 'exponential'),
      item('\\exp', call('\\exp'), 'exponential'),
      item('\\ln', call('\\ln'), 'natural logarithm'),
      item('\\log', call('\\log'), 'logarithm base 10'),
      item('\\log_{\\square}', '\\log_{#?}\\left(#0\\right)', 'logarithm, any base'),
      item('\\square^{\\square}', '#0^{#?}', 'power'),
      item('\\sqrt{\\square}', '\\sqrt{#0}', 'square root'),
      item('\\sqrt[\\square]{\\square}', '\\sqrt[#?]{#0}', 'n-th root (odd roots of negatives are negative)'),
      item('\\frac{\\square}{\\square}', '\\frac{#0}{#?}', 'fraction'),
    ],
  },
  {
    name: 'Special',
    items: [
      item('\\Gamma', call('\\Gamma'), 'gamma function Γ(x); Γ(n) = (n − 1)! for whole n'),
      item('\\square!', '#0!', 'factorial, Γ(x + 1)'),
      item(op('erf'), call(op('erf')), 'error function, (2/√π) ∫₀ˣ e^{−t²} dt'),
      item(op('erfc'), call(op('erfc')), 'complementary error function, 1 − erf x'),
    ],
  },
  {
    name: 'Other',
    items: [
      item('\\left|\\square\\right|', '\\left|#0\\right|', 'absolute value'),
      item(op('sign'), call(op('sign')), 'sign: −1, 0 or 1'),
      item('\\max', '\\max\\left(#0,#?\\right)', 'the larger of two numbers'),
      item('\\min', '\\min\\left(#0,#?\\right)', 'the smaller of two numbers'),
      item(op('floor'), call(op('floor')), 'round down'),
      item(op('ceil'), call(op('ceil')), 'round up'),
      item(op('round'), call(op('round')), 'round to the nearest whole number'),
      item(op('mod'), `${op('mod')}\\left(#0,#?\\right)`, 'mod(a, m): the remainder of a ÷ m, from 0 up to m'),
    ],
  },
  {
    name: 'Variables & constants',
    items: [
      item('x', 'x', 'x coordinate'),
      item('y', 'y', 'y coordinate'),
      item('z', 'z', 'z coordinate (3D fields)'),
      item('t', 't', 'curve parameter: a list in t is a curve, (cos t, sin t, t)'),
      item('\\pi', '\\pi', 'pi'),
      item('e', 'e', 'Euler’s number'),
      item('\\tau', '\\tau', 'tau, τ = 2π'),
      item('\\gamma', '\\gamma', 'Euler–Mascheroni constant γ ≈ 0.5772 (turn it off in the settings to use γ as a name)'),
      item('\\phi', '\\phi', 'golden ratio ϕ = (1 + √5)/2 ≈ 1.618 (turn it off in the settings to use ϕ as a name)'),
    ],
  },
];
