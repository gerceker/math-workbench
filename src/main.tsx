import { StrictMode, Suspense, useEffect } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router';
import '@fontsource-variable/space-grotesk';
import '@fontsource/jetbrains-mono/400.css';
import './shared/base.css';
import { useThemeAttribute } from './shared/theme';
import { TOOLS, type Tool } from './tools';
import Home from './pages/Home';
import { SiteFooter } from './shared/SiteFooter';
import { pageUrl, seoPage } from './seo';

// Math Workbench: the main page at /, and each tool at /<path>. The build writes a page for each
// (<path>.html, with its own title and description for search engines: see src/seo.ts); any other
// address gets 404.html, the same app, whose routes take over. A tool's code loads when it is opened.

// Links from before, when pages were #/<path>: the same page at its own address (?… is kept).
if (location.hash.startsWith('#/')) history.replaceState(null, '', `${location.hash.slice(1)}${location.search}`);

/** The page's title, description and canonical address, as the build wrote them for its own HTML. */
function useSeo(path: string) {
  useEffect(() => {
    const page = seoPage(path);
    document.title = page.title;
    document.querySelector('meta[name="description"]')?.setAttribute('content', page.description);
    document.querySelector('link[rel="canonical"]')?.setAttribute('href', pageUrl(page.path));
  }, [path]);
}

function ToolPage({ tool }: { tool: Tool }) {
  useSeo(tool.path);
  const Page = tool.page!;
  return (
    <>
      {/* The page's heading, for screen readers and search engines (the top bar shows the wordmark). */}
      <h1 className="sr-only">{seoPage(tool.path).heading}</h1>
      <Suspense fallback={<div className="page-loading">Loading {tool.name.toLowerCase()}…</div>}>
        <Page />
      </Suspense>
    </>
  );
}

function HomePage() {
  useSeo('');
  return <Home />;
}

function Site() {
  useThemeAttribute();
  return (
    <BrowserRouter>
      <div className="site">
        <div className="site-page">
          <Routes>
            <Route path="/" element={<HomePage />} />
            {TOOLS.filter((t) => t.page).map((t) => <Route key={t.path} path={`/${t.path}`} element={<ToolPage tool={t} />} />)}
            {TOOLS.flatMap((t) => (t.oldPaths ?? []).map((p) => <Route key={p} path={`/${p}`} element={<Navigate to={`/${t.path}`} replace />} />))}
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </div>
        <SiteFooter />
      </div>
    </BrowserRouter>
  );
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Site />
  </StrictMode>,
);
