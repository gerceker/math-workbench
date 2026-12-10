import { useEffect, useRef } from 'react';
import { useStore } from '../store';
import { Logo, ThemeButton } from '../../../shared/chrome';
import { MODES } from '../modes';

export function TopBar() {
  const mode = useStore((s) => s.mode);
  const setMode = useStore((s) => s.setMode);
  const nav = useRef<HTMLElement>(null);

  // On a phone the tabs scroll sideways: keep the chosen one in view.
  useEffect(() => {
    const n = nav.current, b = n?.querySelector<HTMLElement>('button.on');
    if (!n || !b || n.scrollWidth <= n.clientWidth) return;
    n.scrollTo({ left: b.offsetLeft - (n.clientWidth - b.offsetWidth) / 2, behavior: 'smooth' });
  }, [mode]);

  return (
    <header className="topbar">
      <div className="brand">
        <Logo link />
        <span className="brand-sep" aria-hidden="true" />
        <span className="logo">ℂ</span>
        <span className="wordmark">complex<span>grapher</span></span>
      </div>

      <nav ref={nav} className="modes" aria-label="Plot mode">
        {Object.values(MODES).map((m) => (
          <button
            key={m.key}
            className={m.key === mode ? 'on' : ''}
            title={m.kind === 'zw' ? 'Curves in the z plane and their images under f in the w plane' : m.kind === 'domain' ? 'Domain colouring: hue = arg w, brightness = |w|' : m.kind === 'real' ? 'Graphs y = f(x) of a real x' : m.kind === 'plane' ? 'The complex plane: curves z(t) and the numbers of the list' : m.kind === 'curve' ? 'Parametric curves z = x(t) + iy(t), drawn in 3D' : m.kind === 'vector' ? 'w as arrows on the plane' : `${m.heightLabel} as height, ${m.colorLabel} as colour`}
            onClick={() => setMode(m.key)}
          >
            {m.name}
          </button>
        ))}
      </nav>

      <div className="topbar-right">
        <div className="topbar-hint">
          {['vector', 'plane', 'real', 'domain', 'zw'].includes(MODES[mode].kind) ? 'drag · move   scroll · zoom at cursor   hover · probe' : MODES[mode].kind === 'surface' ? 'drag · orbit   scroll · zoom at cursor   right-drag · slide' : 'drag · orbit   scroll · zoom domain   right-drag · pan'}
        </div>
        <ThemeButton />
      </div>
    </header>
  );
}
