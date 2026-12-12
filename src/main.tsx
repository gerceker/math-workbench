import { StrictMode, Suspense, useEffect } from 'react';
import { createRoot } from 'react-dom/client';
import { HashRouter, Navigate, Route, Routes } from 'react-router';
import '@fontsource-variable/space-grotesk';
import '@fontsource/jetbrains-mono/400.css';
import './shared/base.css';
import { useThemeAttribute } from './shared/theme';
import { TOOLS, type Tool } from './tools';
import Home from './pages/Home';
import { SiteFooter } from './shared/SiteFooter';

// Math Workbench: the main page at #/, and each tool at #/<path>. Hash URLs work on GitHub Pages
// as they are (the server only ever serves index.html). A tool's code loads when it is opened.

function ToolPage({ tool }: { tool: Tool }) {
  useEffect(() => { document.title = `${tool.name} · Math Workbench`; }, [tool]);
  const Page = tool.page!;
  return (
    <Suspense fallback={<div className="page-loading">Loading {tool.name.toLowerCase()}…</div>}>
      <Page />
    </Suspense>
  );
}

function HomePage() {
  useEffect(() => { document.title = 'Math Workbench'; }, []);
  return <Home />;
}

function Site() {
  useThemeAttribute();
  return (
    <HashRouter>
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
    </HashRouter>
  );
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Site />
  </StrictMode>,
);
