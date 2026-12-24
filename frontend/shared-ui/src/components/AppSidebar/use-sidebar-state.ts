import { useSyncExternalStore } from 'react';
import { dispatchSidebar, getSidebarState, isCollapsed, subscribeSidebar, type SidebarAction, type SidebarState } from './sidebar-store';

/** The sidebar's state in a component: `[state, dispatch, collapsed]`; `collapsed` is what is drawn (a plugin's fold included). */
export function useSidebarState(): [SidebarState, (action: SidebarAction) => void, boolean] {
  const state = useSyncExternalStore(subscribeSidebar, getSidebarState, getSidebarState);
  return [state, dispatchSidebar, isCollapsed(state)];
}
