import { useEffect, useRef, useState } from 'react';
import { sequentialIndex } from '../colormaps';
import { viewScale } from './View2D';
import type { Field2D } from './streamlines';

// Flow view of a 2D field: particles carried by the field, each leaving a fading trail, faster
// and brighter where |F| is larger. They live in data coordinates; the layer lies under the
// plane's (then transparent) canvas, so the grid, axes and anything drawn over the plane stay on
// top of the trails. Give it a field that keeps its identity between renders (useMemo): a new
// field function reseeds the particles.

/** What the layer needs to know of the view: its centre and half-width. */
export type FlowView = { centerX: number; centerY: number; range: number };

const BUDGET_MS = 12; // field evaluations per frame stop after this (slow functions such as ζ)
const FADE = 0.07; // trail fade per frame
const BINS = 24; // trails are stroked in this many colours (by |w|), one path each

type Particle = { x: number; y: number; age: number; life: number };

// Where the browser's "accelerated" 2D canvas is slow (no real GPU), the layer switches to a
// CPU canvas, which handles many small strokes well: decided once from the first frames.
const PROBE_FRAMES = 45, SLOW_FRAME_MS = 40;
let preferCpu = false;

export function FlowLayer({ field, view, density, H, lut, bg, className = 'flow-layer' }: {
  field: Field2D | null;
  view: FlowView;
  /** Particles: about 3.2 · density². */
  density: number;
  /** |F| at which the colour and speed reach their top. */
  H: number;
  lut: Float32Array | number[];
  bg: string;
  className?: string;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [cpu, setCpu] = useState(preferCpu);
  // The loop reads the latest props without restarting.
  const live = useRef({ fn: field, s: view, density, H, lut });
  live.current = { fn: field, s: view, density, H, lut };

  useEffect(() => {
    const cv = ref.current!;
    const g = cv.getContext('2d', { willReadFrequently: cpu })!;
    let probe = cpu ? -1 : 0, probeStart = 0; // frames timed so far (−1: done)
    let raf = 0, w = 0, h = 0, dpr = 1, viewKey = '', fnSeen: Field2D | null = null, hSeen = NaN;
    let parts: Particle[] = [];
    let next = 0; // where this frame's updates start (they rotate when over budget)
    const colours: string[] = [];
    let lutSeen: unknown = null;

    const resize = () => {
      const el = cv.parentElement!;
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      w = el.clientWidth; h = el.clientHeight;
      cv.width = Math.max(1, w * dpr); cv.height = Math.max(1, h * dpr);
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      viewKey = '';
    };
    const ro = new ResizeObserver(resize);
    ro.observe(cv.parentElement!);
    resize();

    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      if (probe >= 0 && live.current.fn) {
        if (probe === 5) probeStart = now; // skip the first frames (setup, compiling)
        if (++probe === PROBE_FRAMES) {
          probe = -1;
          if ((now - probeStart) / (PROBE_FRAMES - 6) > SLOW_FRAME_MS) { preferCpu = true; setCpu(true); return; }
        }
      }
      const { fn, s, density, H, lut } = live.current;
      if (!w || !h) return;
      const scale = viewScale(w, h, s.range);
      const ox = w / 2 - s.centerX * scale, oy = h / 2 + s.centerY * scale;
      const x0 = -ox / scale, x1 = (w - ox) / scale, y0 = (oy - h) / scale, y1 = oy / scale;

      if (lut !== lutSeen || H !== hSeen) {
        lutSeen = lut; hSeen = H;
        colours.length = 0;
        for (let b = 0; b < BINS; b++) {
          const li = 3 * sequentialIndex(((b + 0.5) / BINS) * H, H);
          colours.push(`rgb(${(lut[li] * 255) | 0},${(lut[li + 1] * 255) | 0},${(lut[li + 2] * 255) | 0})`);
        }
      }

      // A new view or function: clear the trails (they are in screen pixels) and reseed.
      const count = Math.round(Math.min(20000, 3.2 * density * density));
      const key = `${w}|${h}|${scale}|${ox}|${oy}|${count}`;
      const spawn = (p: Particle) => {
        p.x = x0 + Math.random() * (x1 - x0);
        p.y = y0 + Math.random() * (y1 - y0);
        p.age = 0;
        p.life = 40 + Math.random() * 90;
      };
      if (key !== viewKey || fn !== fnSeen) {
        g.clearRect(0, 0, w, h);
        if (fn !== fnSeen || parts.length !== count) {
          parts = Array.from({ length: count }, () => ({ x: 0, y: 0, age: 0, life: 1 }));
          for (const p of parts) { spawn(p); p.age = Math.random() * p.life; }
        } else if (viewKey) {
          // Moved or zoomed: keep the particles still in view, reseed the rest.
          for (const p of parts) if (p.x < x0 || p.x > x1 || p.y < y0 || p.y > y1) spawn(p);
        }
        viewKey = key; fnSeen = fn;
      }
      if (!fn) return;

      // Fade the old trails.
      g.globalCompositeOperation = 'destination-out';
      g.fillStyle = `rgba(0,0,0,${FADE})`;
      g.fillRect(0, 0, w, h);
      g.globalCompositeOperation = 'source-over';

      // Velocity in screen pixels per frame: along F, faster where |F| is larger.
      const uv: [number, number] = [0, 0];
      const vel = (x: number, y: number): [number, number, number] | null => {
        try { if (!fn(x, y, uv)) return null; } catch { return null; }
        const re = uv[0], im = uv[1];
        const m = Math.hypot(re, im);
        if (!isFinite(m) || m === 0) return null;
        const px = 0.5 + 2.5 * Math.min(1, m / H);
        return [(re / m) * px / scale, (im / m) * px / scale, m];
      };

      const paths: Path2D[] = Array.from({ length: BINS }, () => new Path2D());
      const t0 = performance.now();
      const n = parts.length;
      let done = 0;
      for (; done < n; done++) {
        if ((done & 63) === 0 && performance.now() - t0 > BUDGET_MS) break;
        const p = parts[(next + done) % n];
        if (++p.age > p.life || p.x < x0 || p.x > x1 || p.y < y0 || p.y > y1) { spawn(p); continue; }
        // Midpoint (RK2) step, steadier around vortices and sources.
        const a = vel(p.x, p.y);
        if (!a) { spawn(p); continue; }
        const b = vel(p.x + a[0] / 2, p.y + a[1] / 2);
        if (!b) { spawn(p); continue; }
        const nx = p.x + b[0], ny = p.y + b[1];
        const bin = Math.min(BINS - 1, Math.floor(Math.min(1, a[2] / H) * BINS));
        const path = paths[bin];
        path.moveTo(ox + p.x * scale, oy - p.y * scale);
        path.lineTo(ox + nx * scale, oy - ny * scale);
        p.x = nx; p.y = ny;
      }
      next = (next + done) % Math.max(1, n);
      g.lineWidth = 1.6;
      g.lineCap = 'butt';
      for (let k = 0; k < BINS; k++) {
        g.strokeStyle = colours[k];
        g.stroke(paths[k]);
      }
    };
    raf = requestAnimationFrame(frame);
    return () => { cancelAnimationFrame(raf); ro.disconnect(); };
  }, [cpu]);

  // A new canvas element when switching: a canvas keeps the kind of context it was first given.
  return <canvas key={cpu ? 'cpu' : 'gpu'} ref={ref} className={className} style={{ background: bg }} aria-hidden />;
}
