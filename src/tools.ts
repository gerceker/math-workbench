import { lazy, type ComponentType, type LazyExoticComponent } from 'react';

/** The tools of Math Workbench. A ready tool has a page at #/<path>, loaded only when it is opened. */
export type Tool = {
  path: string;
  name: string;
  blurb: string;
  tags: string[];
  /** The illustration on its card on the main page (see Home.tsx). */
  art: 'complex' | 'vector' | 'multivariable';
  page?: LazyExoticComponent<ComponentType>;
};

export const TOOLS: Tool[] = [
  {
    path: 'complex',
    name: 'Complex grapher',
    blurb: 'Functions of a complex variable: surfaces of |w|, Re and Im, domain colouring, vector fields with divergence and curl, z → w maps, parametric curves and contour integrals.',
    tags: ['2D', '3D', 'ℂ → ℂ'],
    art: 'complex',
    page: lazy(() => import('./tools/complex')),
  },
  {
    path: 'vector-fields',
    name: 'Vector fields',
    blurb: 'Draw fields F(x, y) and F(x, y, z) in 2D and 3D: arrows, streamlines and flow, with divergence and curl.',
    tags: ['2D', '3D'],
    art: 'vector',
  },
  {
    path: 'multivariable',
    name: 'Multivariable functions',
    blurb: 'Graph f(x, y) as surfaces and contour maps, with gradients, level curves and critical points.',
    tags: ['3D', 'ℝ² → ℝ'],
    art: 'multivariable',
  },
];
