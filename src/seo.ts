// What search engines and link previews see: the site's address, and each page's title, description
// and heading. Plain data with no imports, so vite.config.ts can read it too: the build writes a
// page with these tags for every entry (dist/<path>.html), plus sitemap.xml and robots.txt.
// The app sets the same title and description when it moves between pages.

export const SITE_URL = 'https://mathworkbench.scihook.org';
export const SITE_NAME = 'Math Workbench';
export const AUTHOR = 'Emirhan Gerçeker';
export const PUBLISHER = { name: 'Sci-Hook', url: 'https://scihook.org/' };

export type SeoPage = {
  /** '' for the main page, else the tool's path (as in tools.ts). */
  path: string;
  /** The <title>, and the name in previews. */
  title: string;
  /** The <meta name="description">: what a search result shows under the title (≤ ~160 characters). */
  description: string;
  /** The page's main heading (on a tool page it is for screen readers and search engines only). */
  heading: string;
  /** Earlier paths of this page: each gets a page that points (canonical) and sends here. */
  oldPaths?: string[];
  /** Preview image under public/, 1200 × 630. */
  image: string;
};

export const SEO_PAGES: SeoPage[] = [
  {
    path: '',
    title: 'Math Workbench: free online graphers and calculators for complex and multivariable math',
    description: 'Free graphing tools in the browser: plot complex functions with domain colouring and 3D surfaces, and vector fields with divergence, curl and line integrals.',
    heading: 'Graphers and calculators for seeing mathematics.',
    image: 'og/home.png',
  },
  {
    path: 'complex',
    title: 'Complex function grapher: domain colouring, 3D surfaces, contour integrals · Math Workbench',
    description: 'Graph complex functions w = f(z) online: domain colouring, 3D surfaces of |w|, Re and Im, z → w maps, vector fields, parametric curves and contour integrals.',
    heading: 'Complex function grapher',
    image: 'og/complex.png',
  },
  {
    path: 'multivariable',
    title: 'Multivariable calculator: vector fields, partial derivatives, line integrals · Math Workbench',
    description: 'Plot 2D and 3D vector fields, surfaces z = f(x, y) and level curves online, with partial derivatives, divergence, curl, and line integrals: circulation, flux, arc length.',
    heading: 'Multivariable calculator: vector fields, surfaces and line integrals',
    oldPaths: ['vector-fields'],
    image: 'og/multivariable.png',
  },
];

export const seoPage = (path: string) => SEO_PAGES.find((p) => p.path === path) ?? SEO_PAGES[0];
/** A page's address: /, /complex, … (the build writes complex.html, which GitHub Pages serves at /complex). */
export const pageUrl = (path: string) => `${SITE_URL}/${path}`;
