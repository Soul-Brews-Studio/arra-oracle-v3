import { locate, type Section } from '../../sections';

/**
 * One row of the sidebar: a page (`path`) or a group (`children`). The sidebar draws the SAME menu as the header,
 * the server's sections (sections.ts, GET /api/menu/nav): a section is a group, a tab is a row. The shape allows
 * deeper levels (a row with `children` is an indented submenu) for menus that grow them.
 */
export interface SidebarNode { key: string; label: string; path?: string; children?: SidebarNode[] }

/** Section label translation, injected so this file stays pure (the caller passes `labelOf('menu.section', ...)`). */
export type NodeLabel = (kind: 'section' | 'tab', text: string) => string;

export const tabKey = (sectionKey: string, index: number) => `${sectionKey}/${index}`;

/** The menu as sidebar nodes: every section with its tabs, in the server's order. */
export function sectionsToNodes(sections: Section[], label: NodeLabel): SidebarNode[] {
  return sections.map((s) => ({
    key: s.key,
    label: label('section', s.label),
    children: s.tabs.map((tab, i) => ({ key: tabKey(s.key, i), label: label('tab', tab.label), path: tab.path })),
  }));
}

/** The section key and row key the URL belongs to (the header's own most-specific match), or nulls. */
export function activeNode(sections: Section[], pathname: string, search: string): { group: string | null; row: string | null } {
  const here = locate(pathname, new URLSearchParams(search), sections);
  if (!here) return { group: null, row: null };
  return { group: here.section.key, row: tabKey(here.section.key, here.section.tabs.indexOf(here.tab)) };
}

/** Every page path in a node list, in order (rows with a path, at any depth). */
export function nodePaths(nodes: SidebarNode[]): string[] {
  return nodes.flatMap((n) => [...(n.path ? [n.path] : []), ...nodePaths(n.children ?? [])]);
}

/** True when `row` is this node or inside it. */
export function containsRow(node: SidebarNode, row: string | null): boolean {
  return !!row && (node.key === row || (node.children ?? []).some((c) => containsRow(c, row)));
}

/**
 * Where opening a group takes you (Matcho kit rule, PR #141, 2026-12-08; Nat for Studio 2026-12-09): its first page, the
 * first row with a path at any depth, so a nested group lands on its first child. null when you are already on a page of
 * this group (re-opening your own section never moves you) or when nothing in it has a path.
 */
export function groupLanding(node: SidebarNode, activeRow: string | null): string | null {
  if (containsRow(node, activeRow)) return null;
  return nodePaths([node])[0] ?? null;
}

/**
 * The one page of a group that holds exactly one page (Oracle mode's Feed, Search, Connect, Settings): the sidebar draws the
 * group as that single row, so "Feed > Feed" is one "Feed" (2026-12-21). null for a real group (two or more rows, or a nested one).
 */
export function onlyPage(node: SidebarNode): SidebarNode | null {
  const [only, ...rest] = node.children ?? [];
  return only && rest.length === 0 && only.path && !only.children?.length ? only : null;
}
