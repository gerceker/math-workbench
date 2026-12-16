# Math Workbench

Graphers and calculators for seeing mathematics, in the browser. The main page lists the tools; each tool
has its own page and keeps its work in the browser (localStorage).

Math Workbench is a [Sci-Hook](https://scihook.org/) project. The Sci-Hook logo (`src/assets/scihook-logo.png`,
white on transparent, used as a mask so it takes the theme's text colour) links there from the main page's
header and from the footer of every page (`src/shared/Scihook.tsx`).

| Tool | Page | Status |
| --- | --- | --- |
| [Complex grapher](src/tools/complex/README.md): functions w = f(z) as surfaces, domain colouring, vector fields with ∇·F and ∇×F, z → w maps, parametric curves, contour integrals | `/complex` | ready |
| [Multivariable calculator](src/tools/vector/README.md): vector fields F(x, y) and F(x, y, z) written as `(u, v)`, `F = (u, v, w)` or `F = u i + v j + w k`; arrows, streamlines and flow in 2D, arrows in a 3D box, divergence and curl at the pointer, partial derivatives, curves (typed or drawn), and line integrals along them: the circulation ∮_C F · dr, the flux ∮_C F · n ds and ∫_C f ds by arc length. Scalar functions f(x, y) as surfaces are planned in the same tool | `/multivariable` (was `/vector-fields`, which still leads there) | ready |

## Run

```bash
npm install
npm run dev      # http://localhost:5173
npm run build    # production build in dist/
```

## Layout

| Path | |
| --- | --- |
| `src/main.tsx` | The site: routes (`/` the main page, `/<tool>` a tool; old `#/…` links are turned into these), each page's title and description, the theme on `<html>` |
| `src/seo.ts`, `src/seoHead.ts` | What search engines and link previews see: the site's address, each page's title, description and heading, and the head tags and no-JavaScript content made from them |
| `src/tools.ts` | The list of tools: name, description, page (loaded only when opened) |
| `src/pages/Home.tsx` | The main page: a card for each tool |
| `src/shared/` | Shared by every page: colours and fonts (`base.css`), the light / dark theme (`theme.ts`), the logo and theme button (`chrome.tsx`), the footer under every page with the author, a note on how the site was made and a GitHub link (`SiteFooter.tsx`; a page fills the height above it), a tool's settings panel (`settings.tsx`: toggles and fields; `ConstantsSettings.tsx`: the built-in constants switches), the math input of a line (`MathInput.tsx`; the words that turn into symbols as they are typed, `shortcuts.ts`: the functions of the tool's Functions popover and its own words at once, Greek letters from a suggestion taken with Enter), the expression list's drag to reorder (`SortableCards.tsx`, dnd-kit), the Functions popover (`FunctionsPanel.tsx`, filled from a tool's list written with `catalog.ts`), canvas palettes (`palette.ts`), colour maps (`colormaps.ts`), number formatting (`format.ts`) |
| `src/shared/plot2d/` | The 2D plane view (grid, axes, drag, hover; `View2D.tsx`; a square or polar grid, switched by `CoordSwitch.tsx`) streamlines and particle flow (`FlowLayer.tsx`) of any 2D field, points the user drops that move with it (`tracers.tsx`), freehand strokes fitted as parametric curves (`drawCurve.ts`, `fourierFit.ts`, `DrawButton.tsx`), curves of equations F(x, y) = 0 (`implicit.ts`), div/curl probes and their chips (`probes.ts`, `OpPalette.tsx`) and heat maps (`heat.ts`), and the colour scale picked from a field in view (`magnitudeScale.ts`) |
| `src/shared/polarGrid.ts` | The polar grid (circles, rays, θ labels) clipped to a rectangle, for the 3D views |
| `src/shared/ViewSettings.tsx` | The graph settings button and panel beside each plot's view buttons |
| `src/shared/plot3d/` | Text labels pinned to 3D points, and the orthographic ↔ perspective slider (`Projection.tsx`, `fov.ts`) |
| `src/tools/complex/` | The complex grapher ([its README](src/tools/complex/README.md)) |
| `src/tools/vector/` | The multivariable calculator, once the vector field tool ([its README](src/tools/vector/README.md)) |

