import { useEffect, useRef, useState } from 'react';
import { useTheme } from '../theme';
import { SCENE, type ScenePalette } from '../palette';
import { fmtNum } from '../format';

// A flat 2D view of a plane, shared by the tools: grid, axes, tick labels, drag to slide (zoom is
// up to the page around it: it changes the range), hover to probe. Its centre and half-width come
// from `settings`; a drag reports the new centre through onPan.

/** What a view shows: its centre and half-width (and, in the complex grapher's z → w mode, the w
 *  plane's), and whether the grid is drawn. */
/** A lattice index (grid line k at k·step, arrow cell i, …) as a loop's start, or NaN past 2⁵²:
 *  there k++ no longer changes k, and a loop `for (k = start; k * step <= end; k++)` would never end
 *  (a view far out, like centre 10¹⁵ at half-width 1). A NaN start runs no step at all. */
export const latticeK = (k: number) => (Math.abs(k) < 2 ** 52 ? k : NaN);

export type ViewSettings = {
  centerX: number; centerY: number; range: number; grid: boolean;
  /** A polar grid (circles r = const, rays θ = const, r and θ labels) instead of the square one. */
  polar?: boolean;
  wCenterX?: number; wCenterY?: number; wRange?: number;
};

function niceStep(range: number) {
  const raw = range / 3;
  const mag = Math.pow(10, Math.floor(Math.log10(raw)));
  const n = raw / mag;
  const m = n < 1.5 ? 1 : n < 3.5 ? 2 : n < 7.5 ? 5 : 10;
  return { step: m * mag, minor: (m * mag) / (m === 2 ? 4 : 5) };
}
const tidy = (t: number) => +t.toFixed(10);
const imLabel = (t: number) => (t === 1 ? 'i' : t === -1 ? '−i' : `${fmtNum(t)}i`);

/** Centre and half-width of a view: the z plane, or the w plane of z → w mode. */
export const viewFrame = (s: ViewSettings, pane: 'z' | 'w' = 'z') =>
  pane === 'w' ? { cx: s.wCenterX ?? 0, cy: s.wCenterY ?? 0, range: s.wRange ?? 3 } : { cx: s.centerX, cy: s.centerY, range: s.range };

// Pixels per data unit: the half-width `range` fits the shorter side of the view.
export const viewScale = (w: number, h: number, range: number) => Math.min(w, h) / 2 / range;

/** Data <-> screen for one frame. (ox, oy) is the pixel position of 0; y grows upwards in data. */
export type View2D = {
  w: number; h: number; scale: number; ox: number; oy: number;
  px: (x: number) => number; py: (y: number) => number;
  /** Visible data rectangle. */
  x0: number; x1: number; y0: number; y1: number;
  C: ScenePalette;
};

export type Marker = { x: number; y: number } | null;

/** What a pointer-down picked up: move gets the pointer's data position, end the release. */
export type Grab = { move: (x: number, y: number, v: View2D) => void; end?: () => void; cursor?: string; noProbe?: boolean };
// noProbe: a tap that picked this up (a touch screen) does only that, without probing the point too.

