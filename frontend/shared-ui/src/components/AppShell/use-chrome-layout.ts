import { useSyncExternalStore } from 'react';

/** Where the app's menu is drawn: the sidebar (the default since Nat 2026-12-09) or the header. */
export type ChromeLayout = 'header' | 'sidebar';

export const CHROME_KEY = 'arra:chrome-layout';

const read = (): ChromeLayout => {
  // default sidebar (Nat 2026-12-09: "default should sidebar"); a saved "header" choice is still honoured
  try { return globalThis.localStorage?.getItem(CHROME_KEY) === 'header' ? 'header' : 'sidebar'; } catch { return 'sidebar'; }
};

let current: ChromeLayout = read();
const listeners = new Set<() => void>();

/** html[data-chrome="header|sidebar"]: CSS and plugins can tell which chrome is up. */
function apply(layout: ChromeLayout): void {
  if (typeof document !== 'undefined') document.documentElement.dataset.chrome = layout;
}
apply(current);

export const getChromeLayout = (): ChromeLayout => current;

export function setChromeLayout(layout: ChromeLayout): void {
  if (layout === current) return;
  current = layout;
  try { globalThis.localStorage?.setItem(CHROME_KEY, layout); } catch { /* storage off: the choice lasts for this page load */ }
  apply(layout);
  for (const listener of listeners) listener();
}

/** Re-read the saved choice (tests, and another tab's change). */
export function resetChromeLayout(): void {
  current = read();
  apply(current);
  for (const listener of listeners) listener();
}

/** The chrome choice in a component: `[layout, setLayout]`. Every reader updates together; the choice is saved in localStorage. */
export function useChromeLayout(): [ChromeLayout, (layout: ChromeLayout) => void] {
  const layout = useSyncExternalStore(
    (listener) => { listeners.add(listener); return () => { listeners.delete(listener); }; },
    getChromeLayout,
    () => 'sidebar' as const,
  );
  return [layout, setChromeLayout];
}
