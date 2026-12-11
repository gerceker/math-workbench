import { useEffect, useRef } from 'react';
import { create } from 'zustand';
import { useTheme } from '../theme';
import { SCENE } from '../palette';
import { viewScale, type Grab, type View2D } from './View2D';
import type { Field2D } from './streamlines';
import type { FlowView } from './FlowLayer';
import './tracers.css';

// Points the user drops on a 2D field, carried by it: the field is their velocity, so a point at
// p moves as dp/dt = F(p), in seconds of the clock shown (times the speed chosen). With "Drop
// points" on, a click on the plane drops one and a drag a row of them; the bar under the plot runs,
// pauses, restarts (every point back where it was dropped, t = 0) and clears them.

type Seed = { id: number; x: number; y: number };

type TracerState = {
  /** A click on the plane drops a point (instead of sliding the view). */
  dropping: boolean;
  seeds: Seed[];
  running: boolean;
  speed: number;
  /** Goes up on each restart: the layer puts every point back on its seed. */
  epoch: number;
  /** The clock, in field seconds since the last restart. */
  t: number;
  setDropping: (on: boolean) => void;
  add: (x: number, y: number) => void;
  clear: () => void;
  restart: () => void;
  setRunning: (on: boolean) => void;
  setSpeed: (k: number) => void;
};

let nextId = 1;
/** The most points at once. Past it, a new point takes the place of one that has cracked at a pole
 *  and gone (the layer lists those in `gone`), or else of the oldest one. */
const MAX_SEEDS = 400;
const gone = new Set<number>();
const withSeed = (seeds: Seed[], seed: Seed) => {
  if (seeds.length < MAX_SEEDS) return [...seeds, seed];
  const i = Math.max(0, seeds.findIndex((sd) => gone.has(sd.id)));
  gone.delete(seeds[i].id);
  return [...seeds.slice(0, i), ...seeds.slice(i + 1), seed];
};
export const useTracers = create<TracerState>()((set) => ({
  dropping: false, seeds: [], running: true, speed: 1, epoch: 0, t: 0,
  setDropping: (dropping) => set({ dropping }),
  add: (x, y) => set((s) => ({ seeds: withSeed(s.seeds, { id: nextId++, x, y }) })),
  clear: () => set((s) => ({ seeds: [], t: 0, epoch: s.epoch + 1 })),
  restart: () => set((s) => ({ t: 0, epoch: s.epoch + 1, running: true })),
  setRunning: (running) => set({ running }),
  setSpeed: (speed) => set({ speed }),
}));

/** Forget every point and leave drop mode (a tool's page closing: the next one starts afresh). */
export const resetTracers = () => useTracers.setState((s) => ({ dropping: false, seeds: [], t: 0, epoch: s.epoch + 1, running: true }));

/** In drop mode, what a pointer-down on the plane does: drop a point there, and more along a drag
 *  (one every 14 px). For View2DCanvas's grab, ahead of anything else. */
export function tracerGrab(sx: number, sy: number, v: View2D, hover: boolean): Grab | null {
  if (!useTracers.getState().dropping) return null;
  const toX = (px: number) => (px - v.ox) / v.scale, toY = (py: number) => -(py - v.oy) / v.scale;
  if (hover) return { cursor: 'crosshair', move: () => {} };
  const { add } = useTracers.getState();
  add(toX(sx), toY(sy));
  let lx = sx, ly = sy;
  return {
    cursor: 'crosshair',
    noProbe: true,
    move: (x, y) => {
      const px = v.ox + x * v.scale, py = v.oy - y * v.scale;
      if (Math.hypot(px - lx, py - ly) < 14) return;
      lx = px; ly = py;
      add(x, y);
    },
  };
}

const TRAIL = 150; // positions kept per point (about 2.5 s at 60 frames a second)
/** A point: where it is, its trail, its speed when dropped (v0), and how it stopped: `alive` false and
 *  no `burst`, the field is undefined there (a hollow dot); a `burst`, it ran into a point where |F|
 *  is infinite (a pole) at that time (ms) and cracked, leaving ∞ there. */
type Tracer = {
  id: number; x: number; y: number; xs: Float64Array; ys: Float64Array; n: number; head: number; alive: boolean;
  v0: number; burst: number | null; shards: { a: number; v: number; spin: number; size: number }[];
};

// Running into a pole: |F| ~ 1/r there, so a point reaches it in a finite time, speeding up without
// bound. It is taken to have got there when it moves this many times faster than when it was dropped
// and faster than this many pixels a second (the screen many times over), or the field is infinite.
const BLOW_RATIO = 40;
const BLOW_PX = 20000;
const BURST_MS = 650; // the crack
const INF_MS = 350; // ∞ growing in, after the crack has started
const INF_END = 1000; // ∞ gone, 1 s after the crack
const INF_FADE = 250; // ∞ fading out, before INF_END
const STEPS = 400; // most steps (each about a pixel) a point takes in a frame

