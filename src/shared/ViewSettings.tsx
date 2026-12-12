import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import './ViewSettings.css';

/** The graph's own settings (view size, density, grid, how things are drawn): a button in the plot's
 *  column of view buttons that opens them in a panel to its left. The panel stays open while the
 *  plot is used, so a change can be watched; the button or Esc closes it. It is drawn in a portal,
 *  so the column's button styles don't reach the switches in it. */
export function ViewSettingsButton({ children, className = '' }: { children: ReactNode; className?: string }) {
  const [open, setOpen] = useState(false);
  const btn = useRef<HTMLButtonElement>(null);
  const [at, setAt] = useState<{ top: number; right: number } | null>(null);

  useLayoutEffect(() => {
    if (!open) return;
    const place = () => {
      const r = btn.current?.closest('.view-tools, .vf-view-tools')?.getBoundingClientRect() ?? btn.current?.getBoundingClientRect();
      if (r) setAt({ top: r.top, right: window.innerWidth - r.left + 8 });
    };
    place();
    window.addEventListener('resize', place);
    return () => window.removeEventListener('resize', place);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open]);

  return (
    <>
      <button
        ref={btn} type="button" className={`view-settings-btn ${open ? 'on' : ''} ${className}`}
        title="Graph settings" aria-label="Graph settings" aria-expanded={open} onClick={() => setOpen((v) => !v)}
      >
        <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
          <path d="M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12" /><circle cx="16" cy="6" r="2" /><circle cx="10" cy="12" r="2" /><circle cx="18" cy="18" r="2" />
        </svg>
      </button>
      {open && at && createPortal(
        <div className="view-settings-pop" style={{ top: at.top, right: at.right }} role="dialog" aria-label="Graph settings">
          <div className="view-settings-head">
            <span>Graph</span>
            <button type="button" className="view-settings-close" aria-label="Close" title="Close (Esc)" onClick={() => setOpen(false)}>×</button>
          </div>
          {children}
        </div>,
        document.body,
      )}
    </>
  );
}
