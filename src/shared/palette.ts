// Colours for things drawn outside CSS (three.js scene, 2D canvas).
// The rest of the UI is themed with CSS variables in CSS ([data-theme]).
import type { ThemeKey } from './theme';

export type { ThemeKey };

export type ScenePalette = {
  bg: string;
  gridMinor: string;
  gridMajor: string;
  frame: string;
  axis: string;
  /** The axes of the 3D views: thick lines (Line2), so a lighter grey than the 2D axes. */
  axis3d: string;
  riser: string;
  marker: string;
  groundLight: string; // hemisphere light from below
  tick: string; // 2D canvas labels
  axisName: string;
};

export const SCENE: Record<ThemeKey, ScenePalette> = {
  light: {
    bg: '#ffffff',
    gridMinor: '#eef0f4',
    gridMajor: '#d6dae2',
    frame: '#d3d8e0',
    axis: '#4a5163',
    axis3d: '#7c8496',
    riser: '#b6bcc8',
    marker: '#1b1f2a',
    groundLight: '#8a90a0',
    tick: '#5f6878',
    axisName: '#b26f00',
  },
  dark: {
    bg: '#0b0e14',
    gridMinor: '#141925',
    gridMajor: '#222a3a',
    frame: '#1f2635',
    axis: '#6b7590',
    axis3d: '#8a93a9',
    riser: '#3a4256',
    marker: '#ffffff',
    groundLight: '#30364a',
    tick: '#8790a5',
    axisName: '#f2b34a',
  },
};

// Parametric curves get one colour each, in this order (readable on both backgrounds).
export const CURVE_COLORS: Record<ThemeKey, string[]> = {
  light: ['#e0581c', '#1f6fd1', '#1f9d55', '#a43fc2', '#d1980b', '#0f9a9a', '#d6336c'],
  dark: ['#ff8a4c', '#5aa8ff', '#47d27f', '#cf7dff', '#ffc845', '#3fd6d0', '#ff6b9b'],
};
