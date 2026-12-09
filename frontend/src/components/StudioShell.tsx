import type { ReactNode } from 'react';
import { AppShell, BackendChip, HostPicker, ThemeToggle, useChromeLayout } from '@ui-oracle/shared-ui';
import { ping } from '../api/oracle';
import { Header, StudioExtras } from './Header';

/**
 * Studio's chrome: the header (default) or the sidebar, chosen in Settings (useChromeLayout, localStorage
 * `arra:chrome-layout`). Both draw the same menu; the sidebar carries what the header's top row carries
 * (host picker, backend chip, session stats, settings, sign out) in its footer.
 */
export function StudioShell({ bare = false, children }: { bare?: boolean; children: ReactNode }) {
  const [layout] = useChromeLayout();
  const footer = <><HostPicker /><BackendChip ping={ping} /><StudioExtras theme={false} /></>;
  // sidebar layout has no top bar on desktop: the light/dark toggle sits alone in the top-right corner of the page
  const page = layout === 'sidebar' && !bare
    ? <><div className="fixed right-3 top-2 z-30 max-lg:top-2 max-lg:right-2"><ThemeToggle /></div>{children}</>
    : children;
  return <AppShell layout={layout} bare={bare} header={<Header />} sidebar={{ footer }}>{page}</AppShell>;
}
