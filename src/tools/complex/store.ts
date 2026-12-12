import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { ModeKey } from './modes';
import { curveNameSequence, definedNames, upgradeOpLatex } from './math/compile';
import { nablaWords } from '../../shared/latex';
import { perspectiveOf } from '../../shared/plot3d/fov';

// tMin/tMax: a curve's own parameter interval; null or absent = the default (settings.tMin/tMax).
export type Row = {
  id: string; latex: string; hidden: boolean; min: number; max: number;
  tMin?: number | null; tMax?: number | null;
  /** A colour chosen for the line (curves, graphs, numbers); none: the palette's, by list order. */
  color?: string | null;
};

export type Settings = {
  range: number; // domain is [-range, range]^2
  maxHeight: number;
  resolution: number;
  contours: boolean;
  grid: boolean;
  zoomHeight: boolean; // zooming also scales the height axis
  /** Vector mode: the colour scale is picked from the field in view (else maxHeight). */
  colorAuto: boolean;
  arrowDensity: number; // vector mode: arrows per side
  arrowScale: boolean; // vector mode: arrow length ∝ |w| (otherwise all equal)
  polya: boolean; // vector mode: draw the Pólya field conj(f)
  vectorStyle: 'arrows' | 'flow' | 'streams'; // vector mode: arrows on a lattice, particles flowing along the field, or streamlines
  centerX: number; // vector (2D) mode: view centre, moved by dragging
  centerY: number;
  tMin: number; // parametric mode: parameter interval
  tMax: number;
  paramOrder: ParamOrder; // parametric mode: which quantity goes on which axis
  curveShadow: boolean; // parametric mode: draw each curve's trace on the complex plane
  curveShadowX: boolean; // … its x(t) = Re z shadow on a wall (Re against t)
  curveShadowY: boolean; // … its y(t) = Im z shadow on a wall (Im against t)
  numberStyle: 'point' | 'vector'; // plane mode: how complex numbers from the list are drawn
  /** The 2D modes (by mode key) where the curves of the list are switched off; shown elsewhere. */
  curvesOff: Record<string, boolean>;
  wCenterX: number; // z → w mode: centre and half-width of the w plane (the z plane uses centerX/Y, range)
  wCenterY: number;
  wRange: number;
  /** 2D views: a polar grid with r and θ readouts instead of the square one. */
  polar: boolean;
  /** 3D modes: orthographic (0) to perspective (1), see shared/plot3d/Projection.tsx. */
  perspective: number;
  /** 3D surfaces drawn half transparent (what is behind them shows through); off: opaque. */
  seeThrough: boolean;
  /** The built-in constants turned off (shared/constants.ts): their letters are names of the user's own. */
  constantsOff: string[];
};

// 'txy': (t, x(t), y(t)), the t axis runs across and the complex plane stands upright.
// 'xyt': (x(t), y(t), t), the complex plane is the floor and t goes up.
export type ParamOrder = 'txy' | 'xyt';

type State = {
  rows: Row[];
  settings: Settings;
  mode: ModeKey;
  focusId: string | null;
  viewNonce: number; // bump to reset the camera
  drawing: boolean; // Plane and z → w modes: dragging on the z plane draws a curve (not saved)
  setDrawing: (on: boolean) => void;
  /** Adds a curve line (before the blank line at the end) with its own t interval. */
  addCurve: (latex: string, tMin: number, tMax: number) => void;
  setLatex: (id: string, latex: string) => void;
  insertAfter: (id: string | null, latex?: string) => string;
  remove: (id: string) => void;
  /** Moves line `from` to where line `to` is (a drag in the list). */
  moveRow: (from: string, to: string) => void;
  toggleHidden: (id: string) => void;
  setColor: (id: string, color: string | null) => void;
  setBounds: (id: string, min: number, max: number) => void;
  setTRange: (id: string, tMin: number | null, tMax: number | null) => void;
  setSettings: (s: Partial<Settings>) => void;
  /** Vector mode: the colour scale the plot picked from the view (colorAuto), shown in the settings
   *  and the legend. Not saved. */
  autoColorMax: number;
  setAutoColorMax: (v: number) => void;
  /** Adds a line at the end of the list (before the blank one), without moving the focus. */
  addLine: (latex: string) => void;
  setMode: (m: ModeKey) => void;
  setFocus: (id: string | null) => void;
  resetView: () => void;
  clearAll: () => void;
};

const uid = () => Math.random().toString(36).slice(2, 10);
const row = (latex = ''): Row => ({ id: uid(), latex, hidden: false, min: -10, max: 10 });

// Keep exactly one empty row at the end, like a fresh line waiting for input.
function withTrailing(rows: Row[]): Row[] {
  const last = rows[rows.length - 1];
  return !last || last.latex.trim() ? [...rows, row()] : rows;
}

/** The 3D modes' look before the slider: a field of view of 36°. */
export const PERSPECTIVE_DEFAULT = perspectiveOf(36);

export const DEFAULT_SETTINGS: Settings = {
  range: 3, maxHeight: 6, resolution: 140, contours: false, grid: true, zoomHeight: true, colorAuto: true,
  arrowDensity: 24, arrowScale: false, polya: false, vectorStyle: 'arrows', centerX: 0, centerY: 0,
  tMin: 0, tMax: 2 * Math.PI, paramOrder: 'txy', curveShadow: true, curveShadowX: true, curveShadowY: true,
  numberStyle: 'point', curvesOff: {}, wCenterX: 0, wCenterY: 0, wRange: 3, constantsOff: [], polar: false, perspective: PERSPECTIVE_DEFAULT, seeThrough: false,
};

