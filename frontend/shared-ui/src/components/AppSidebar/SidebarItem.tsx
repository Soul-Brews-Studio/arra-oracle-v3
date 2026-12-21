import { Link } from 'react-router-dom';
import type { CSSProperties } from 'react';
import { SectionIcon } from './icons';
import type { SidebarNode } from './nodes';

interface SidebarItemProps {
  node: SidebarNode;
  active: boolean;
  /** Nesting level: 0 sits under its group head, each level indents one step. */
  depth?: number;
  /** Closes the phone drawer after a tap. */
  onNavigate?: () => void;
}

/** One page row. Active = tinted background and accent text (no stripe); `sb-*` classes live in sidebar.css. */
export function SidebarItem({ node, active, depth = 0, onNavigate }: SidebarItemProps) {
  return (
    <li>
      <Link
        to={node.path ?? '/'}
        onClick={onNavigate}
        aria-current={active ? 'page' : undefined}
        data-active={active || undefined}
        className="sb-row"
        style={{ '--sb-depth': depth } as CSSProperties}
      >
        <span className="sb-label">{node.label}</span>
      </Link>
    </li>
  );
}

interface SingleProps { group: SidebarNode; page: SidebarNode; active: boolean; depth: number; sectionKey?: string; onNavigate?: () => void }

/**
 * A group of one page, drawn as one row where the group head would be: the group's icon and name, a link straight to the
 * page, no caret and no submenu repeating the same name (the sidebar showed "Feed > Feed"). The header already draws such a
 * section as one pill with no tab tray (SectionSubnav hides a tray of one tab).
 */
export function SidebarSingle({ group, page, active, depth, sectionKey, onNavigate }: SingleProps) {
  return (
    <li className="sb-group" data-here={active || undefined} data-sb-node={group.key} data-sb-single>
      <Link
        to={page.path ?? '/'}
        onClick={onNavigate}
        aria-current={active ? 'page' : undefined}
        data-active={active || undefined}
        className="sb-head tooltip tooltip-right"
        data-tip={group.label}
        style={{ '--sb-depth': depth } as CSSProperties}
      >
        {sectionKey !== undefined && <span className="sb-icon"><SectionIcon sectionKey={sectionKey} label={group.label} /></span>}
        <span className="sb-label">{group.label}</span>
      </Link>
    </li>
  );
}
