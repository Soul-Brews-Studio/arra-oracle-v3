import { Link } from 'react-router-dom';
import type { CSSProperties } from 'react';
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
