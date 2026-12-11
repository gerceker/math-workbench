// The Cartesian / Polar switch of a 2D view: two buttons for its zoom column, the grid each one
// draws (View2D's `polar`).
import './CoordSwitch.css';

const Svg = ({ children }: { children: React.ReactNode }) => (
  <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">{children}</svg>
);

export function CoordSwitch({ polar, onChange }: { polar: boolean; onChange: (polar: boolean) => void }) {
  return (
    <>
      <span className="coord-divider" aria-hidden="true" />
      <button
        type="button" className={`coord-btn ${polar ? '' : 'on'}`} aria-pressed={!polar}
        title="Cartesian grid (x, y)" aria-label="Cartesian grid" onClick={() => onChange(false)}
      >
        <Svg><rect x="4" y="4" width="16" height="16" rx="1.5" /><path d="M4 12h16M12 4v16" /></Svg>
      </button>
      <button
        type="button" className={`coord-btn ${polar ? 'on' : ''}`} aria-pressed={polar}
        title="Polar grid (r, θ)" aria-label="Polar grid" onClick={() => onChange(true)}
      >
        <Svg><circle cx="12" cy="12" r="8" /><circle cx="12" cy="12" r="4" /><path d="M12 12L19 8M12 12h8" /></Svg>
      </button>
    </>
  );
}
