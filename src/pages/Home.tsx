import { Link } from 'react-router';
import { STAGES, TOOLS, versionLabel, type Tool } from '../tools';
import { useTheme } from '../shared/theme';
import { Logo, ThemeButton } from '../shared/chrome';
import { MovedNotice } from './MovedNotice';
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
        <ThemeButton />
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
  if (kind === 'vector') {
    // A rotating field with a little outflow: arrows on a lattice.
    const arrows = [];
    for (let i = 0; i < 7; i++) {
      for (let j = 0; j < 5; j++) {
        const x = 20 + i * 20, y = 14 + j * 18, X = (x - 80) / 40, Y = (50 - y) / 40;
        const u = -Y + 0.25 * X, v = X + 0.25 * Y, m = Math.hypot(u, v) || 1;
        const L = 7, dx = (u / m) * L, dy = (-v / m) * L;
        arrows.push(
          <g key={`${i}-${j}`} opacity={0.45 + 0.55 * Math.min(1, m / 1.6)}>
            <line x1={x - dx} y1={y - dy} x2={x + dx * 0.55} y2={y + dy * 0.55} />
            <path d={`M${x + dx} ${y + dy} L${x + dx * 0.4 - dy * 0.45} ${y + dy * 0.4 + dx * 0.45} L${x + dx * 0.4 + dy * 0.45} ${y + dy * 0.4 - dx * 0.45}Z`} />
          </g>,
        );
      }
    }
    return <svg viewBox="0 0 160 100" className="art-arrows">{arrows}</svg>;
  }
  // Level curves of a hill with two peaks.
  return (
    <svg viewBox="0 0 160 100" className="art-levels">
      {[34, 26, 18, 10].map((r, k) => <ellipse key={`a${k}`} cx="58" cy="52" rx={r * 1.25} ry={r} />)}
      {[22, 15, 8].map((r, k) => <ellipse key={`b${k}`} cx="112" cy="44" rx={r * 1.15} ry={r} />)}
      <circle cx="58" cy="52" r="2.5" className="art-peak" />
      <circle cx="112" cy="44" r="2.5" className="art-peak" />
    </svg>
  );
}
