import { lazy, type ComponentType, type LazyExoticComponent } from 'react';

/** How far along a tool is. Each tool has its own version, written stage-MAJOR.MINOR.PATCH
 *  (alpha-0.0.1, beta-1.0.0): see "Versions" in the README. */
export type Stage = 'alpha' | 'beta' | 'stable';
export const STAGES: Record<Stage, string> = {
  alpha: 'Alpha: very new, just developed and not tested enough yet. Expect bugs, and please report them.',
  beta: 'Beta: tested, but there are still things to test. Please report any bug you find.',
  stable: 'Stable: tested and in regular use.',
};
export type Version = { stage: Stage; number: string };
/** A version as shown: alpha-0.0.1; stable ones as the number alone. */
export const versionLabel = (v: Version) => (v.stage === 'stable' ? v.number : `${v.stage}-${v.number}`);

/** The tools of Math Workbench. A ready tool has a page at /<path>, loaded only when it is opened; its
 *  title and description for search engines are in seo.ts. */
export type Tool = {
  path: string;
  name: string;
  blurb: string;
  tags: string[];
  /** The illustration on its card on the main page (see Home.tsx). */
  art: 'complex' | 'multivariable';
  page?: LazyExoticComponent<ComponentType>;
  /** The tool's own version (a ready tool has one). */
  version?: Version;
  /** Earlier paths of the tool, sent on to its page (links shared before a rename keep working). */
  oldPaths?: string[];
};

export const TOOLS: Tool[] = [
  {
    path: 'complex',
    name: 'Complex grapher',
    blurb: 'Functions of a complex variable: surfaces of |w|, Re and Im, domain colouring, vector fields with divergence and curl, z → w maps, parametric curves and contour integrals.',
    tags: ['2D', '3D', 'ℂ → ℂ'],
    art: 'complex',
    page: lazy(() => import('./tools/complex')),
    version: { stage: 'beta', number: '1.17.0' },
  },
  {
    path: 'multivariable',
    name: 'Multivariable calculator',
    blurb: 'Vector fields F(x, y) and F(x, y, z) as arrows, streamlines and flow, with partial derivatives, gradients, divergence and curl, curves typed or drawn, and line integrals along them: circulation, flux and arc length.',
    tags: ['2D', '3D', 'ℝ² → ℝ²', 'ℝ³ → ℝ³'],
    art: 'multivariable',
    page: lazy(() => import('./tools/vector')),
    version: { stage: 'alpha', number: '0.21.0' },
    oldPaths: ['vector-fields'],
  },
];
