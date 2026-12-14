import { Link } from 'react-router';
import { STAGES, TOOLS, versionLabel, type Tool } from '../tools';
import { useTheme } from '../shared/theme';
import { Logo, ThemeButton } from '../shared/chrome';
import { MovedNotice } from './MovedNotice';
import { ScihookLink } from '../shared/Scihook';
import './home.css';

/** The main page: what Math Workbench is, and a card for each tool. */
export default function Home() {
  useTheme((s) => s.theme); // re-render the art with the theme
  return (
    <div className="home">
      <header className="home-bar">
        <div className="home-brand">
          <Logo />
          <span className="home-name">Math <span>Workbench</span></span>
        </div>
        <div className="home-bar-right">
          <span className="home-project">a project of</span>
          <ScihookLink size={34} />
          <ThemeButton />
        </div>
      </header>

      <main className="home-main">
        <section className="home-hero">
          <h1>Graphers and calculators for seeing mathematics.</h1>
          <p>
            Type an expression, then turn it, zoom into it and drag its points. Every tool runs in your browser and
            keeps your work there.
          </p>
        </section>

        <section className="tool-grid" aria-label="Tools">
          {TOOLS.map((t) => <ToolCard key={t.path} tool={t} />)}
        </section>
      </main>

      <MovedNotice />
    </div>
  );
}

function ToolCard({ tool }: { tool: Tool }) {
  const body = (
    <>
      <div className={`tool-art art-${tool.art}`} aria-hidden="true"><Art kind={tool.art} /></div>
      <div className="tool-text">
        <div className="tool-head">
          <h2>{tool.name}</h2>
          {!tool.page && <span className="soon">Coming soon</span>}
          {tool.version && <span className={`version is-${tool.version.stage}`} title={STAGES[tool.version.stage]}>{versionLabel(tool.version)}</span>}
        </div>
        <p>{tool.blurb}</p>
        <div className="tool-tags">{tool.tags.map((g) => <span key={g}>{g}</span>)}</div>
      </div>
    </>
  );
  return tool.page
    ? <Link className="tool-card" to={`/${tool.path}`}>{body}<span className="tool-open">Open →</span></Link>
    : <div className="tool-card is-soon" aria-disabled="true">{body}</div>;
}

/** Small drawings of what each tool shows. */
function Art({ kind }: { kind: Tool['art'] }) {
  if (kind === 'complex') {
    return (
      <svg viewBox="0 0 160 100">
        <defs>
          <clipPath id="art-disc"><circle cx="80" cy="50" r="38" /></clipPath>
        </defs>
        <foreignObject x="42" y="12" width="76" height="76" clipPath="url(#art-disc)">
          <div className="art-wheel" />
        </foreignObject>
        <circle cx="80" cy="50" r="13" className="art-hole" />
        <text x="80" y="56" textAnchor="middle" className="art-glyph">ℂ</text>
      </svg>
    );
  }
  // Multivariable: a field's arrows above the diagonal, a surface z = f(x, y) below it.
  const arrows = [];
  for (let i = 0; i < 8; i++) {
    for (let j = 0; j < 5; j++) {
      const x = 12 + i * 19, y = 11 + j * 17;
      if (y > 92 - x * 0.56) continue; // above the diagonal only
      const X = (x - 60) / 40, Y = (40 - y) / 40;
      const u = -Y + 0.25 * X, v = X + 0.25 * Y, m = Math.hypot(u, v) || 1;
      const L = 6, dx = (u / m) * L, dy = (-v / m) * L;
      arrows.push(
        <g key={`${i}-${j}`} opacity={0.45 + 0.55 * Math.min(1, m / 1.6)}>
          <line x1={x - dx} y1={y - dy} x2={x + dx * 0.55} y2={y + dy * 0.55} />
          <path d={`M${x + dx} ${y + dy} L${x + dx * 0.4 - dy * 0.45} ${y + dy * 0.4 + dx * 0.45} L${x + dx * 0.4 + dy * 0.45} ${y + dy * 0.4 - dx * 0.45}Z`} />
        </g>,
      );
    }
  }
  // The surface: a hill on a square grid seen from above at an angle, drawn back to front so
  // nearer cells cover farther ones; each cell tinted by its height.
  const N = 10, f = (u: number, v: number) => Math.exp(-2.2 * (u * u + v * v)) * 0.9 + 0.12 * u;
  const P = (u: number, v: number) => [112 + (u - v) * 34, 70 + (u + v) * 12 - f(u, v) * 34];
  const cells = [];
  for (let s = 0; s <= 2 * (N - 1); s++) {
    for (let a = 0; a < N; a++) {
      const b = s - a;
      if (b < 0 || b >= N) continue;
      const u0 = -1 + (2 * a) / N, u1 = -1 + (2 * (a + 1)) / N, v0 = -1 + (2 * b) / N, v1 = -1 + (2 * (b + 1)) / N;
      const pts = [P(u0, v0), P(u1, v0), P(u1, v1), P(u0, v1)].map((q) => q.join(',')).join(' ');
      const z = f((u0 + u1) / 2, (v0 + v1) / 2);
      cells.push(
        <g key={`${a}-${b}`}>
          <polygon points={pts} className="art-base" />
          <polygon points={pts} style={{ fillOpacity: 0.12 + 0.55 * Math.max(0, Math.min(1, z)) }} />
        </g>,
      );
    }
  }
  return (
    <svg viewBox="0 0 160 100" className="art-multi">
      <g className="art-arrows">{arrows}</g>
      <g className="art-surface">{cells}</g>
      <line x1="0" y1="96" x2="160" y2="6" className="art-divide" />
    </svg>
  );
}
