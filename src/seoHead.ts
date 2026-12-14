import { AUTHOR, PUBLISHER, SEO_PAGES, SITE_NAME, SITE_URL, pageUrl, type SeoPage } from './seo.ts';

// The HTML the build puts in each page (see the seo plugin in vite.config.ts): the head tags between
// <!--seo--> and <!--/seo--> in index.html, and the content for readers without JavaScript between
// <!--seo-body--> and <!--/seo-body-->.

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** Structured data (schema.org JSON-LD): the site, or a web application in it. */
function jsonLd(page: SeoPage) {
  const publisher = { '@type': 'Organization', name: PUBLISHER.name, url: PUBLISHER.url };
  const site = { '@type': 'WebSite', '@id': `${SITE_URL}/#website`, name: SITE_NAME, url: `${SITE_URL}/`, description: SEO_PAGES[0].description, inLanguage: 'en', publisher };
  const data = page.path
    ? {
      '@context': 'https://schema.org', '@type': 'WebApplication',
      name: page.heading, url: pageUrl(page.path), description: page.description, image: `${SITE_URL}/${page.image}`,
      applicationCategory: 'EducationalApplication', operatingSystem: 'Any (web browser)', browserRequirements: 'Requires JavaScript and WebGL',
      isAccessibleForFree: true, offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
      inLanguage: 'en', author: { '@type': 'Person', name: AUTHOR }, publisher, isPartOf: { '@id': `${SITE_URL}/#website` },
    }
    : { '@context': 'https://schema.org', ...site };
  // "<" can't close the script early.
  return JSON.stringify(data).replace(/</g, '\\u003c');
}

/** The head tags of a page. `canonical` is the address search engines should list it under; noindex
 *  keeps a page (404, an old address) out of results. */
export function headTags(page: SeoPage, { canonical = pageUrl(page.path), noindex = false } = {}) {
  const image = `${SITE_URL}/${page.image}`;
  return [
    `<title>${esc(page.title)}</title>`,
    `<meta name="description" content="${esc(page.description)}" />`,
    noindex ? '<meta name="robots" content="noindex" />' : '',
    `<link rel="canonical" href="${canonical}" />`,
    `<meta property="og:type" content="website" />`,
    `<meta property="og:site_name" content="${SITE_NAME}" />`,
    `<meta property="og:title" content="${esc(page.title)}" />`,
    `<meta property="og:description" content="${esc(page.description)}" />`,
    `<meta property="og:url" content="${canonical}" />`,
    `<meta property="og:image" content="${image}" />`,
    '<meta property="og:image:width" content="1200" />',
    '<meta property="og:image:height" content="630" />',
    `<meta property="og:image:alt" content="${esc(page.heading)}" />`,
    '<meta property="og:locale" content="en" />',
    '<meta name="twitter:card" content="summary_large_image" />',
    `<meta name="twitter:title" content="${esc(page.title)}" />`,
    `<meta name="twitter:description" content="${esc(page.description)}" />`,
    `<meta name="twitter:image" content="${image}" />`,
    `<script type="application/ld+json">${jsonLd(page)}</script>`,
  ].filter(Boolean).join('\n    ');
}

/** What a reader (or crawler) without JavaScript gets: the heading, the description and links to every page. */
export function noscriptBody(page: SeoPage) {
  const links = SEO_PAGES.filter((p) => p.path && p.path !== page.path)
    .map((p) => `<li><a href="/${p.path}">${esc(p.heading)}</a>: ${esc(p.description)}</li>`).join('');
  return `<noscript><main style="max-width:680px;margin:40px auto;padding:0 20px;font-family:system-ui,sans-serif;line-height:1.5">`
    + `<h1>${esc(page.heading)}</h1><p>${esc(page.description)}</p>`
    + `<p>${SITE_NAME} needs JavaScript (and WebGL for its 3D views) to run.</p>`
    + (links ? `<ul>${links}</ul>` : '')
    + (page.path ? `<p><a href="/">${SITE_NAME}: all tools</a></p>` : '')
    + `<p>A <a href="${PUBLISHER.url}">${PUBLISHER.name}</a> project.</p></main></noscript>`;
}

/** index.html with the head and fallback content of `page`. */
export function withPage(html: string, page: SeoPage, opts?: Parameters<typeof headTags>[1]) {
  return html
    .replace(/<!--seo-->[\s\S]*?<!--\/seo-->/, `<!--seo-->\n    ${headTags(page, opts)}\n    <!--/seo-->`)
    .replace(/<!--seo-body-->[\s\S]*?<!--\/seo-body-->/, `<!--seo-body-->${noscriptBody(page)}<!--/seo-body-->`);
}
