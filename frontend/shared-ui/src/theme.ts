import { useSyncExternalStore } from 'react';

/**
 * Light / dark (Nat 2026-12-09: "dark mode light mode humble on top right"). Dark is Studio's own theme and the default;
 * light is daisyUI 5's default light mapped onto Studio's tokens (frontend/src/index.css, daisy.css `arra-light`).
 * The choice is saved in localStorage `arra:theme` and shown as html[data-theme] = `arra` | `arra-light`, the names of the
 * two daisyUI themes, so daisyUI components and Studio's own tokens switch together. color-scheme follows, so scrollbars
 * and native form controls match the page.
 */
export type Theme = 'dark' | 'light';
export const THEME_KEY = 'arra:theme';
export const DAISY_THEME: Record<Theme, string> = { dark: 'arra', light: 'arra-light' };

const read = (): Theme => {
  try { return globalThis.localStorage?.getItem(THEME_KEY) === 'light' ? 'light' : 'dark'; } catch { return 'dark'; }
};

let current: Theme = read();
const listeners = new Set<() => void>();

function apply(theme: Theme): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  root.dataset.theme = DAISY_THEME[theme];
  if (root.style) root.style.colorScheme = theme;
}
apply(current);

export const getTheme = (): Theme => current;

export function setTheme(theme: Theme): void {
  if (theme === current) return;
  current = theme;
  try { globalThis.localStorage?.setItem(THEME_KEY, theme); } catch { /* storage off: lasts for this page load */ }
  apply(theme);
  for (const listener of listeners) listener();
}

export const toggleTheme = (): void => setTheme(current === 'dark' ? 'light' : 'dark');

/** Re-read the saved choice (tests, another tab). */
export function resetTheme(): void {
  current = read();
  apply(current);
  for (const listener of listeners) listener();
}

/** `[theme, setTheme]`; every reader updates together. */
export function useTheme(): [Theme, (theme: Theme) => void] {
  const theme = useSyncExternalStore(
    (listener) => { listeners.add(listener); return () => { listeners.delete(listener); }; },
    getTheme,
    () => 'dark' as const,
  );
  return [theme, setTheme];
}
