import type { ReactNode } from 'react';
import { useLocation } from 'react-router-dom';
import { labelOf, useT } from '../../i18n';
import { useSections } from '../SectionNav';
import { locate } from '../../sections';

/**
 * The top bar every page gets in sidebar mode (Paper S1-S9 / D1-D11): where you are (section / page, from the same menu the
 * sidebar draws) on the left, the app's actions on the right (Studio: search ⌘K, reload, light/dark). One bar for every page,
 * plugin pages included, so no page pins its own controls to a corner. Hidden below lg: the phone bar carries the actions there.
 */
export function TopBar({ actions }: { actions?: ReactNode }) {
  const t = useT();
  const sections = useSections();
  const { pathname, search } = useLocation();
  const here = locate(pathname, new URLSearchParams(search), sections);
  const crumbs = here ? [labelOf('menu.section', here.section.label, t), labelOf('menu.tab', here.tab.label, t)] : [];
  const shown = crumbs.length === 2 && crumbs[0] === crumbs[1] ? [crumbs[0]] : crumbs;
  return (
    <div className="sb-topbar" data-sb-topbar>
      <nav className="sb-crumbs" aria-label={t('sidebar.breadcrumb')}>
        {shown.map((c, i) => (
          <span key={`${i}-${c}`} className="sb-crumb" data-current={i === shown.length - 1 || undefined}>
            {i > 0 && <span aria-hidden="true" className="sb-crumb-sep">/</span>}
            {c}
          </span>
        ))}
      </nav>
      {actions && <div className="sb-actions">{actions}</div>}
    </div>
  );
}
