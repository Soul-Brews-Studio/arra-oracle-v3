import { useEffect, useState, type ReactNode } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useT } from '../../i18n';
import { SidebarPanel } from './SidebarPanel';
import { TopBar } from './TopBar';

export interface AppSidebarProps {
  /** The page: title row and scene, drawn to the right of the sidebar. */
  children: ReactNode;
  /** Under the menu: host picker, backend chip, the app's extras. */
  footer?: ReactNode;
  brandLabel?: string;
  /** Right end of the top bar (and of the phone bar): the app's page-wide actions, e.g. search, reload, light/dark. */
  actions?: ReactNode;
}

const DRAWER_ID = 'arra-sidebar-drawer';

/**
 * The sidebar layout (Nat 2026-12-09): the same menu the header draws, down the left edge. From lg up it sits beside the
 * page and folds to an icon rail; below lg it is a daisyUI `drawer` opened from the Menu button. The page is `children`,
 * so a plugin page lands to its right without knowing. Structure and colours are in sidebar.css under `sb-*` classes and
 * `[data-sb]`: no bare utility a plugin sheet could override.
 */
export function AppSidebar({ children, footer, brandLabel = 'ARRA Oracle', actions }: AppSidebarProps) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const { pathname } = useLocation();
  useEffect(() => setOpen(false), [pathname]);
  return (
    <div className="drawer lg:drawer-open sb-shell" data-sb-shell>
      <input id={DRAWER_ID} type="checkbox" className="drawer-toggle" checked={open} onChange={(e) => setOpen(e.target.checked)} aria-label={t('sidebar.openMenu')} />
      <div className="drawer-content sb-content">
        <div className="sb-phonebar">
          <button type="button" className="btn btn-ghost btn-sm" aria-expanded={open} aria-controls={DRAWER_ID} onClick={() => setOpen(true)}>
            {t('header.menu')}
          </button>
          <Link to="/" className="sb-brand"><span aria-hidden="true" className="sb-mark">🔮</span><span>{brandLabel}</span></Link>
          {actions && <div className="sb-actions sb-phone-actions">{actions}</div>}
        </div>
        <TopBar actions={actions} />
        {children}
      </div>
      <div className="drawer-side sb-side">
        <label htmlFor={DRAWER_ID} className="drawer-overlay" aria-label={t('sidebar.close')} />
        <SidebarPanel footer={footer} brandLabel={brandLabel} onNavigate={() => setOpen(false)} />
      </div>
    </div>
  );
}
