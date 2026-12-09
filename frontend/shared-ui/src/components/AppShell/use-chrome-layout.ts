import { useSyncExternalStore } from 'react';

/** Where the app's menu is drawn: the sidebar (the default since Nat 2026-12-09) or the header. */
export type ChromeLayout = 'header' | 'sidebar';

export const CHROME_KEY = 'arra:chrome-layout';
/** When this browser's choice was made (ms). A server choice newer than this wins (adoptServerLayout). */
export const CHROME_AT_KEY = 'arra:chrome-layout-at';

const store = (layout: ChromeLayout, at: number): void => {
  try {
    globalThis.localStorage?.setItem(CHROME_KEY, layout);
    globalThis.localStorage?.setItem(CHROME_AT_KEY, String(at));
  } catch { /* storage off: the choice lasts for this page load */ }
};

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

function show(layout: ChromeLayout): void {
  if (layout === current) return;
  current = layout;
  apply(layout);
  for (const listener of listeners) listener();
}

/** A pick made here (Settings): saved with the time, so it holds until the server is set again. */
export function setChromeLayout(layout: ChromeLayout): void {
  store(layout, Date.now());
  show(layout);
}

/**
 * The server's choice (GET /api/menu/layout; agents set it with oracle_menu_set { layout }). Newest wins: it is taken
 * when it was set after this browser's own pick, or when this browser never picked. `updatedAt` null = nothing set
 * on the server, so the browser's pick stands. Returns whether the server's choice was taken.
 */
export function adoptServerLayout(layout: unknown, updatedAt: unknown): boolean {
  if ((layout !== 'header' && layout !== 'sidebar') || typeof updatedAt !== 'number') return false;
  let pickedAt = 0;
  try { pickedAt = Number(globalThis.localStorage?.getItem(CHROME_AT_KEY)) || 0; } catch { /* no storage: never picked */ }
  if (updatedAt <= pickedAt) return false;
  store(layout, updatedAt);
  show(layout);
  return true;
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
