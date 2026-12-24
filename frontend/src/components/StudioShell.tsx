import { useEffect, type ReactNode } from 'react';
import { AppShell, HostPicker, SidebarPins, ThemeToggle, adoptServerLayout, useChromeLayout } from '@ui-oracle/shared-ui';
import { API_BASE, ping } from '../api/oracle';
import { Header, StudioExtras } from './Header';
import { ModePill } from './ModePill';
import { ModeShortcut } from './mode-shortcut/ModeShortcut';

/** Takes the server's menu layout (GET /api/menu/layout, set by agents with oracle_menu_set { layout }) when it is newer than this browser's pick. */
function useServerLayout(): void {
  useEffect(() => {
    let live = true;
    const sync = () => {
      fetch(`${API_BASE}/menu/layout`)
        .then((res) => (res.ok ? res.json() : null))
        .then((state) => { if (live && state) adoptServerLayout(state.layout, state.updatedAt); })
        .catch(() => { /* server away: keep this browser's layout */ });
    };
    sync();
    window.addEventListener('focus', sync);
    return () => { live = false; window.removeEventListener('focus', sync); };
  }, []);
}

/**
 * Studio's chrome: the sidebar (default) or the header, chosen in Settings (useChromeLayout, localStorage
 * `arra:chrome-layout`) or by the server (useServerLayout; newest choice wins). Both draw the same menu; the sidebar
 * carries what the header's top row carries (host picker, backend chip, session stats, settings, sign out) in its footer.
 */
export function StudioShell({ bare = false, children }: { bare?: boolean; children: ReactNode }) {
  const [layout] = useChromeLayout();
  useServerLayout();
  const footer = <><HostPicker ping={ping} up /><StudioExtras theme={false} modePill={false} /></>;
  // sidebar layout has no top bar on desktop: the shortcuts (pinned pages, SidebarPins) and the light/dark toggle sit in the top-right corner
  const page = layout === 'sidebar' && !bare
    ? <><div className="fixed right-3 top-2 z-30 flex items-center gap-1 max-lg:top-2 max-lg:right-2"><SidebarPins /><ModePill /><ThemeToggle /></div>{children}</>
    : children;
  // ↑ ↑ ↓ ↓ anywhere flips Oracle ↔ Advanced with a burst (Nat 2026-12-21)
  return <AppShell layout={layout} bare={bare} header={<Header />} sidebar={{ footer }}><ModeShortcut />{page}</AppShell>;
}
