import type { ReactNode } from 'react';
import { AppSidebar, type AppSidebarProps } from '../AppSidebar';
import { AdvancedPageNote } from '../StudioMode/AdvancedPageNote';
import type { ChromeLayout } from './use-chrome-layout';

export interface AppShellProps {
  /** `header` draws `header` above the page, as before; `sidebar` draws the sidebar at the left with the page to its right. */
  layout: ChromeLayout;
  /** Today's header, rendered unchanged in `header` layout. */
  header: ReactNode;
  /** The sidebar's own parts (footer, brand name) for `sidebar` layout. */
  sidebar?: Omit<AppSidebarProps, 'children'>;
  /** No chrome at all (a sign-in page): the page alone, in either layout. */
  bare?: boolean;
  /** The page: title row and scene. */
  children: ReactNode;
}

/**
 * The one place the app's chrome is chosen. The header and the sidebar draw the SAME menu (sections.ts through
 * useSections), so switching the layout moves the menu and changes nothing else; plugin pages are `children` in both.
 */
export function AppShell({ layout, header, sidebar, bare = false, children }: AppShellProps) {
  // Oracle mode: a page its menu does not list opens with a note on top (AdvancedPageNote); the same note in both layouts
  if (layout === 'sidebar' && !bare) return <AppSidebar {...sidebar}><AdvancedPageNote />{children}</AppSidebar>;
  // same slot for the header whether it shows or not, so the page does not remount when the sign-in page comes and goes
  return <>{bare ? null : header}{bare ? null : <AdvancedPageNote />}{children}</>;
}
