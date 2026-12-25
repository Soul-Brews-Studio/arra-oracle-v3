import { useSyncExternalStore } from 'react';

/**
 * What Studio shows (Nat 2026-12-21: "can we have simple mode ui? looks same but toggle advance mode"). `oracle` is the
 * simple one: Search, Feed, Brain and Traces. `advanced` is the whole Studio. Same look in both; nothing is removed, only hidden.
 * Kept in this browser like the layout choice (use-chrome-layout.ts). A browser that never chose gets `oracle`.
 */
export type StudioMode = 'oracle' | 'advanced';

export const STUDIO_MODE_KEY = 'arra:studio-mode';

const read = (): StudioMode => {
  try { return globalThis.localStorage?.getItem(STUDIO_MODE_KEY) === 'advanced' ? 'advanced' : 'oracle'; } catch { return 'oracle'; }
};

let current: StudioMode = read();
const listeners = new Set<() => void>();

/** html[data-studio-mode="oracle|advanced"]: CSS and plugins can tell which mode is up. */
function apply(mode: StudioMode): void {
  if (typeof document !== 'undefined') document.documentElement.dataset.studioMode = mode;
}
apply(current);

export const getStudioMode = (): StudioMode => current;

export function setStudioMode(mode: StudioMode): void {
  try { globalThis.localStorage?.setItem(STUDIO_MODE_KEY, mode); } catch { /* storage off: the choice lasts for this page load */ }
  if (mode === current) return;
  current = mode;
  apply(mode);
  for (const listener of listeners) listener();
}

/** Re-read the saved choice (tests, and another tab's change). */
export function resetStudioMode(): void {
  current = read();
  apply(current);
  for (const listener of listeners) listener();
}

/** The mode in a component: `[mode, setMode]`. Every reader updates together. */
export function useStudioMode(): [StudioMode, (mode: StudioMode) => void] {
  const mode = useSyncExternalStore(
    (listener) => { listeners.add(listener); return () => { listeners.delete(listener); }; },
    getStudioMode,
    getStudioMode,
  );
  return [mode, setStudioMode];
}