export const useStore = create<State>()(
  persist(
    (set) => ({
      rows: withTrailing([row('a=2i+3'), row('w=az^2')]),
      settings: DEFAULT_SETTINGS,
      autoColorMax: 1,
      setAutoColorMax: (v) => set((s) => (s.autoColorMax === v ? s : { autoColorMax: v })),
      mode: 'modarg',
      focusId: null,
      viewNonce: 0,
      drawing: false,
      setDrawing: (drawing) => set({ drawing }),
      addCurve: (latex, tMin, tMax) =>
        set((s) => {
          const rows = s.rows.filter((r, i) => i < s.rows.length - 1 || r.latex.trim());
          // A drawn curve gets the first free default name: C, C_1, C_2, …
          const taken = definedNames(rows.map((r) => r.latex));
          const names = curveNameSequence();
          let name = names.next().value as string;
          while (taken.has(name)) name = names.next().value as string;
          latex = latex.replace(/^z=/, `${name.replace(/_(\d+)$/, '_{$1}')}=`);
          return { rows: withTrailing([...rows, { ...row(latex), tMin, tMax }]) };
        }),

      setLatex: (id, latex) =>
        set((s) => ({ rows: withTrailing(s.rows.map((r) => (r.id === id ? { ...r, latex } : r))) })),
      insertAfter: (id, latex = '') => {
        const r = row(latex);
        set((s) => {
          const i = id ? s.rows.findIndex((x) => x.id === id) : s.rows.length - 1;
          const rows = [...s.rows];
          rows.splice(i + 1, 0, r);
          return { rows, focusId: r.id };
        });
        return r.id;
      },
      moveRow: (from, to) =>
        set((s) => {
          const i = s.rows.findIndex((r) => r.id === from), j = s.rows.findIndex((r) => r.id === to);
          if (i < 0 || j < 0 || i === j) return s;
          const rows = [...s.rows];
          rows.splice(j, 0, ...rows.splice(i, 1));
          return { rows: withTrailing(rows) };
        }),
      remove: (id) =>
        set((s) => {
          const i = s.rows.findIndex((x) => x.id === id);
          const rows = withTrailing(s.rows.filter((x) => x.id !== id));
          const prev = rows[Math.max(0, i - 1)];
          return { rows, focusId: prev ? prev.id : null };
        }),
      toggleHidden: (id) => set((s) => ({ rows: s.rows.map((r) => (r.id === id ? { ...r, hidden: !r.hidden } : r)) })),
      setColor: (id, color) => set((s) => ({ rows: s.rows.map((r) => (r.id === id ? { ...r, color } : r)) })),
      setBounds: (id, min, max) => set((s) => ({ rows: s.rows.map((r) => (r.id === id ? { ...r, min, max } : r)) })),
      setTRange: (id, tMin, tMax) => set((s) => ({ rows: s.rows.map((r) => (r.id === id ? { ...r, tMin, tMax } : r)) })),
      setSettings: (p) => set((s) => ({ settings: { ...s.settings, ...p } })),
      addLine: (latex) =>
        set((s) => ({ rows: withTrailing([...s.rows.filter((r, i) => i < s.rows.length - 1 || r.latex.trim()), row(latex)]) })),
      setMode: (mode) => set({ mode }),
      setFocus: (focusId) => set({ focusId }),
      // Home: default camera and default domain.
      resetView: () =>
        set((s) => ({
          viewNonce: s.viewNonce + 1,
          settings: {
            ...s.settings,
            range: DEFAULT_SETTINGS.range,
            maxHeight: DEFAULT_SETTINGS.maxHeight,
            centerX: 0,
            centerY: 0,
            wCenterX: 0,
            wCenterY: 0,
            wRange: DEFAULT_SETTINGS.wRange,
          },
        })),
      clearAll: () => {
        const r = row();
        set({ rows: [r], focusId: r.id });
      },
    }),
    {
      name: 'complex-grapher',
      // 1: probe lines are div(w)(p), the field and then the point (they were div(p)).
      version: 1,
      migrate: (persisted, from) => {
        const p = persisted as Partial<State>;
        if (from < 1 && p?.rows) p.rows = p.rows.map((r) => ({ ...r, latex: upgradeOpLatex(r.latex) }));
        return p as State;
      },
      partialize: (s) => ({ rows: s.rows, settings: s.settings, mode: s.mode }),
      merge: (persisted, current) => {
        const p = persisted as Partial<State>;
        // Probes dropped on the plane by an earlier version were kept in the settings: now they are lines.
        const { vectorOps: oldOps, ...settings } = (p?.settings ?? {}) as Partial<Settings> & { vectorOps?: { kind: 'div' | 'curl'; x: number; y: number }[] };
        const fmt = (t: number) => +t.toFixed(4);
        const im = (y: number) => (y === 1 ? '+i' : y === -1 ? '-i' : y === 0 ? '' : `${y < 0 ? '' : '+'}${y}i`);
        const opRows = (oldOps ?? []).map((o) => row(`\\left(\\nabla${o.kind === 'div' ? '\\cdot' : '\\times'} w\\right)\\left(${fmt(o.x)}${im(fmt(o.y))}\\right)`));
        // div and curl are written ∇· and ∇× now.
        const rows = (p?.rows ?? current.rows).map((r) => ({ ...r, latex: nablaWords(r.latex) }));
        return {
          ...current,
          ...p,
          settings: { ...DEFAULT_SETTINGS, ...settings },
          rows: withTrailing([...rows.filter((r, i) => i < rows.length - 1 || r.latex.trim()), ...opRows]),
        };
      },
    }
  )
);
