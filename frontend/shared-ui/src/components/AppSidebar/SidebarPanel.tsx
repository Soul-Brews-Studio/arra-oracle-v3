import { useEffect, useMemo, type ReactNode } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { labelOf, useT } from '../../i18n';
import { useSections } from '../SectionNav';
import { SpaceSwitcher } from '../AppHeader/SpaceSwitcher';
import { useBackendVersion } from '../AppHeader/use-menu';
import { groupNodes } from './groups';
import { DndProvider } from './dnd';
import { ArrangeIcon, FoldIcon } from './icons';
import { arrange } from './nav-layout';
import { moveTo } from './nav-moves';
import { setNavEditing, setNavLayout, useNavState } from './nav-store';
import { activeNode, containsRow, sectionsToNodes } from './nodes';
import { SidebarEdit } from './SidebarEdit';
import { SidebarGroup } from './SidebarGroup';
import { useSidebarState } from './use-sidebar-state';

interface PanelProps {
  /** Under the menu: host picker, backend chip, the app's own extras. Hidden on the rail. */
  footer?: ReactNode;
  /** Name beside the brand mark. Default "ARRA Oracle". */
  brandLabel?: string;
  /** Closes the phone drawer after a tap on a page. */
  onNavigate?: () => void;
}

/** The sidebar itself: brand, space picker, the menu (sections as groups, pages as rows), footer, and the fold button. */
export function SidebarPanel({ footer, brandLabel = 'ARRA Oracle', onNavigate }: PanelProps) {
  const t = useT();
  const sections = useSections();
  const { pathname, search } = useLocation();
  const [state, dispatch, collapsed] = useSidebarState();
  const nodes = useMemo(() => sectionsToNodes(sections, (kind, text) => labelOf(kind === 'section' ? 'menu.section' : 'menu.tab', text, t)), [sections, t]);
  const { layout, editing } = useNavState();
  // the person's own order (nav-layout.ts) is what the sidebar draws; the header keeps the server's
  const arranged = useMemo(() => arrange(nodes, layout), [nodes, layout]);
  const { group: serverGroup, row } = activeNode(sections, pathname, search);
  // the group the page sits in NOW (a row may have been moved out of its own section)
  const group = arranged.find((g) => containsRow(g, row))?.key ?? serverGroup;
  // arranging needs room for labels: the rail is not drawn while editing
  const rail = collapsed && !editing;
  // The page you are on opens its own group (the header lights the same section).
  useEffect(() => { if (group) dispatch({ type: 'open-group', key: group }); }, [group, dispatch]);
  const arrangeLabel = editing ? t('sidebar.done') : t('sidebar.arrange');
  const fold = collapsed ? t('sidebar.expand') : t('sidebar.collapse');
  // the real CalVer the backend reports (the header's version chip reads the same), never a typed number
  const version = useBackendVersion();

  return (
    <aside className="sb-aside" data-sb data-collapsed={rail} data-editing={editing || undefined} aria-label={t('sidebar.label')}>
      <div className="sb-top">
        <Link to="/" className="sb-brand" onClick={onNavigate}>
          <span aria-hidden="true" className="sb-mark">🔮</span>
          <span className="sb-label sb-brand-text">
            <span>{brandLabel}</span>
            {version && <span className="sb-ver" data-sb-version>v{version.replace(/^v/, '')}</span>}
          </span>
        </Link>
        <button type="button" className="btn btn-ghost btn-sm btn-square sb-arrange sb-hide-rail" title={arrangeLabel} aria-label={arrangeLabel} aria-pressed={editing} data-sb-arrange onClick={() => setNavEditing(!editing)}>
          <ArrangeIcon />
        </button>
      </div>
      <div className="sb-space sb-hide-rail"><SpaceSwitcher /></div>
      <nav className="sb-nav" aria-label={t('sidebar.label')}>
        {editing ? (
          <DndProvider onDrop={(item, zone, index) => setNavLayout(moveTo(nodes, layout, item.id, zone, index))}>
            <SidebarEdit nodes={nodes} layout={layout} onChange={setNavLayout} />
            <div className="sb-editbar">
              <button type="button" className="btn btn-ghost btn-sm" disabled={!layout} onClick={() => setNavLayout(null)}>{t('sidebar.reset')}</button>
              <button type="button" className="btn btn-sm" onClick={() => setNavEditing(false)}>{t('sidebar.done')}</button>
            </div>
          </DndProvider>
        ) : (
        <ul className="menu">
          {groupNodes(arranged).flatMap(({ group: g, nodes: list }) => [
            <li key={`title-${g}`} className="sb-title sb-hide-rail" data-sb-title={g}>{g === 'main' ? t('sidebar.groupMain') : t('sidebar.groupSystem')}</li>,
            ...list.map((node) => (
            <SidebarGroup
              key={node.key}
              node={node}
              sectionKey={node.key}
              activeRow={row}
              depth={0}
              railGo={rail}
              open={!!state.expandAll || state.open.includes(node.key)}
              expandAll={state.expandAll}
              onToggle={() => dispatch({ type: 'toggle-group', key: node.key })}
              onNavigate={onNavigate}
            />
            )),
          ])}
        </ul>
        )}
      </nav>
      {footer && <div className="sb-foot sb-hide-rail">{footer}</div>}
      <div className="sb-fold">
        <button type="button" className="btn btn-ghost btn-sm btn-square tooltip tooltip-right" data-tip={fold} aria-label={fold} aria-pressed={collapsed} onClick={() => dispatch({ type: 'toggle-collapsed' })}>
          <FoldIcon collapsed={collapsed} />
        </button>
      </div>
    </aside>
  );
}
