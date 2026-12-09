import type { ReactNode } from 'react';
import { AppShell, BackendChip, HostPicker, useChromeLayout } from '@ui-oracle/shared-ui';
import { ping } from '../api/oracle';
import { Header, StudioExtras } from './Header';

/**
 * Studio's chrome: the header (default) or the sidebar, chosen in Settings (useChromeLayout, localStorage
 * `arra:chrome-layout`). Both draw the same menu; the sidebar carries what the header's top row carries
 * (host picker, backend chip, session stats, settings, sign out) in its footer.
 */
export function StudioShell({ bare = false, children }: { bare?: boolean; children: ReactNode }) {
  const [layout] = useChromeLayout();
  const footer = <><HostPicker /><BackendChip ping={ping} /><StudioExtras /></>;
  return <AppShell layout={layout} bare={bare} header={<Header />} sidebar={{ footer }}>{children}</AppShell>;
}
