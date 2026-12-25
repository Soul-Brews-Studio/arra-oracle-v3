// ⌘K also searches the menu: every sidebar page, matched on its label, its section label and its path. With nothing typed it
// lists the whole menu, so ⌘K is a way to go to any page (Nat 2026-12-21: "cmd + k should can go to menu too").
import type { SidebarNode } from '@ui-oracle/shared-ui';

export interface PageMatch { section: string; label: string; path: string }

export function matchPages(nodes: SidebarNode[], query: string, limit = 6, all = 60): PageMatch[] {
  const q = query.trim().toLowerCase();
  if (!q) return nodes.flatMap((section) => (section.children ?? []).filter((row) => row.path).map((row) => ({ section: section.label, label: row.label, path: row.path! }))).slice(0, all);
  const out: PageMatch[] = [];
  for (const section of nodes) {
    for (const row of section.children ?? []) {
      if (!row.path) continue;
      const hay = [row.label, section.label, row.path].map((s) => s.toLowerCase());
      if (hay.some((h) => h.includes(q))) out.push({ section: section.label, label: row.label, path: row.path });
    }
  }
  // label hits first, then section/path hits; stable inside each
  const rank = (m: PageMatch) => (m.label.toLowerCase().includes(q) ? 0 : 1);
  return out.map((m, i) => ({ m, i })).sort((a, b) => rank(a.m) - rank(b.m) || a.i - b.i).map((x) => x.m).slice(0, limit);
}
