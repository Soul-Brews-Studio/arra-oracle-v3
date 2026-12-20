import { useSyncExternalStore } from 'react';
import { parseLayout, type NavLayout } from './nav-layout';

/**
 * The person's own sidebar arrangement (nav-layout.ts) and whether the sidebar is being arranged right now. A module store in
 * the sidebar-store style: the layout is saved in localStorage (`arra:nav-layout`, a bad or old value reads as none); `editing`
 * is never saved.
 */
export interface NavState { layout: NavLayout | null; editing: boolean }

export const LAYOUT_KEY = 'arra:nav-layout';

const storage = (): Storage | null => { try { return globalThis.localStorage ?? null; } catch { return null; } };

export const loadNavState = (): NavState => ({ layout: parseLayout(storage()?.getItem(LAYOUT_KEY)), editing: false });

let current: NavState = loadNavState();
const listeners = new Set<() => void>();
const emit = () => { for (const l of listeners) l(); };

export const getNavState = (): NavState => current;
export function subscribeNav(listener: () => void): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

/** Save a layout (null = back to the server order). */
export function setNavLayout(layout: NavLayout | null): void {
  current = { ...current, layout };
  const s = storage();
  try { if (layout) s?.setItem(LAYOUT_KEY, JSON.stringify(layout)); else s?.removeItem(LAYOUT_KEY); } catch { /* storage full or off: works for this page load */ }
  emit();
}

export function setNavEditing(editing: boolean): void {
  if (current.editing === editing) return;
  current = { ...current, editing };
  emit();
}

/** Re-read localStorage (tests, and a page load). Editing is never kept. */
export function resetNavState(): void {
  current = loadNavState();
  emit();
}

export function useNavState(): NavState {
  return useSyncExternalStore(subscribeNav, getNavState, getNavState);
}