/** The points and their trails, over the plane (no pointer events: the plane under it gets them). */
export function TracerLayer({ field, view }: { field: Field2D | null; view: FlowView }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const theme = useTheme((s) => s.theme);
  const live = useRef({ field, view, theme });
  live.current = { field, view, theme };

  useEffect(() => {
    const cv = ref.current!;
    const g = cv.getContext('2d')!;
    let raf = 0, w = 0, h = 0, last = 0, epoch = -1;
    const pts = new Map<number, Tracer>();
    const out: [number, number] = [0, 0];

    const resize = () => {
      const el = cv.parentElement!;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      w = el.clientWidth; h = el.clientHeight;
      cv.width = Math.max(1, w * dpr); cv.height = Math.max(1, h * dpr);
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    const ro = new ResizeObserver(resize);
    ro.observe(cv.parentElement!);
    resize();

    const spawn = (s: Seed): Tracer => {
      const p: Tracer = {
        id: s.id, x: s.x, y: s.y, xs: new Float64Array(TRAIL), ys: new Float64Array(TRAIL), n: 0, head: 0, alive: true,
        v0: NaN, burst: null, shards: [],
      };
      p.xs[0] = s.x; p.ys[0] = s.y; p.n = 1;
      return p;
    };
    // The field at (x, y) into out, or false where it is undefined.
    const at = (f: Field2D, x: number, y: number) => {
      let ok = false;
      try { ok = f(x, y, out); } catch { ok = false; }
      return ok && isFinite(out[0]) && isFinite(out[1]);
    };
    // One Runge–Kutta step of length dt; false where the field is undefined on the way.
    const step = (f: Field2D, p: Tracer, dt: number) => {
      if (!at(f, p.x, p.y)) return false;
      const k1x = out[0], k1y = out[1];
      if (!at(f, p.x + (dt / 2) * k1x, p.y + (dt / 2) * k1y)) return false;
      const k2x = out[0], k2y = out[1];
      if (!at(f, p.x + (dt / 2) * k2x, p.y + (dt / 2) * k2y)) return false;
      const k3x = out[0], k3y = out[1];
      if (!at(f, p.x + dt * k3x, p.y + dt * k3y)) return false;
      p.x += (dt / 6) * (k1x + 2 * k2x + 2 * k3x + out[0]);
      p.y += (dt / 6) * (k1y + 2 * k2y + 2 * k3y + out[1]);
      return isFinite(p.x) && isFinite(p.y);
    };

    /** The point has run into a pole: it cracks into shards, and ∞ appears where it was. */
    const burst = (p: Tracer, now: number) => {
      p.alive = false;
      p.burst = now;
      const n = 7;
      p.shards = Array.from({ length: n }, (_, k) => ({
        a: (k / n) * Math.PI * 2 + Math.random() * 0.6, v: 26 + Math.random() * 22, spin: (Math.random() - 0.5) * 8, size: 2 + Math.random() * 2.2,
      }));
    };

    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      const st = useTracers.getState();
      const { field: f, view: s, theme: th } = live.current;
      const dtReal = last ? Math.min(0.05, (now - last) / 1000) : 0;
      last = now;
      // Follow the seeds: new ones appear, removed ones go, a restart puts all back.
      if (st.epoch !== epoch) { epoch = st.epoch; pts.clear(); gone.clear(); }
      const ids = new Set<number>();
      for (const sd of st.seeds) { ids.add(sd.id); if (!pts.has(sd.id)) pts.set(sd.id, spawn(sd)); }
      for (const id of pts.keys()) if (!ids.has(id)) pts.delete(id);

      const scale = viewScale(w, h, s.range);
      const ox = w / 2 - s.centerX * scale, oy = h / 2 + s.centerY * scale;
      if (st.running && f && pts.size && dtReal > 0) {
        const dt = dtReal * st.speed;
        for (const p of pts.values()) {
          if (!p.alive) continue;
          // Steps of about a pixel each, shorter as the point speeds up (so it can't jump over a
          // pole), at most STEPS of them in a frame: a point that needs more just falls behind.
          let left = dt;
          for (let k = 0; k < STEPS && left > 0 && p.alive; k++) {
            if (!at(f, p.x, p.y)) { p.alive = false; break; }
            const v = Math.hypot(out[0], out[1]);
            if (!(p.v0 > 0)) p.v0 = v;
            if (v * scale > BLOW_PX && v > BLOW_RATIO * p.v0) { burst(p, now); break; }
            const h = v > 0 ? Math.min(left, 1 / (v * scale)) : left;
            if (!step(f, p, h)) {
              // Undefined on the way: a pole if it was already speeding up there, else the field's edge.
              if (v > 4 * p.v0 && v * scale > 400) burst(p, now); else p.alive = false;
              break;
            }
            left -= h;
          }
          p.head = (p.head + 1) % TRAIL;
          p.xs[p.head] = p.x; p.ys[p.head] = p.y;
          p.n = Math.min(TRAIL, p.n + 1);
        }
        const t = st.t + dt;
        useTracers.setState({ t });
      }

      g.clearRect(0, 0, w, h);
      if (!pts.size) return;
      const C = SCENE[th];
      g.lineCap = 'round';
      g.lineJoin = 'round';
      // Trails: the older the part, the fainter.
      const PARTS = 6;
      for (const p of pts.values()) {
        if (p.n < 2) continue;
        // After a crack the trail fades away.
        const fade = p.burst === null ? 1 : Math.max(0, 1 - (now - p.burst) / 900);
        if (fade <= 0) continue;
        const per = Math.ceil(p.n / PARTS);
        for (let q = 0; q < PARTS; q++) {
          const from = q * per, to = Math.min(p.n - 1, (q + 1) * per);
          if (from >= to) break;
          g.globalAlpha = (0.12 + 0.6 * ((q + 1) / PARTS)) * fade;
          g.strokeStyle = C.marker;
          g.lineWidth = 2;
          g.beginPath();
          for (let k = from; k <= to; k++) {
            const i = (p.head - (p.n - 1) + k + TRAIL * 2) % TRAIL;
            const X = ox + p.xs[i] * scale, Y = oy - p.ys[i] * scale;
            if (k === from) g.moveTo(X, Y); else g.lineTo(X, Y);
          }
          g.stroke();
        }
      }
      g.globalAlpha = 1;
      for (const p of pts.values()) {
        if (p.burst !== null && now - p.burst > INF_END) { gone.add(p.id); continue; }
        const X = ox + p.x * scale, Y = oy - p.y * scale;
        if (X < -40 || Y < -40 || X > w + 40 || Y > h + 40) continue;
        if (p.burst !== null) { drawBurst(g, p, X, Y, now - p.burst, C.marker, C.bg); continue; }
        g.beginPath();
        g.arc(X, Y, 4.5, 0, Math.PI * 2);
        g.fillStyle = p.alive ? C.marker : C.bg;
        g.fill();
        g.lineWidth = p.alive ? 2 : 1.5;
        g.strokeStyle = p.alive ? C.bg : C.marker;
        g.stroke();
      }
    };
    raf = requestAnimationFrame(frame);
    return () => { cancelAnimationFrame(raf); ro.disconnect(); };
  }, []);

  return <canvas ref={ref} className="tracer-layer" />;
}

