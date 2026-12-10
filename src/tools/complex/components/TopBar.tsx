import { useEffect, useRef } from 'react';
import { useStore } from '../store';
import { MODES } from '../modes';

export function TopBar() {
  const mode = useStore((s) => s.mode);
  const setMode = useStore((s) => s.setMode);
  const theme = useStore((s) => s.theme);
  const toggleTheme = useStore((s) => s.toggleTheme);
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
        <button
          className="theme-btn"
          title={theme === 'light' ? 'Switch to dark theme' : 'Switch to light theme'}
          onClick={toggleTheme}
        >
          {theme === 'light' ? <MoonIcon /> : <SunIcon />}
        </button>
      </div>
    </header>
  );
}

const Svg = ({ children }: { children: React.ReactNode }) => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    {children}
  </svg>
);
const MoonIcon = () => <Svg><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z" /></Svg>;
const SunIcon = () => (
  <Svg>
    <circle cx="12" cy="12" r="4" />
    <path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
  </Svg>
);
