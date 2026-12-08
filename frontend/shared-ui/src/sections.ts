/**
 * The one navigation model (Nat 2026-11-25, from a Codex UX review): sections in the top bar, and each section's pages
 * as one tab row in the header's tinted tray, right under the bar (SectionNav.tsx). Paths are the combined app's
 * (apps/all), where studio sits at the root and the sibling apps at /forum, /vector, /canvas.
 * Filters (Feed type, Forum status, date ranges) are not tabs: they stay beside the list they filter.
 *
 * Since 2026-12-07 the menu is the server's (GET /api/menu/nav), and an agent can change it with the MCP tool
 * oracle_menu_set (Nat: "make mcp to config the menu"). DEFAULT_SECTIONS is the server's default
 * (src/menu/studio-nav.ts; tests/build/studio-nav-default.test.ts fails if the two differ): the header draws it until
 * the server answers, and whenever it cannot. Loading lives in sections-load.ts, so this file stays pure.
 *
 * A tab is active when the URL is its path or under it, or under one of `also`. A `?key=value` in the path must match
 * too, and `/` matches only itself. When several tabs match, the most specific wins: more matching query keys first,
 * then the longer path, then the earlier tab. So /vector/compare is Compare models, not Vector, and /map?view=planets
 * is Planets, not Map.
 */

export interface SectionTab { label: string; path: string; also?: string[] }
export interface Section { key: string; label: string; tabs: SectionTab[] }

// Feed and Schedule left the bar on 2026-12-05 (they only hopped to hosts that do not resolve); Indexer too (no route
// here; the index lives at /vector/index).
export const DEFAULT_SECTIONS: Section[] = [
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
  { key: 'hub', label: 'Hub', tabs: [
    { label: 'Status', path: '/hub' },
    { label: 'Topology', path: '/hub?tab=topology' },
    { label: 'Nodes', path: '/hub?tab=nodes' },
    { label: 'History', path: '/hub?tab=history' },
    { label: 'Search', path: '/hub?tab=search' },
    { label: 'Graph', path: '/hub?tab=graph' },
    { label: 'Ontology', path: '/hub?tab=ontology' },
    { label: 'Invite', path: '/hub?tab=invite' },
  ] },
  { key: 'settings', label: 'Settings', tabs: [
    { label: 'Access', path: '/settings' },
    { label: 'Plugins', path: '/plugins' },
    { label: 'Menu editor', path: '/menu' },
    { label: 'MCP tools', path: '/tools/mcp', also: ['/tools/config'] },
    { label: 'Storage', path: '/storage' },
    { label: 'Audit log', path: '/audit' },
    { label: 'Export', path: '/export' },
  ] },
];

type Score = [queryKeys: number, pathLength: number];

function scoreOne(candidate: string, pathname: string, search: URLSearchParams): Score | null {
  const [path, query = ''] = candidate.split('?');
  const inside = path === '/' ? pathname === '/' : pathname === path || pathname.startsWith(`${path}/`);
  if (!inside) return null;
  let keys = 0;
  for (const [key, value] of new URLSearchParams(query)) {
    if (search.get(key) !== value) return null;
    keys += 1;
  }
  return [keys, path.length];
}

const better = (a: Score, b: Score | null) => !b || a[0] > b[0] || (a[0] === b[0] && a[1] > b[1]);

/** How specifically `tab` matches the URL, or null when it does not match at all. */
export function tabScore(tab: SectionTab, pathname: string, search: URLSearchParams): Score | null {
  let best: Score | null = null;
  for (const candidate of [tab.path, ...(tab.also ?? [])]) {
    const score = scoreOne(candidate, pathname, search);
    if (score && better(score, best)) best = score;
  }
  return best;
}

export function tabMatches(tab: SectionTab, pathname: string, search: URLSearchParams): boolean {
  return tabScore(tab, pathname, search) !== null;
}

// The menu the header draws now: the default, then the server's (sections-load.ts), then whatever the editor saves.
let current: Section[] = DEFAULT_SECTIONS;
const listeners = new Set<() => void>();

export function getSections(): Section[] {
  return current;
}

export function setSections(next: Section[]): void {
  if (next === current) return;
  current = next;
  for (const listener of listeners) listener();
}

export function subscribeSections(listener: () => void): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

/** The one tab the URL belongs to, and its section: the most specific match across the whole menu. */
export function locate(pathname: string, search = new URLSearchParams(), sections = current): { section: Section; tab: SectionTab } | null {
  let found: { section: Section; tab: SectionTab } | null = null;
  let best: Score | null = null;
  for (const section of sections) {
    for (const tab of section.tabs) {
      const score = tabScore(tab, pathname, search);
      if (score && better(score, best)) { best = score; found = { section, tab }; }
    }
  }
  return found;
}

export function sectionFor(pathname: string, search = new URLSearchParams(), sections = current): Section | null {
  return locate(pathname, search, sections)?.section ?? null;
}

export function activeTab(pathname: string, search = new URLSearchParams(), sections = current): SectionTab | null {
  return locate(pathname, search, sections)?.tab ?? null;
}

const isPage = (value: unknown): value is string => typeof value === 'string' && value.startsWith('/') && !value.startsWith('//');

/** A menu as the server sends it, checked enough to draw: sections with key, label and tabs; tabs with label and path. */
export function asSections(value: unknown): Section[] | null {
  if (!Array.isArray(value) || value.length === 0) return null;
  const ok = value.every((s) => s && typeof s.key === 'string' && typeof s.label === 'string' && Array.isArray(s.tabs) && s.tabs.length > 0
    && s.tabs.every((t: SectionTab) => t && typeof t.label === 'string' && isPage(t.path)
      && (t.also === undefined || (Array.isArray(t.also) && t.also.every(isPage)))));
  return ok ? (value as Section[]) : null;
}
