import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { perspectiveOf } from '../../shared/plot3d/fov';
import { nablaWords } from '../../shared/latex';
import { hatUnits } from './math/units';

// The vector field tool's state: its expression list and view settings, saved in the browser
// under its own key.

/** tMin / tMax: a curve's own parameter interval; null or absent = the default (settings.tMin / tMax). */
export type Row = { id: string; latex: string; hidden: boolean; tMin?: number | null; tMax?: number | null; extend3d?: boolean };

export type Settings = {
  view: '2d' | '3d';
  /** 2D: arrows on a lattice, streamlines, or particles flowing along the field. */
  style2d: 'arrows' | 'streams' | 'flow';
  /** 3D: arrows filling the box, or particles flowing through it. */
  style3d: 'arrows' | 'flow';
  /** Arrow length grows with |F| (otherwise all arrows have the same length). */
  scaled: boolean;
  /** 2D: arrows per side of the view; 3D: arrows per edge of the box. */
  density2d: number;
  density3d: number;
  /** 2D view: centre and half-width (of the shorter side). */
  centerX: number;
  centerY: number;
  range: number;
  grid: boolean;
  /** 2D views: a polar grid with r and θ readouts instead of the square one. */
  polar: boolean;
  /** 3D: the box is centre3d ± range3d on each axis. */
  range3d: number;
  center3d: [number, number, number];
  /** 2D view of a 3D field: the plane z = zSlice. */
  zSlice: number;
  /** Constant vectors (a = (1, 2)): arrows from the origin, or points at their tips. */
  vectorStyle: 'arrow' | 'point';
  /** The parameter interval of a curve that has none of its own. */
  tMin: number;
  tMax: number;
  /** The built-in constants turned off (shared/constants.ts): their letters are names of the user's own. */
  constantsOff: string[];
  /** The colour scale of |F|: picked from what is in view (and so changing with zoom), or fixed at colorMax. */
  colorAuto: boolean;
  colorMax: number;
  /** 3D: orthographic (0) to perspective (1), see shared/plot3d/Projection.tsx. */
  perspective: number;
};

/** The 3D view's look before the slider: a field of view of 38°. */
export const PERSPECTIVE_DEFAULT = perspectiveOf(38);

export const DEFAULT_SETTINGS: Settings = {
  view: '2d', style2d: 'arrows', style3d: 'arrows', scaled: false, density2d: 22, density3d: 7,
  centerX: 0, centerY: 0, range: 4, grid: true, range3d: 3, center3d: [0, 0, 0], zSlice: 0, vectorStyle: 'arrow', tMin: 0, tMax: 2 * Math.PI, constantsOff: [],
  colorAuto: true, colorMax: 1, polar: false, perspective: PERSPECTIVE_DEFAULT,
};

type State = {
  rows: Row[];
  focusId: string | null;
  settings: Settings;
  /** The colour scale the plot picked from the view (colorAuto), shown in the settings. Not saved. */
  autoColorMax: number;
  setAutoColorMax: (v: number) => void;
  setLatex: (id: string, latex: string) => void;
  insertAfter: (id: string | null, latex?: string) => string;
  remove: (id: string) => void;
  /** Adds a line at the end of the list (before the blank one), without moving the focus. */
  addLine: (latex: string) => void;
  /** Adds a drawn curve, with its interval of t (kept as the default when it is the default). */
  addCurve: (latex: string, tMin: number, tMax: number) => void;
  /** 2D view: a drag on the plane draws a curve (see Plot2D). Not saved. */
  drawing: boolean;
  setDrawing: (on: boolean) => void;
  /** Moves line `from` to where line `to` is (a drag in the list). */
  moveRow: (from: string, to: string) => void;
  toggleHidden: (id: string) => void;
  setTRange: (id: string, tMin: number | null, tMax: number | null) => void;
  /** A graph y = f(x) in 3D: a wall along z (on) or a curve on the plane z = 0 (off). */
  setExtend3d: (id: string, on: boolean) => void;
  setFocus: (id: string | null) => void;
  setSettings: (s: Partial<Settings>) => void;
  resetView: () => void;
  clearAll: () => void;
};

const uid = () => Math.random().toString(36).slice(2, 10);
const row = (latex = ''): Row => ({ id: uid(), latex, hidden: false });

// Keep exactly one empty row at the end, a fresh line waiting for input.
function withTrailing(rows: Row[]): Row[] {
  const last = rows[rows.length - 1];
  return !last || last.latex.trim() ? [...rows, row()] : rows;
}

export const useStore = create<State>()(
  persist(
    (set) => ({
      rows: withTrailing([row('F\\left(x,y\\right)=\\left(\\sin y,\\sin x\\right)')]),
      focusId: null,
      settings: DEFAULT_SETTINGS,
      autoColorMax: 1,
      setAutoColorMax: (v) => set((s) => (s.autoColorMax === v ? s : { autoColorMax: v })),
      setLatex: (id, latex) => set((s) => ({ rows: withTrailing(s.rows.map((r) => (r.id === id ? { ...r, latex } : r))) })),
      addLine: (latex) =>
        set((s) => ({ rows: withTrailing([...s.rows.filter((r, i) => i < s.rows.length - 1 || r.latex.trim()), row(latex)]) })),
      addCurve: (latex, tMin, tMax) =>
        set((s) => {
          const own = tMin !== s.settings.tMin || tMax !== s.settings.tMax;
          const r = { ...row(latex), ...(own ? { tMin, tMax } : {}) };
          return { rows: withTrailing([...s.rows.filter((x, i) => i < s.rows.length - 1 || x.latex.trim()), r]) };
        }),
      drawing: false,
      setDrawing: (drawing) => set({ drawing }),
      insertAfter: (id, latex = '') => {
        const r = row(latex);
        set((s) => {
          const i = id ? s.rows.findIndex((x) => x.id === id) : s.rows.length - 1;
          const rows = [...s.rows];
          rows.splice(i + 1, 0, r);
          return { rows: withTrailing(rows), focusId: r.id };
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
      setTRange: (id, tMin, tMax) => set((s) => ({ rows: s.rows.map((r) => (r.id === id ? { ...r, tMin, tMax } : r)) })),
      setExtend3d: (id, on) => set((s) => ({ rows: s.rows.map((r) => (r.id === id ? { ...r, extend3d: on } : r)) })),
      setFocus: (focusId) => set({ focusId }),
      setSettings: (p) => set((s) => ({ settings: { ...s.settings, ...p } })),
      resetView: () => set((s) => ({
        settings: { ...s.settings, centerX: 0, centerY: 0, range: DEFAULT_SETTINGS.range, range3d: DEFAULT_SETTINGS.range3d, center3d: [0, 0, 0] },
      })),
      clearAll: () => {
        const r = row();
        set({ rows: [r], focusId: r.id });
      },
    }),
    {
      name: 'math-workbench:vector',
      partialize: (s) => ({ rows: s.rows, settings: s.settings }),
      merge: (persisted, current) => {
        const p = persisted as Partial<State> | undefined;
        return {
          ...current,
          ...p,
          settings: { ...DEFAULT_SETTINGS, ...p?.settings },
          // Unit vectors as this version writes them (î with a dotless ı under the hat), and div, curl as ∇·, ∇×.
          rows: withTrailing((p?.rows ?? current.rows).map((r) => ({ ...r, latex: nablaWords(hatUnits(r.latex)) }))),
        };
      },
    },
  ),
);
