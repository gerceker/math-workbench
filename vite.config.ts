import react from '@vitejs/plugin-react'
import { defineConfig, type Plugin } from 'vite'
import { SEO_PAGES, SITE_URL, pageUrl } from './src/seo.ts'
import { withPage } from './src/seoHead.ts'

/** Pages for search engines. index.html gets the main page's title, description, canonical address,
 *  link previews and structured data (src/seo.ts); the build then writes a copy for every tool,
 *  <path>.html (GitHub Pages serves it at /<path>), a page for each old path (canonical: the new one;
 *  the app sends visitors on), 404.html (any other address: the app's own routes take over), and
 *  sitemap.xml and robots.txt. */
function seoPages(): Plugin {
  return {
    name: 'seo-pages',
    transformIndexHtml: { order: 'pre', handler: (html) => withPage(html, SEO_PAGES[0]) },
    // After Vite has written index.html (with its script and style tags) into the bundle.
    generateBundle: { order: 'post', handler(_, bundle) {
      const index = bundle['index.html'];
      if (!index || index.type !== 'asset') return;
      const html = String(index.source);
      const emit = (fileName: string, source: string) => this.emitFile({ type: 'asset', fileName, source });
      for (const page of SEO_PAGES) {
        if (!page.path) continue;
        emit(`${page.path}.html`, withPage(html, page));
        for (const old of page.oldPaths ?? []) emit(`${old}.html`, withPage(html, page, { noindex: true }));
      }
      emit('404.html', withPage(html, SEO_PAGES[0], { canonical: pageUrl(''), noindex: true }));
      emit('sitemap.xml', '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'
        + SEO_PAGES.map((p) => `  <url><loc>${pageUrl(p.path)}</loc></url>\n`).join('')
        + '</urlset>\n');
      emit('robots.txt', `User-agent: *\nAllow: /\n\nSitemap: ${SITE_URL}/sitemap.xml\n`);
    } },
  };
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), seoPages()],
  // The site is at the root of https://mathworkbench.scihook.org/, with a page per tool (/complex,
  // /multivariable), so assets are addressed from the root: /assets/…, wherever the page is.
  base: '/',
})
