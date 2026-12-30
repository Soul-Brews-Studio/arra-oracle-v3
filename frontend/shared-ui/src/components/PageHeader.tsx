import type { ReactNode } from 'react';
import { SectionTabs, useCurrentTab, useSubnavSlot } from './SectionNav';
import { labelOf, useT } from '../i18n';
import { useChromeLayout } from './AppShell/use-chrome-layout';

interface PageHeaderProps {
  title: ReactNode;
  /** Wraps onto as many lines as it needs (a phone used to cut it with "…"); one line high even when empty. */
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
 * The one page title block: 32px title (26px on phones), the subtitle 8px under it (one line kept even when empty, and it
 * wraps instead of cutting with "…": /connect at 390px lost half its subtitle, 2026-12-21), then the section's page tabs
 * when there are any, then 32px before the content.
 *
 * Fixed on purpose (Nat 2026-11-30, grid review): the header used to size itself to its content, so the
 * tab row sat 32px higher on pages without a subtitle (Search, Indexer), lower under two-line subtitles
 * (Traces +28, Evolution +24) and under wrapped actions (Hub +16 desktop / +54 at 768px, Menu +78).
 * Measured with /opt/tmp/arra-3110/ux/grid.sh. data-page-title / data-page-tabs mark the rows for it.
 */
export function PageHeader({ title, subtitle, actions, className = '', sectionTabs = true, tabs }: PageHeaderProps) {
  // With the section header (Nat 2026-12-06) the tabs live in the header tray and the title is the tab's
  // label, so the page does not name itself twice. Detail pages under a tab keep their own title.
  const t = useT();
  const slot = useSubnavSlot();
  const tab = useCurrentTab();
  const shown = slot && tab ? labelOf('menu.tab', tab.label, t) : title;
  // Sidebar chrome (Nat 2026-12-21: "three menus on one page"): the sidebar already lists the section's pages, so the
  // inline row does not repeat them, and no empty row is left in its place either: it put 56px of nothing between the
  // subtitle and the first card (live on /connect, 2026-12-21). A page's own tabs still draw.
  const [chrome] = useChromeLayout();
  const inlineTabs = slot ? null : tabs ?? (sectionTabs && chrome !== 'sidebar' ? <SectionTabs /> : null);
  // With the section header there is no tab row under the title, so actions sit on the title row, right-aligned
  // (grid review 2026-12-07: a lone Reload on its own row pushed MCP tools / Tools config content 72px down).
  const actionsBeside = !inlineTabs && !!actions;
  return (
    <>
      <header className={`${inlineTabs ? 'mb-4' : 'mb-8'} flex min-w-0 items-start justify-between gap-6 ${className}`} data-page-title>
        <div className="min-w-0 flex-1">
          <h1 className="truncate text-[26px] md:text-[32px] leading-tight font-bold text-text-primary">{shown}</h1>
          <p className="mt-2 min-h-6 break-words text-base leading-6 text-text-secondary [&_*]:!inline [&_*]:!m-0 [&_*]:ml-2" data-page-subtitle>
            {subtitle ?? ' '}
          </p>
        </div>
        {actionsBeside && <div className="flex shrink-0 flex-wrap items-center justify-end gap-2 pt-1" data-page-actions>{actions}</div>}
      </header>
      {inlineTabs && (
        <div className="mb-8 flex min-h-10 flex-wrap items-center justify-between gap-x-6 gap-y-3" data-page-tabs>
          {inlineTabs}
          {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
        </div>
      )}
    </>
  );
}
