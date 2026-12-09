/**
 * The sidebar's state: collapsed to the icon rail (the user's choice, kept in localStorage), the one open group, and a
 * temporary `forced` fold a plugin asks for with host.chrome.sidebar(). A module store (like sections.ts) so the shell,
 * the Settings page and the plugin host read and write the same one. `sidebarReducer` is pure: the click handlers run it.
 */
export interface SidebarState { collapsed: boolean; open: string | null; forced: boolean | null }

export type SidebarAction =
  | { type: 'toggle-collapsed' }
  | { type: 'toggle-group'; key: string }   // a second click on the open group closes it
  | { type: 'open-group'; key: string }     // the page you are on opens its own group
  | { type: 'force'; value: boolean | null };

export const COLLAPSED_KEY = 'arra:sidebar-collapsed';
export const OPEN_KEY = 'arra:sidebar-open';

/** What is drawn: a plugin's fold wins over the saved choice while the plugin's page is up. */
export const isCollapsed = (state: SidebarState): boolean => state.forced ?? state.collapsed;

export function sidebarReducer(state: SidebarState, action: SidebarAction): SidebarState {
  switch (action.type) {
    case 'toggle-collapsed': return { ...state, collapsed: !isCollapsed(state), forced: null };
    case 'toggle-group': return { ...state, open: state.open === action.key ? null : action.key };
    case 'open-group': return state.open === action.key ? state : { ...state, open: action.key };
    case 'force': return state.forced === action.value ? state : { ...state, forced: action.value };
  }
}

const storage = (): Storage | null => { try { return globalThis.localStorage ?? null; } catch { return null; } };

export function loadSidebarState(): SidebarState {
  const s = storage();
  return { collapsed: s?.getItem(COLLAPSED_KEY) === '1', open: s?.getItem(OPEN_KEY) || null, forced: null };
}

function persist(prev: SidebarState, next: SidebarState): void {
  const s = storage();
  if (!s) return;
  try {
    if (prev.collapsed !== next.collapsed) s.setItem(COLLAPSED_KEY, next.collapsed ? '1' : '0');
    if (prev.open !== next.open) { if (next.open) s.setItem(OPEN_KEY, next.open); else s.removeItem(OPEN_KEY); }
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
  for (const listener of listeners) listener();
}

/** The plugin host's `chrome.sidebar`: a fold that is not saved, and that leaving the scene lifts (`'shown'`). */
export function setSidebarMode(mode: 'collapsed' | 'shown'): void {
  dispatchSidebar({ type: 'force', value: mode === 'collapsed' ? true : null });
}
