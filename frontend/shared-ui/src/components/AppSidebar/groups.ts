import type { SidebarNode } from './nodes';

/**
 * Group titles above the sections (Paper S1/D1): "Main" for the work, "System" for running Studio itself. A section the
 * list does not name (a plugin's own) goes under Main, so a new section is never hidden. Server order is kept inside a group.
 */
export const SYSTEM_SECTIONS = new Set(['plugins', 'settings', 'hub', 'system']);

export type SidebarGroupName = 'main' | 'system';

export function groupNodes(nodes: SidebarNode[]): { group: SidebarGroupName; nodes: SidebarNode[] }[] {
  const main = nodes.filter((n) => !SYSTEM_SECTIONS.has(n.key));
  const system = nodes.filter((n) => SYSTEM_SECTIONS.has(n.key));
  return [
    ...(main.length ? [{ group: 'main' as const, nodes: main }] : []),
    ...(system.length ? [{ group: 'system' as const, nodes: system }] : []),
  ];
}