/** A point that ran into a pole, `ms` after it did: cracks run out from it and its shards fly apart
 *  and fade (BURST_MS), while ∞ grows in with a little overshoot, then fades out (gone at INF_END). */
function drawBurst(g: CanvasRenderingContext2D, p: Tracer, X: number, Y: number, ms: number, ink: string, bg: string) {
  g.save();
  if (ms < BURST_MS) {
    const u = ms / BURST_MS, ease = 1 - Math.pow(1 - u, 3);
    // Cracks: jagged lines out from the point, drawn out and then fading.
    g.strokeStyle = ink;
    g.lineWidth = 1.3;
    g.globalAlpha = 0.85 * (1 - u);
    for (const s of p.shards) {
      const len = 6 + 16 * Math.min(1, u * 2.5);
      g.beginPath();
      g.moveTo(X, Y);
      for (let k = 1; k <= 3; k++) {
        const r = (len * k) / 3, a = s.a + (k % 2 ? 0.28 : -0.22);
        g.lineTo(X + Math.cos(a) * r, Y + Math.sin(a) * r);
      }
      g.stroke();
    }
    // Shards: small triangles flying out, turning, fading.
    g.fillStyle = ink;
    g.globalAlpha = 1 - u;
    for (const s of p.shards) {
      const r = s.v * ease, cx = X + Math.cos(s.a) * r, cy = Y + Math.sin(s.a) * r + 10 * u * u;
      const rot = s.a + s.spin * u, z = s.size;
      g.beginPath();
      g.moveTo(cx + Math.cos(rot) * z * 1.4, cy + Math.sin(rot) * z * 1.4);
      g.lineTo(cx + Math.cos(rot + 2.3) * z, cy + Math.sin(rot + 2.3) * z);
      g.lineTo(cx + Math.cos(rot - 2.3) * z, cy + Math.sin(rot - 2.3) * z);
      g.closePath();
      g.fill();
    }
    // A flash where it broke.
    g.globalAlpha = Math.max(0, 0.5 - u);
    g.beginPath();
    g.arc(X, Y, 4 + 14 * ease, 0, Math.PI * 2);
    g.fill();
  }
  // ∞: grows in from 120 ms on, overshooting a little (ease out back), then fades out by INF_END.
  const t = Math.min(1, Math.max(0, (ms - 120) / INF_MS));
  const out = Math.min(1, Math.max(0, (INF_END - ms) / INF_FADE));
  if (t > 0 && out > 0) {
    const c = 1.9, k = (1 + (c + 1) * Math.pow(t - 1, 3) + c * Math.pow(t - 1, 2)) * (1 + 0.15 * (1 - out));
    g.globalAlpha = Math.min(1, t * 1.6) * out;
    g.font = `600 ${Math.max(1, 42 * k)}px "Times New Roman", serif`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.lineWidth = 6;
    g.strokeStyle = bg;
    g.lineJoin = 'round';
    g.strokeText('∞', X, Y + 3);
    g.fillStyle = ink;
    g.fillText('∞', X, Y + 3);
  }
  g.restore();
}

