import { useReducer, type CSSProperties } from 'react';
import { useNavigate } from 'react-router-dom';
import { Chevron, SectionIcon } from './icons';
import { containsRow, groupLanding, nodePaths, onlyPage, type SidebarNode } from './nodes';
import { SidebarItem, SidebarSingle } from './SidebarItem';
import { sidebarReducer } from './sidebar-store';

interface ListProps {
  nodes: SidebarNode[];
  activeRow: string | null;
  depth: number;
  onNavigate?: () => void;
  /** Every nested group open too (the Menu editor page). */
  expandAll?: boolean;
}

/** Rows and nested groups. A nested group keeps its own open/closed state (several may be open, like the top level). */
export function SidebarList({ nodes, activeRow, depth, onNavigate, expandAll }: ListProps) {
  const [inner, dispatch] = useReducer(sidebarReducer, null, () => ({ collapsed: false, forced: null, open: nodes.filter((n) => containsRow(n, activeRow)).map((n) => n.key) }));
  return (
    <ul className="menu">
      {nodes.map((node) => node.children?.length
        ? (
          <SidebarGroup
            key={node.key}
            node={node}
            activeRow={activeRow}
            depth={depth}
            open={expandAll || inner.open.includes(node.key)}
            expandAll={expandAll}
            onToggle={() => dispatch({ type: 'toggle-group', key: node.key })}
            onNavigate={onNavigate}
          />
        )
        : <SidebarItem key={node.key} node={node} active={node.key === activeRow} depth={depth} onNavigate={onNavigate} />)}
    </ul>
  );
}

interface GroupProps {
  node: SidebarNode;
  activeRow: string | null;
  depth: number;
  open: boolean;
  onToggle: () => void;
  /** Top level only: the rail has no room for the submenu, so a click goes to the group's first page instead. */
  railGo?: boolean;
  /** Top level only: a drawn icon for the rail. */
  sectionKey?: string;
  onNavigate?: () => void;
  expandAll?: boolean;
}

const RAIL = '(min-width: 1024px)';

/**
 * A group head (button) and its submenu, which slides open and lands on the group's first page; a second click closes it.
 * A group of one page is that page's row instead (SidebarSingle).
 */
export function SidebarGroup({ node, activeRow, depth, open, onToggle, railGo, sectionKey, onNavigate, expandAll }: GroupProps) {
  const go = useNavigate();
  const here = containsRow(node, activeRow);
  const click = () => {
    const first = nodePaths([node])[0];
    // collapsed to the rail on a wide screen: no submenu is visible, so the icon goes to the group's first page
    if (railGo && first && typeof matchMedia === 'function' && matchMedia(RAIL).matches) { go(first); return; }
    // opening a group also shows its first page (closing only closes): the row lights, the page is there
    const land = open ? null : groupLanding(node, activeRow);
    onToggle();
    if (land) go(land);
  };
  const only = onlyPage(node);
  if (only) return <SidebarSingle group={node} page={only} active={only.key === activeRow} depth={depth} sectionKey={sectionKey} onNavigate={onNavigate} />;
  return (
    <li className="sb-group" data-open={open || undefined} data-here={here || undefined} data-sb-node={node.key}>
      <button
        type="button"
        className="sb-head tooltip tooltip-right"
        data-tip={node.label}
        aria-expanded={open}
        aria-controls={`sb-sub-${node.key}`}
        onClick={click}
        style={{ '--sb-depth': depth } as CSSProperties}
      >
        {sectionKey !== undefined && <span className="sb-icon"><SectionIcon sectionKey={sectionKey} label={node.label} /></span>}
        <span className="sb-label">{node.label}</span>
        <span className="sb-caret"><Chevron /></span>
      </button>
      <div id={`sb-sub-${node.key}`} className="sb-sub" data-open={open || undefined} inert={!open}>
        <div className="sb-sub-inner">
          <SidebarList nodes={node.children ?? []} activeRow={activeRow} depth={depth + 1} onNavigate={onNavigate} expandAll={expandAll} />
        </div>
      </div>
    </li>
  );
}
