import { useEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router';
import { STAGES, TOOLS, versionLabel } from '../tools';
import './SiteFooter.css';
import { ScihookLink } from './Scihook';

// The footer under every page: the Sci-Hook logo and the author on the left (and, in a tool, its version); on the right a
// note on how the site was made (shown on hover, or on a tap / click, which keeps it open) and the
// author's GitHub.

const EMAIL = 'lim10tech@gmail.com';
const GITHUB = 'gerceker';

export function SiteFooter() {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const { pathname } = useLocation();
  const tool = TOOLS.find((t) => `/${t.path}` === pathname && t.version);

  // An open note closes on a click elsewhere or Escape.
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('pointerdown', away);
    document.addEventListener('keydown', esc);
    return () => {
      document.removeEventListener('pointerdown', away);
      document.removeEventListener('keydown', esc);
    };
  }, [open]);

  return (
    <footer className="site-foot">
      <div className="site-foot-left">
        <ScihookLink size={20} className="site-foot-scihook" />
        <span className="site-foot-name">Emirhan Gerçeker</span>
        {tool?.version && (
          <span className="site-foot-ver" title={STAGES[tool.version.stage]}>
            <span className="site-foot-tool">{tool.name} </span><span className={`is-${tool.version.stage}`}>{versionLabel(tool.version)}</span>
          </span>
        )}
      </div>
      <div className="site-foot-right">
        <div className={`site-info ${open ? 'open' : ''}`} ref={box}>
          <button
            className="site-info-btn"
            aria-label="About this website"
            aria-expanded={open}
            aria-describedby="site-info-note"
            onClick={() => setOpen((o) => !o)}
          >
            <svg viewBox="0 0 16 16" width="13" height="13" aria-hidden="true">
              <circle cx="8" cy="8" r="7" fill="none" stroke="currentColor" strokeWidth="1.4" />
              <path d="M8 7.2v4.3" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
              <circle cx="8" cy="4.8" r="0.95" fill="currentColor" />
            </svg>
          </button>
          <div className="site-info-note" id="site-info-note" role="tooltip">
            This website was developed with AI assistance. Please let me know about any bugs or problems:{' '}
            <a href={`mailto:${EMAIL}`}>{EMAIL}</a>
          </div>
        </div>
        <a className="site-foot-gh" href={`https://github.com/${GITHUB}`} target="_blank" rel="noreferrer" title={`${GITHUB} on GitHub`}>
          <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
            <path
              fill="currentColor"
              d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.013 8.013 0 0016 8c0-4.42-3.58-8-8-8z"
            />
          </svg>
          {GITHUB}
        </a>
      </div>
    </footer>
  );
}
