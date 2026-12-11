import { useEffect, useState } from 'react';
import { Link } from 'react-router';

// Visitors sent from the old Complex Grapher site (gerceker.github.io/complex-grapher, which links
// here with ?from=complex-grapher) are told once that it moved here, among more tools. The mark is
// taken off the address at once, so a reload doesn't show it again.

const FROM = 'complex-grapher';

function cameFromOldSite() {
  const params = new URLSearchParams(location.search);
  if (params.get('from') !== FROM) return false;
  params.delete('from');
  const rest = params.toString();
  history.replaceState(history.state, '', `${location.pathname}${rest ? `?${rest}` : ''}${location.hash}`);
  return true;
}

// Read once, when the site loads (a component may be set up twice in development).
let fromOldSite = cameFromOldSite();

export function MovedNotice() {
  const [open, setOpenState] = useState(fromOldSite);
  const setOpen = (v: boolean) => { fromOldSite = v; setOpenState(v); };

  useEffect(() => {
    if (!open) return;
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('keydown', esc);
    return () => document.removeEventListener('keydown', esc);
  }, [open]);

  if (!open) return null;
  return (
    <div className="moved-backdrop" onPointerDown={(e) => { if (e.target === e.currentTarget) setOpen(false); }}>
      <div className="moved-card" role="dialog" aria-modal="true" aria-labelledby="moved-title">
        <h2 id="moved-title">Complex Grapher has moved here</h2>
        <p>
          It is now one of the tools of <strong>Math Workbench</strong>, a more comprehensive site: alongside the
          complex grapher there is a vector field tool, and more tools are on the way.
        </p>
        <p>Your saved expressions are still there.</p>
        <div className="moved-actions">
          <button className="moved-btn" onClick={() => setOpen(false)} autoFocus>Look around</button>
          <Link className="moved-btn primary" to="/complex" onClick={() => setOpen(false)}>Open the complex grapher</Link>
        </div>
      </div>
    </div>
  );
}
