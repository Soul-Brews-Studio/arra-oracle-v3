import { resetNavState } from './nav-store';

/**
 * The sidebar's state: collapsed to the icon rail (the user's choice, kept in localStorage), the open groups (several at
 * once: opening one never closes another, Nat 2026-12-20, like the Matcho app-kit sidebar), and a
 * temporary `forced` fold a plugin asks for with host.chrome.sidebar(). A module store (like sections.ts) so the shell,
 * the Settings page and the plugin host read and write the same one. `sidebarReducer` is pure: the click handlers run it.
 */
/** `expandAll`: every group drawn open while a page asks for it (the Menu editor shows the whole menu it edits); never saved. */
export interface SidebarState { collapsed: boolean; open: string[]; forced: boolean | null; expandAll?: boolean }

export type SidebarAction =
  | { type: 'toggle-collapsed' }
  | { type: 'toggle-group'; key: string }   // opens it, or closes it if open; other groups stay as they are
  | { type: 'open-group'; key: string }     // the page you are on opens its own group (others stay open)
  | { type: 'force'; value: boolean | null }
  | { type: 'expand-all'; value: boolean };

export const COLLAPSED_KEY = 'arra:sidebar-collapsed';
export const OPEN_KEY = 'arra:sidebar-open';

/** What is drawn: a plugin's fold wins over the saved choice while the plugin's page is up. */
export const isCollapsed = (state: SidebarState): boolean => state.forced ?? state.collapsed;

export function sidebarReducer(state: SidebarState, action: SidebarAction): SidebarState {
  switch (action.type) {
    case 'toggle-collapsed': return { ...state, collapsed: !isCollapsed(state), forced: null };
    case 'toggle-group': return { ...state, open: state.open.includes(action.key) ? state.open.filter((k) => k !== action.key) : [...state.open, action.key] };
    case 'open-group': return state.open.includes(action.key) ? state : { ...state, open: [...state.open, action.key] };
    case 'force': return state.forced === action.value ? state : { ...state, forced: action.value };
    case 'expand-all': return !!state.expandAll === action.value ? state : { ...state, expandAll: action.value };
  }
}

/** Saved as a JSON list; an older single key (one-open-at-a-time days) reads as a list of one. */
export function parseOpen(raw: string | null | undefined): string[] {
  if (!raw) return [];
  try { const v = JSON.parse(raw); if (Array.isArray(v)) return v.filter((k): k is string => typeof k === 'string'); } catch { /* an old plain key */ }
  return [raw];
}

const storage = (): Storage | null => { try { return globalThis.localStorage ?? null; } catch { return null; } };

export function loadSidebarState(): SidebarState {
  const s = storage();
  return { collapsed: s?.getItem(COLLAPSED_KEY) === '1', open: parseOpen(s?.getItem(OPEN_KEY)), forced: null };
}

function persist(prev: SidebarState, next: SidebarState): void {
  const s = storage();
  if (!s) return;
  try {
    if (prev.collapsed !== next.collapsed) s.setItem(COLLAPSED_KEY, next.collapsed ? '1' : '0');
    if (prev.open !== next.open) { if (next.open.length) s.setItem(OPEN_KEY, JSON.stringify(next.open)); else s.removeItem(OPEN_KEY); }
  } catch { /* storage full or off: the state still works for this page load */ }
}

let current: SidebarState = loadSidebarState();
const listeners = new Set<() => void>();

export const getSidebarState = (): SidebarState => current;
export function subscribeSidebar(listener: () => void): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

/** html[data-sidebar="collapsed"] mirrors what is drawn, for CSS and tests outside React. */
function mirror(state: SidebarState): void {
  if (typeof document === 'undefined') return;
  if (isCollapsed(state)) document.documentElement.dataset.sidebar = 'collapsed';
  else delete document.documentElement.dataset.sidebar;
}

export function dispatchSidebar(action: SidebarAction): void {
  const next = sidebarReducer(current, action);
  if (next === current) return;
  persist(current, next);
  current = next;
  mirror(next);
  for (const listener of listeners) listener();
}

/** Re-read localStorage (tests, and another tab's change). */
export function resetSidebarState(): void {
  current = loadSidebarState();
  mirror(current);
  resetNavState();
  for (const listener of listeners) listener();
}

/** The plugin host's `chrome.sidebar`: a fold that is not saved, and that leaving the scene lifts (`'shown'`). */
export function setSidebarMode(mode: 'collapsed' | 'shown'): void {
  dispatchSidebar({ type: 'force', value: mode === 'collapsed' ? true : null });
}

/** A page that edits the menu shows all of it: every group open while it is up. Call with false when it leaves. */
export function setSidebarExpandAll(value: boolean): void {
  dispatchSidebar({ type: 'expand-all', value });
}
