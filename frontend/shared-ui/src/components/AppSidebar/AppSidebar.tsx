import { useEffect, useState, type ReactNode } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useT } from '../../i18n';
import { DndProvider } from './dnd';
import { moveTo } from './nav-moves';
import { PINS, dropPin, knownPins } from './nav-pins';
import { getNavState, setNavLayout } from './nav-store';
import { SidebarPanel } from './SidebarPanel';
import { useNavNodes } from './use-nav-nodes';

export interface AppSidebarProps {
  /** The page: title row and scene, drawn to the right of the sidebar. */
  children: ReactNode;
  /** Under the menu: host picker, backend chip, the app's extras. */
  footer?: ReactNode;
  brandLabel?: string;
}

const DRAWER_ID = 'arra-sidebar-drawer';

/**
 * The sidebar layout (Nat 2026-12-09): the same menu the header draws, down the left edge. From lg up it sits beside the
 * page and folds to an icon rail; below lg it is a daisyUI `drawer` opened from the Menu button. The page is `children`,
 * so a plugin page lands to its right without knowing. Structure and colours are in sidebar.css under `sb-*` classes and
 * `[data-sb]`: no bare utility a plugin sheet could override.
 */
export function AppSidebar({ children, footer, brandLabel = 'ARRA Oracle' }: AppSidebarProps) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const { pathname } = useLocation();
  useEffect(() => setOpen(false), [pathname]);
  const nodes = useNavNodes();
  // one drag scope for the whole shell: a sidebar row can land on the top-bar shortcuts (SidebarPins), which sit in the page
  const onDrop = (item: { id: string }, zone: string, index: number) => {
    const layout = getNavState().layout;
    setNavLayout(zone === PINS ? dropPin(layout, knownPins(nodes), item.id, index) : moveTo(nodes, layout, item.id, zone, index));
  };
  return (
    <DndProvider onDrop={onDrop}>
    <div className="drawer lg:drawer-open sb-shell" data-sb-shell>
      <input id={DRAWER_ID} type="checkbox" className="drawer-toggle" checked={open} onChange={(e) => setOpen(e.target.checked)} aria-label={t('sidebar.openMenu')} />
      <div className="drawer-content sb-content">
        <div className="sb-phonebar">
          <button type="button" className="btn btn-ghost btn-sm" aria-expanded={open} aria-controls={DRAWER_ID} onClick={() => setOpen(true)}>
            {t('header.menu')}
          </button>
          <Link to="/" className="sb-brand"><span aria-hidden="true" className="sb-mark">🔮</span><span>{brandLabel}</span></Link>
        </div>
        {children}
      </div>
      <div className="drawer-side sb-side">
        <label htmlFor={DRAWER_ID} className="drawer-overlay" aria-label={t('sidebar.close')} />
        <SidebarPanel footer={footer} brandLabel={brandLabel} onNavigate={() => setOpen(false)} />
      </div>
    </div>
    </DndProvider>
  );
}