export function View2DCanvas({ settings, onPan, drawUnder, drawOver, marker, onHover, deps, real = false, pane = 'z', names, grab, drawTop, transparent = false }: {
  /** No background fill: something below shows through (Vector mode's flow layer). */
  transparent?: boolean;
  /** Drawn last, above the marker (e.g. a stroke being drawn). */
  drawTop?: (g: CanvasRenderingContext2D, v: View2D) => void;
  /** A pointer-down at screen (sx, sy) may pick up something (a point, or start a drawing)
   *  instead of sliding the view: return what to do while it is held, or null. With hover = true
   *  it is only asked which cursor to show, and must not start anything. */
  grab?: (sx: number, sy: number, v: View2D, hover: boolean) => Grab | null;
  /** Which view of the settings it shows: the z plane (centerX/Y, range) or the w plane of z → w. */
  pane?: 'z' | 'w';
  /** Axis names instead of Re, Im (or x, y). */
  names?: [string, string];
  settings: ViewSettings;
  /** A drag on the background moved the centre: the settings to change (centerX/Y, or wCenterX/Y). */
  onPan: (patch: Partial<ViewSettings>) => void;
  /** Real x–y axes (labels x, y and plain numbers) instead of the complex plane's Re, Im, i. */
  real?: boolean;
  /** Drawn after the grid, before the axes (e.g. a vector field). */
  drawUnder?: (g: CanvasRenderingContext2D, v: View2D) => void;
  /** Drawn on top of the axes (e.g. curves and points). */
  drawOver?: (g: CanvasRenderingContext2D, v: View2D) => void;
  marker: Marker;
  /** Pointer at data (x, y) and screen (sx, sy); null when it leaves or a drag starts. */
  onHover: (at: { x: number; y: number; sx: number; sy: number; v: View2D } | null) => void;
  /** Anything else the drawing depends on. */
  deps: unknown[];
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const theme = useTheme((s) => s.theme);
  const C = SCENE[theme];

  useEffect(() => {
    const el = ref.current!.parentElement!;
    const ro = new ResizeObserver(() => setSize({ w: el.clientWidth, h: el.clientHeight }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const frame = viewFrame(settings, pane);
  const R = frame.range;
  const scale = viewScale(size.w, size.h, R);
  const ox = size.w / 2 - frame.cx * scale;
  const oy = size.h / 2 + frame.cy * scale;
  const view: View2D = {
    w: size.w, h: size.h, scale, ox, oy,
    px: (x) => ox + x * scale,
    py: (y) => oy - y * scale,
    x0: -ox / scale, x1: (size.w - ox) / scale, y0: (oy - size.h) / scale, y1: oy / scale,
    C,
  };
  const drag = useRef<{ px: number; py: number; cx: number; cy: number; grab?: Grab } | null>(null);
  const [dragging, setDragging] = useState(false);

  useEffect(() => {
    const cv = ref.current;
    if (!cv || !size.w || !size.h) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    cv.width = size.w * dpr;
    cv.height = size.h * dpr;
    const g = cv.getContext('2d')!;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (transparent) g.clearRect(0, 0, size.w, size.h);
    else {
      g.fillStyle = C.bg;
      g.fillRect(0, 0, size.w, size.h);
    }
    const { px, py, x0, x1, y0, y1 } = view;

    const { step, minor } = niceStep(R);
    const polar = !!settings.polar;
    if (settings.grid && polar) drawPolarGrid(g, view, step, minor);
    else if (settings.grid) {
      g.lineWidth = 1;
      for (const [st, color] of [[minor, C.gridMinor], [step, C.gridMajor]] as const) {
        g.strokeStyle = color;
        g.beginPath();
        for (let k = latticeK(Math.ceil(x0 / st)); k * st <= x1; k++) {
          const X = Math.round(px(k * st)) + 0.5;
          g.moveTo(X, 0); g.lineTo(X, size.h);
        }
        for (let k = latticeK(Math.ceil(y0 / st)); k * st <= y1; k++) {
          const Y = Math.round(py(k * st)) + 0.5;
          g.moveTo(0, Y); g.lineTo(size.w, Y);
        }
        g.stroke();
      }
    }

    g.save();
    drawUnder?.(g, view);
    g.restore();

    // axes
    g.strokeStyle = C.axis;
    g.lineWidth = 1.25;
    g.beginPath();
    g.moveTo(0, Math.round(oy) + 0.5); g.lineTo(size.w, Math.round(oy) + 0.5);
    g.moveTo(Math.round(ox) + 0.5, 0); g.lineTo(Math.round(ox) + 0.5, size.h);
    g.stroke();

    // tick labels along the axes; when an axis is off-screen they stick to the edge
    g.font = '10.5px "JetBrains Mono", monospace';
    g.fillStyle = C.tick;
    g.textAlign = 'center';
    g.textBaseline = 'top';
    const labelY = Math.min(Math.max(oy + 5, 4), size.h - 16);
    if (polar) drawPolarLabels(g, view, step);
    else for (let k = latticeK(Math.ceil(x0 / step)); k * step <= x1; k++) {
      const t = tidy(k * step);
      if (t !== 0 && px(t) > 12 && px(t) < size.w - 12) outlined(g, C, fmtNum(t), px(t), labelY);
    }
    g.textAlign = 'right';
    g.textBaseline = 'middle';
    const labelX = Math.min(Math.max(ox - 6, 40), size.w - 4);
    if (!polar) for (let k = latticeK(Math.ceil(y0 / step)); k * step <= y1; k++) {
      const t = tidy(k * step);
      if (t !== 0) outlined(g, C, real ? fmtNum(t) : imLabel(t), labelX, py(t));
    }
    g.textBaseline = 'top';
    outlined(g, C, '0', ox - 6, oy + 5);

    g.font = 'italic 17px "Times New Roman", serif';
    g.fillStyle = C.axisName;
    g.textAlign = 'right';
    g.textBaseline = 'bottom';
    if (oy > 20 && oy < size.h) outlined(g, C, names?.[0] ?? (real ? 'x' : 'Re'), size.w - 10, oy - 6);
    g.textAlign = 'left';
    g.textBaseline = 'top';
    if (ox > 0 && ox < size.w - 30) outlined(g, C, names?.[1] ?? (real ? 'y' : 'Im'), ox + 8, 64);

    g.save();
    drawOver?.(g, view);
    g.restore();

    if (marker) {
      g.beginPath();
      g.arc(px(marker.x), py(marker.y), 4.5, 0, Math.PI * 2);
      g.fillStyle = C.marker;
      g.fill();
      g.lineWidth = 2;
      g.strokeStyle = C.bg;
      g.stroke();
    }
    drawTop?.(g, view);
    // `view` is rebuilt from these each render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [settings, size, marker, scale, ox, oy, R, C, real, pane, transparent, ...deps]);

  // Touch: while two fingers are down the stage pinches and pans (see Graph), so a drag that
  // one finger started is dropped; a tap (no movement) probes the point, as hovering does.
  const fingers = useRef(new Set<number>());
  const tap = useRef<{ x: number; y: number } | null>(null);
  const onDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (e.pointerType === 'touch') {
      fingers.current.add(e.pointerId);
      tap.current = fingers.current.size === 1 ? { x: e.clientX, y: e.clientY } : null;
      if (fingers.current.size > 1) {
        drag.current?.grab?.end?.();
        drag.current = null;
        setDragging(false);
        return;
      }
    }
    if (e.button !== 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const r = e.currentTarget.getBoundingClientRect();
    const got = grab?.(e.clientX - r.left, e.clientY - r.top, view, false) ?? undefined;
    drag.current = { px: e.clientX, py: e.clientY, cx: frame.cx, cy: frame.cy, grab: got };
    setDragging(!got);
    if (!got) onHover(null);
  };
  const onUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (e.pointerType === 'touch') {
      fingers.current.delete(e.pointerId);
      const t = tap.current;
      tap.current = null;
      if (t && Math.hypot(e.clientX - t.x, e.clientY - t.y) < 8 && !drag.current?.grab?.noProbe) {
        drag.current?.grab?.end?.(); // a tap on a draggable number: no drag, just probe it
        const r = e.currentTarget.getBoundingClientRect();
        const sx = e.clientX - r.left, sy = e.clientY - r.top;
        onHover({ x: (sx - ox) / scale, y: -(sy - oy) / scale, sx, sy, v: view });
        drag.current = null;
        setDragging(false);
        if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId);
        return;
      }
    }
    if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId);
    drag.current?.grab?.end?.();
    drag.current = null;
    setDragging(false);
  };
  const onMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (e.pointerType === 'touch' && fingers.current.size > 1) return; // pinching
    if (tap.current && Math.hypot(e.clientX - tap.current.x, e.clientY - tap.current.y) >= 8) tap.current = null;
    const d = drag.current;
    const r = e.currentTarget.getBoundingClientRect();
    const sx = e.clientX - r.left, sy = e.clientY - r.top;
    if (d?.grab) {
      d.grab.move((sx - ox) / scale, -(sy - oy) / scale, view);
      return;
    }
    if (d) {
      const cx = d.cx - (e.clientX - d.px) / scale, cy = d.cy + (e.clientY - d.py) / scale;
      onPan(pane === 'w' ? { wCenterX: cx, wCenterY: cy } : { centerX: cx, centerY: cy });
      return;
    }
    // Over something that can be picked up: show the move cursor.
    const g = grab?.(sx, sy, view, true);
    e.currentTarget.style.cursor = g ? g.cursor ?? 'move' : '';
    onHover({ x: (sx - ox) / scale, y: -(sy - oy) / scale, sx, sy, v: view });
  };

  return (
    <canvas
      ref={ref}
      className={`plot2d ${dragging ? 'dragging' : ''}`}
      onPointerDown={onDown}
      onPointerMove={onMove}
      onPointerUp={onUp}
      onPointerCancel={onUp}
      onPointerLeave={(e) => e.pointerType !== 'touch' && !drag.current && onHover(null)}
    />
  );
}

/** The nearest and farthest distance from 0 to the visible rectangle (data units). */
function radiusSpan(v: View2D) {
  const dx = v.x0 > 0 ? v.x0 : v.x1 < 0 ? -v.x1 : 0;
  const dy = v.y0 > 0 ? v.y0 : v.y1 < 0 ? -v.y1 : 0;
  const rMax = Math.max(Math.hypot(v.x0, v.y0), Math.hypot(v.x0, v.y1), Math.hypot(v.x1, v.y0), Math.hypot(v.x1, v.y1));
  return { rMin: Math.hypot(dx, dy), rMax };
}

const RAY_MINOR = Math.PI / 12, RAY_MAJOR = Math.PI / 6; // rays every 15°, stronger every 30°

/** Polar grid: circles r = const (minor and major, as the square grid's lines) and rays θ = const. */
function drawPolarGrid(g: CanvasRenderingContext2D, v: View2D, step: number, minor: number) {
  const { rMin, rMax } = radiusSpan(v);
  g.lineWidth = 1;
  for (const [st, color] of [[minor, v.C.gridMinor], [step, v.C.gridMajor]] as const) {
    g.strokeStyle = color;
    g.beginPath();
    const k0 = latticeK(Math.max(1, Math.ceil(rMin / st))), k1 = Math.floor(rMax / st);
    for (let k = k0; k <= k1 && k - k0 < 600; k++) {
      const r = k * st * v.scale;
      g.moveTo(v.ox + r, v.oy);
      g.arc(v.ox, v.oy, r, 0, Math.PI * 2);
    }
    g.stroke();
  }
  const reach = rMax * v.scale, from = rMin * v.scale;
  for (const [st, color] of [[RAY_MINOR, v.C.gridMinor], [RAY_MAJOR, v.C.gridMajor]] as const) {
    g.strokeStyle = color;
    g.beginPath();
    for (let k = 0; k * st < Math.PI * 2 - 1e-9; k++) {
      const a = k * st, c = Math.cos(a), sn = -Math.sin(a); // screen y grows downwards
      g.moveTo(v.ox + c * from, v.oy + sn * from);
      g.lineTo(v.ox + c * reach, v.oy + sn * reach);
    }
    g.stroke();
  }
}

/** θ as a multiple of π: π/6, 2π/3, … (θ in [0, 2π), a multiple of π/6). */
function angleLabel(k: number) {
  if (k === 0) return '0';
  const d = 6, gcd = (a: number, b: number): number => (b ? gcd(b, a % b) : a);
  const q = gcd(k, d), n = k / q, m = d / q;
  return `${n === 1 ? '' : n}π${m === 1 ? '' : `/${m}`}`;
}

/** Polar labels: r at each major circle along one ray (θ = 0 when 0 is in view, else the ray through
 *  the middle of the view), and θ at the end of each major ray, just inside the view's edge. */
function drawPolarLabels(g: CanvasRenderingContext2D, v: View2D, step: number) {
  const { rMin, rMax } = radiusSpan(v);
  const inView = rMin === 0;
  const mid = { x: (v.x0 + v.x1) / 2, y: (v.y0 + v.y1) / 2 };
  const phi = inView ? 0 : Math.atan2(mid.y, mid.x);
  g.fillStyle = v.C.tick;
  g.textAlign = 'center';
  g.textBaseline = 'top';
  for (let k = latticeK(Math.max(1, Math.ceil(rMin / step))); k * step <= rMax; k++) {
    const r = tidy(k * step);
    const X = v.px(r * Math.cos(phi)), Y = v.py(r * Math.sin(phi));
    if (X > 12 && X < v.w - 12 && Y > 4 && Y < v.h - 16) outlined(g, v.C, fmtNum(r), X, Y + 5);
  }
  // θ labels on each major ray, on a circle well inside the view, or nearer where the ray leaves it
  // first. The box keeps clear of the overlays: the bar at the top, the zoom column on the right.
  const L = 24, T = 64, Rt = v.w - 60, B = v.h - 24;
  const R = Math.min(v.w, v.h) * 0.42;
  g.font = 'italic 12px "Times New Roman", serif';
  g.textBaseline = 'middle';
  for (let k = 0; k < 12; k++) {
    const a = k * RAY_MAJOR, dx = Math.cos(a), dy = -Math.sin(a);
    let t0 = 0, t1 = R;
    for (const [p, d, lo, hi] of [[v.ox, dx, L, Rt], [v.oy, dy, T, B]] as const) {
      if (Math.abs(d) < 1e-12) { if (p < lo || p > hi) { t1 = -1; break; } continue; }
      const ta = (lo - p) / d, tb = (hi - p) / d;
      t0 = Math.max(t0, Math.min(ta, tb)); t1 = Math.min(t1, Math.max(ta, tb));
    }
    if (!(t1 > t0) || t1 < 30) continue;
    // θ = 0 and π lie on the x axis: lift those above it, clear of the r labels under it.
    const X = v.ox + dx * t1, Y = v.oy + dy * t1 - (k % 6 === 0 ? 9 : 0);
    g.textAlign = dx > 0.3 ? 'right' : dx < -0.3 ? 'left' : 'center';
    outlined(g, v.C, angleLabel(k), X, Y);
  }
  g.font = '10.5px "JetBrains Mono", monospace';
}

/** Text with a background-coloured outline so it stays readable over lines. */
export function outlined(g: CanvasRenderingContext2D, C: ScenePalette, text: string, x: number, y: number) {
  const fill = g.fillStyle;
  g.lineWidth = 3;
  g.strokeStyle = C.bg;
  g.strokeText(text, x, y);
  g.fillStyle = fill;
  g.fillText(text, x, y);
}

/** Arrow centred at (x, y) (or from its tail, if `fromTail`), in screen pixels. */
export function drawArrow(
  g: CanvasRenderingContext2D, x: number, y: number, angle: number, len: number, color: string,
  opts: { fromTail?: boolean; width?: number; head?: number } = {}
) {
  const c = Math.cos(angle), s = Math.sin(angle);
  const head = opts.head ?? Math.min(len * 0.38, 9), hw = head * 0.55;
  const x0 = opts.fromTail ? x : x - (c * len) / 2, y0 = opts.fromTail ? y : y - (s * len) / 2; // tail
  const x1 = x0 + c * len, y1 = y0 + s * len; // tip
  const bx = x1 - c * head, by = y1 - s * head; // base of head
  g.strokeStyle = color;
  g.fillStyle = color;
  g.lineWidth = opts.width ?? Math.max(1, Math.min(2, len / 14));
  g.beginPath();
  g.moveTo(x0, y0);
  g.lineTo(bx, by);
  g.stroke();
  g.beginPath();
  g.moveTo(x1, y1);
  g.lineTo(bx - s * hw, by + c * hw);
  g.lineTo(bx + s * hw, by - c * hw);
  g.closePath();
  g.fill();
}
