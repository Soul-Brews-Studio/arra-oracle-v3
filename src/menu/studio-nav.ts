/**
 * The Studio header's two-level menu (Nat 2026-11-25): sections in the top bar, and each section's pages as tabs in
 * the tray under it. This file holds the default and the rules; GET /api/menu/nav serves the saved menu if there is
 * one (src/menu/nav-store.ts), the header draws whatever it gets, and the MCP tools oracle_menu / oracle_menu_set
 * read and write the same thing. frontend/shared-ui/src/sections.ts keeps a copy of the default for when the server
 * cannot be reached; tests/build/studio-nav-default.test.ts fails if the two differ.
 *
 * A tab is active when the URL is its path or under it, or under one of `also`. A `?key=value` in the path must match
 * too. The root path `/` matches only itself. When several tabs match, the most specific wins: a matching query
 * first, then the longest path. No server imports, so the frontend copy can be checked against it.
 */

export interface NavTab { label: string; path: string; also?: string[] }
export interface NavSection { key: string; label: string; tabs: NavTab[] }

export const DEFAULT_NAV: NavSection[] = [
  { key: 'overview', label: 'Overview', tabs: [
    { label: 'Summary', path: '/' },
    { label: 'Activity', path: '/activity' },
    { label: 'Pulse', path: '/pulse' },
    { label: 'Status', path: '/status' },
    { label: 'Metrics', path: '/tools/metrics' },
  ] },
  { key: 'search', label: 'Search', tabs: [
    { label: 'Search', path: '/search', also: ['/doc'] },
    { label: 'Ask', path: '/ask' },
    { label: 'Vector', path: '/vector' },
    { label: 'Compare methods', path: '/playground' },
    { label: 'Compare models', path: '/compare', also: ['/vector/compare'] },
  ] },
  { key: 'memory', label: 'Memory', tabs: [
    { label: 'Map', path: '/map' },
    { label: 'Planets', path: '/map?view=planets', also: ['/planets'] },
    { label: 'Map 3D', path: '/map?view=map3d' },
    { label: 'Graph 3D', path: '/map?view=graph3d' },
    { label: 'Canvas', path: '/canvas' },
    { label: 'Tiers', path: '/memory' },
    { label: 'Learn', path: '/learn' },
    { label: 'Dig', path: '/oracle-dig', also: ['/dig'] },
  ] },
  { key: 'workspace', label: 'Workspace', tabs: [
    { label: 'Forum', path: '/forum' },
    { label: 'Fleet log', path: '/fleet-log' },
  ] },
  { key: 'history', label: 'History', tabs: [
    { label: 'Traces', path: '/traces' },
    { label: 'Sessions', path: '/sessions' },
    { label: 'Evolution', path: '/evolution' },
    { label: 'Superseded', path: '/superseded' },
    { label: 'Handoff', path: '/handoff' },
  ] },
  { key: 'hub', label: 'Hub', tabs: [{ label: 'Hub', path: '/hub' }] },
  { key: 'settings', label: 'Settings', tabs: [
    { label: 'Access', path: '/settings' },
    { label: 'Plugins', path: '/plugins' },
    { label: 'Menu editor', path: '/menu' },
    { label: 'MCP tools', path: '/tools/mcp' },
    { label: 'Tools config', path: '/tools/config' },
    { label: 'Storage', path: '/storage' },
    { label: 'Export', path: '/export' },
  ] },
];

export const NAV_LIMITS = { sections: 12, tabs: 20, label: 40, also: 10, path: 200 } as const;

const KEY = /^[a-z][a-z0-9-]{0,31}$/;

function label(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const text = value.trim();
  return text.length >= 1 && text.length <= NAV_LIMITS.label ? text : null;
}

/** A Studio page: starts with one `/` (not `//host`), no spaces. */
function isPagePath(value: unknown): value is string {
  return typeof value === 'string' && value.length <= NAV_LIMITS.path && /^\/(?!\/)\S*$/.test(value);
}

/** Checks a whole menu and returns it trimmed, or the first problem found, named by where it is. */
export function validateNav(input: unknown): { sections: NavSection[] } | { error: string } {
  if (!Array.isArray(input) || input.length === 0) return { error: 'sections must be a non-empty array' };
  if (input.length > NAV_LIMITS.sections) return { error: `at most ${NAV_LIMITS.sections} sections` };
  const keys = new Set<string>();
  const sections: NavSection[] = [];
  for (const [i, raw] of input.entries()) {
    const at = `sections[${i}]`;
    if (!raw || typeof raw !== 'object') return { error: `${at} must be an object` };
    const { key, label: rawLabel, tabs } = raw as Record<string, unknown>;
    if (typeof key !== 'string' || !KEY.test(key)) return { error: `${at}.key must be lowercase letters, digits or - (got ${JSON.stringify(key)})` };
    if (keys.has(key)) return { error: `${at}.key "${key}" is used twice` };
    keys.add(key);
    const sectionLabel = label(rawLabel);
    if (!sectionLabel) return { error: `${at}.label must be 1-${NAV_LIMITS.label} characters` };
    if (!Array.isArray(tabs) || tabs.length === 0 || tabs.length > NAV_LIMITS.tabs) return { error: `${at}.tabs must hold 1-${NAV_LIMITS.tabs} tabs` };
    const out: NavTab[] = [];
    for (const [j, tab] of tabs.entries()) {
      const tabAt = `${at}.tabs[${j}]`;
      if (!tab || typeof tab !== 'object') return { error: `${tabAt} must be an object` };
      const { label: rawTabLabel, path, also } = tab as Record<string, unknown>;
      const tabLabel = label(rawTabLabel);
      if (!tabLabel) return { error: `${tabAt}.label must be 1-${NAV_LIMITS.label} characters` };
      if (!isPagePath(path)) return { error: `${tabAt}.path must be a Studio page starting with / (got ${JSON.stringify(path)})` };
      if (also !== undefined && (!Array.isArray(also) || also.length > NAV_LIMITS.also || !also.every(isPagePath))) {
        return { error: `${tabAt}.also must be up to ${NAV_LIMITS.also} paths starting with /` };
      }
      out.push({ label: tabLabel, path, ...(Array.isArray(also) && also.length ? { also: [...also] as string[] } : {}) });
    }
    sections.push({ key, label: sectionLabel, tabs: out });
  }
  return { sections };
}

/** One line per section, for people and agents: `2. Search [search]: Search /search · Ask /ask · …`. */
export function describeNav(sections: NavSection[]): string {
  return sections
    .map((section, i) => `${i + 1}. ${section.label} [${section.key}]: ${section.tabs.map((tab) => `${tab.label} ${tab.path}`).join(' · ')}`)
    .join('\n');
}
