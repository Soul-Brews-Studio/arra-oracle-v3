/**
 * Oracle mode's menu (Nat 2026-12-21). ONE filter over the one menu: useSections() applies it, so the sidebar and the header
 * (and everything else that reads useSections) draw the same thing. It picks pages out of the full menu by their path and groups
 * them as Feed, Search, Memory (Brain, Traces), Connect, Settings; every other group and page is hidden, not removed (`advanced` returns the
 * menu untouched). A page that is not on the server's menu (a plugin switched off) is simply not drawn.
 */
import type { Section, SectionTab } from './sections';
import type { StudioMode } from './components/AppShell/use-studio-mode';

const ORACLE_MENU: Array<{ key: string; label: string; paths: string[] }> = [
  // Feed first, then Search (Nat 2026-12-22); the Feed page carries a search box on top
  { key: 'feed', label: 'Feed', paths: ['/feed'] },
  { key: 'search', label: 'Search', paths: ['/search'] },
  // Brain is the brain-view plugin's tab: /map?view=brain today, /brain in older menus
  { key: 'memory', label: 'Memory', paths: ['/map?view=brain', '/brain', '/traces'] },
  // Connect my AI (2026-12-21): one MCP token per person, one click
  { key: 'connect', label: 'Connect', paths: ['/connect'] },
  // Settings stays reachable in Oracle mode (Nat 2026-12-21: "Simple should still have Settings; only the outer menu is simple")
  { key: 'settings', label: 'Settings', paths: ['/settings'] },
];

export function sectionsForMode(sections: Section[], mode: StudioMode): Section[] {
  if (mode === 'advanced') return sections;
  const tabs: SectionTab[] = sections.flatMap((section) => section.tabs);
  return ORACLE_MENU.flatMap(({ key, label, paths }) => {
    const found = paths.flatMap((path) => tabs.filter((tab) => tab.path === path));
    return found.length ? [{ key, label, tabs: found }] : [];
  });
}
