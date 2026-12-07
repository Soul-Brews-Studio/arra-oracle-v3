import type { ReactNode } from 'react';
import { SectionTabs, useCurrentTab, useSubnavSlot } from './SectionNav';

interface PageHeaderProps {
  title: ReactNode;
  /** One line. Longer text is cut with "…" (the full text is the tooltip when it is a string). */
  subtitle?: ReactNode;
  /** Right-aligned controls (refresh, filters, a status pill), on the tab row so they never move the title block. */
  actions?: ReactNode;
  className?: string;
  /** Show the section's page tabs under the title (default) when the app has no section header. */
  sectionTabs?: boolean;
  /**
   * A page's own tabs, drawn under the title only in apps WITHOUT the section header. With the header, the menu alone
   * fills the tray: Hub portaled its tabs into it until 2026-12-07, and a second Hub tab then gave one tray two
   * owners (one row, two underlines). Tabs a page needs in the header are menu entries (src/catalog/builtin.ts).
   */
  tabs?: ReactNode;
}

/**
 * The one page title block, the same size on every page: 32px title (26px on phones), ONE subtitle line
 * 8px under it (kept even when empty), then the section's page tabs, then 32px before the content.
 *
 * Fixed on purpose (Nat 2026-11-30, grid review): the header used to size itself to its content, so the
 * tab row sat 32px higher on pages without a subtitle (Search, Indexer), lower under two-line subtitles
 * (Traces +28, Evolution +24) and under wrapped actions (Hub +16 desktop / +54 at 768px, Menu +78).
 * Measured with /opt/tmp/arra-3110/ux/grid.sh. data-page-title / data-page-tabs mark the rows for it.
 */
export function PageHeader({ title, subtitle, actions, className = '', sectionTabs = true, tabs }: PageHeaderProps) {
  // With the section header (Nat 2026-12-06) the tabs live in the header tray and the title is the tab's
  // label, so the page does not name itself twice. Detail pages under a tab keep their own title.
  const slot = useSubnavSlot();
  const tab = useCurrentTab();
  const shown = slot && tab ? tab.label : title;
  const inlineTabs = slot ? null : tabs ?? (sectionTabs ? <SectionTabs /> : null);
  return (
    <>
      <header className={`${inlineTabs || actions ? 'mb-4' : 'mb-8'} min-w-0 ${className}`} data-page-title>
        <h1 className="truncate text-[26px] md:text-[32px] leading-tight font-bold text-text-primary">{shown}</h1>
        <p
          className="mt-2 h-6 truncate text-base leading-6 text-text-secondary [&_*]:!inline [&_*]:!m-0 [&_*]:ml-2"
          title={typeof subtitle === 'string' ? subtitle : undefined}
        >
          {subtitle ?? ' '}
        </p>
      </header>
      {(inlineTabs || actions) && (
        <div className="mb-8 flex min-h-10 flex-wrap items-center justify-between gap-x-6 gap-y-3" data-page-tabs>
          {inlineTabs ?? <span />}
          {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
        </div>
      )}
    </>
  );
}