const SPEEDS = [0.25, 0.5, 1, 2, 4];
const speedLabel = (k: number) => (k === 0.25 ? '¼×' : k === 0.5 ? '½×' : `${k}×`);

/** The bar under the plot while there are points (or drop mode is on): the clock, run or pause,
 *  speed, restart and clear. */
export function TracerBar() {
  const { dropping, seeds, running, speed, t } = useTracers();
  const { setRunning, setSpeed, restart, clear } = useTracers.getState();
  if (!seeds.length && !dropping) return null;
  if (!seeds.length) return <div className="tracer-bar tracer-hint">Click or drag on the plane to drop points</div>;
  return (
    <div className="tracer-bar" role="toolbar" aria-label="Dropped points">
      <button type="button" onClick={() => setRunning(!running)} title={running ? 'Pause' : 'Run'} aria-label={running ? 'Pause' : 'Run'}>
        {running
          ? <svg viewBox="0 0 24 24" width="14" height="14" fill="currentColor"><rect x="6" y="5" width="4" height="14" rx="1" /><rect x="14" y="5" width="4" height="14" rx="1" /></svg>
          : <svg viewBox="0 0 24 24" width="14" height="14" fill="currentColor"><path d="M7 5l12 7-12 7z" /></svg>}
      </button>
      <span className="tracer-t">t = {t.toFixed(1)}</span>
      <button
        type="button" className="tracer-speed" title="Speed: how fast the clock runs"
        onClick={() => setSpeed(SPEEDS[(SPEEDS.indexOf(speed) + 1) % SPEEDS.length])}
      >{speedLabel(speed)}</button>
      <button type="button" onClick={restart} title="Back to where they were dropped" aria-label="Restart">
        <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M3 12a9 9 0 1 0 3-6.7" /><path d="M3 4v5h5" /></svg>
      </button>
      <button type="button" className="tracer-clear" onClick={clear} title="Remove every dropped point">
        <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
        Clear<span className="tracer-wide"> points</span>
      </button>
      <span className="tracer-count" title={`${seeds.length} point${seeds.length === 1 ? '' : 's'}`}>{seeds.length}</span>
    </div>
  );
}

/** The toolbar button that turns drop mode on and off (Esc turns it off). `onOn`: drop mode came on
 *  (to leave another mode that takes clicks on the plane). */
export function DropPointsButton({ className, onOn, label = 'drop points' }: { className: string; onOn?: () => void; label?: string }) {
  const dropping = useTracers((s) => s.dropping);
  useEffect(() => {
    if (!dropping) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !(e.target as HTMLElement).closest?.('math-field, input')) useTracers.getState().setDropping(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [dropping]);
  return (
    <button
      type="button"
      className={`${className} ${dropping ? 'on' : ''}`}
      aria-pressed={dropping}
      title={dropping ? 'Click or drag on the plane to drop points that flow with the field; click here (or Esc) to stop' : 'Drop points that flow with the field (its vectors are their velocity)'}
      onClick={() => { useTracers.getState().setDropping(!dropping); if (!dropping) onOn?.(); }}
    >
      <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
        <circle cx="7" cy="17" r="2.5" fill="currentColor" stroke="none" /><path d="M9.5 14.5C13 11 15 9 20 5" strokeDasharray="2 3" />
      </svg>
      {label}
    </button>
  );
}
