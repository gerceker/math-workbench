import { useEffect } from 'react';
import { create } from 'zustand';
import { persist } from 'zustand/middleware';

export type ThemeKey = 'light' | 'dark';

/** The storage key of the theme: shared by the main page and every tool. */
export const THEME_KEY = 'math-workbench:theme';

/** The saved theme; before Math Workbench, the complex grapher kept its own (carried over once). */
export function savedTheme(): ThemeKey {
  try {
    const own = JSON.parse(localStorage.getItem(THEME_KEY) ?? 'null')?.state?.theme;
    if (own === 'light' || own === 'dark') return own;
    const old = JSON.parse(localStorage.getItem('complex-grapher') ?? 'null')?.state?.theme;
    if (old === 'light' || old === 'dark') return old;
  } catch { /* storage unavailable or not JSON */ }
  return 'light';
}

type ThemeState = { theme: ThemeKey; toggleTheme: () => void };

export const useTheme = create<ThemeState>()(
  persist(
    (set) => ({
      theme: savedTheme(),
      toggleTheme: () => set((s) => ({ theme: s.theme === 'light' ? 'dark' : 'light' })),
    }),
    { name: THEME_KEY, partialize: (s) => ({ theme: s.theme }) },
  ),
);

/** Keeps <html data-theme> in step with the theme (the CSS colours follow it). */
export function useThemeAttribute() {
  const theme = useTheme((s) => s.theme);
  useEffect(() => { document.documentElement.dataset.theme = theme; }, [theme]);
}