### Adding a tool

1. Put it in `src/tools/<name>/`, with an `index.tsx` whose default export is its page. Import its own CSS
   there, so it loads with the tool.
2. Add it to `TOOLS` in `src/tools.ts` with `page: lazy(() => import('./tools/<name>'))`. The main page shows its
   card, and `/<path>` opens it.
   Give it an entry in `SEO_PAGES` in `src/seo.ts` (title, description, heading) and a 1200 × 630 preview image in
   `public/og/<path>.png`: the build writes its page, `<path>.html`, and lists it in the sitemap.
3. Use `<Logo link />` and `<ThemeButton />` from `src/shared/chrome.tsx` in its top bar, and `useTheme` for colours
   that depend on the theme.
4. Keep its saved state under its own localStorage key (the complex grapher uses `complex-grapher`).
5. Give its CSS classes a prefix of its own (the multivariable calculator uses `vf-`): a tool's styles stay loaded after
   leaving it, so two tools must not share class names.

### Search engines

Every page has its own address (`/`, `/complex`, `/multivariable`), and the build (the `seo-pages` plugin in
`vite.config.ts`) writes an HTML file for each, `<path>.html`, which GitHub Pages serves at `/<path>`. Each has
the page's own `<title>`, description, canonical address, Open Graph and Twitter tags for link previews (with
`public/og/<path>.png`, a 1200 × 630 screenshot of the page in the light theme), schema.org structured data (a
`WebSite`, or a free `WebApplication` published by Sci-Hook), and, for readers without JavaScript, the heading,
description and links to the other pages. A tool page's heading is an `<h1>` for screen readers and search
engines only (its top bar shows the wordmark). The build also writes `sitemap.xml`, `robots.txt`, a page for each
old path (`vector-fields.html`: canonical the new page, not indexed; the app sends visitors on) and `404.html`
(any other address: the same app, which goes to the main page). Links from before, `…/#/complex`, are turned into
`/complex` when the site loads.

To be listed sooner, verify the domain in [Google Search Console](https://search.google.com/search-console) (a `TXT`
record in Cloudflare) and submit the sitemap there, `https://mathworkbench.scihook.org/sitemap.xml`; Bing Webmaster
Tools can import it from Search Console.

## Versions

Each tool has its own version, written `stage-MAJOR.MINOR.PATCH`, kept in `src/tools.ts` and shown on
its card on the main page and in the footer while it is open (hover for what the stage means).

| Stage | Meaning |
| --- | --- |
| `alpha` | Very new: just developed and not tested enough yet |
| `beta` | Tested, but there are still things to test |
| stable (the number alone) | Tested and in regular use |

The number `x.y.z`: `z` goes up after bug fixes, `y` for new small features (and `z` goes back to 0), `x` for
a major update with big new features (and `y` and `z` go back to 0). The stage changes only when the tool is
declared ready for the next one, independently of its number.

| Tool | Version |
| --- | --- |
| Complex grapher | `beta-1.17.0` |
| Multivariable calculator | `alpha-0.20.0` |

## Deploy (GitHub Pages)

`.github/workflows/deploy.yml` builds the site and publishes it on every push to `main`. Once, in the repository on
GitHub: **Settings → Pages → Build and deployment → Source: GitHub Actions**.

The site is at **https://mathworkbench.scihook.org/**: in Cloudflare (scihook.org's DNS) a `CNAME` record
`mathworkbench` → `gerceker.github.io`, DNS only (not proxied); in the repository, Settings → Pages → Custom
domain `mathworkbench.scihook.org` with Enforce HTTPS. The old address, `https://gerceker.github.io/math-workbench/`,
redirects there (GitHub does this; paths, `?…` and `#…` are kept). Assets are addressed from the root (`base: '/'`
in `vite.config.ts`), so the build has to be served at the root of a domain.

## History

The complex grapher began as its own repository, `complex-grapher`; its history continues here (the files moved to
`src/tools/complex/` in one commit, so `git log --follow` reaches back through it).
