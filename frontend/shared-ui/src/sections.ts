/**
 * The one navigation model (Nat 2026-11-25, from a Codex UX review): seven sections in the top bar, and
 * each section's pages as one tab row in the header's tinted tray, right under the bar (moved there from
 * under the page title on 2026-12-06; see SectionNav.tsx). Paths are the combined app's (apps/all), where
 * studio sits at the root and the sibling apps at /forum, /schedule, /vector, /canvas, /indexer, /feed.
 * Filters (Feed type, Forum status, date ranges) are not tabs: they stay beside the list they filter.
 */

export interface SectionTab { label: string; path: string; match?: (pathname: string, search: URLSearchParams) => boolean }
export interface Section { key: string; label: string; tabs: SectionTab[] }

const under = (p: string) => (pathname: string) => pathname === p || pathname.startsWith(`${p}/`);
const memoryView = (view: string | null) => (pathname: string, search: URLSearchParams) =>
  (pathname === '/map' && (search.get('view') ?? 'map') === (view ?? 'map')) || (view === 'planets' && pathname === '/planets');

export const SECTIONS: Section[] = [
  { key: 'overview', label: 'Overview', tabs: [
    { label: 'Summary', path: '/', match: (p) => p === '/' },
    { label: 'Activity', path: '/activity' },
    { label: 'Pulse', path: '/pulse' },
    { label: 'Status', path: '/status' },
    { label: 'Metrics', path: '/tools/metrics' },
  ] },
  { key: 'search', label: 'Search', tabs: [
    { label: 'Search', path: '/search', match: (p) => under('/search')(p) || under('/doc')(p) },
    { label: 'Ask', path: '/ask' },
    { label: 'Vector', path: '/vector', match: (p) => under('/vector')(p) && !under('/vector/compare')(p) },
    { label: 'Compare methods', path: '/playground' },
    { label: 'Compare models', path: '/compare', match: (p) => under('/compare')(p) || under('/vector/compare')(p) },
  ] },
  // Feed and Schedule left the bar on 2026-12-05: in this build they only hopped to feed./schedule.buildwithoracle.com,
  // which do not resolve. Their routes stay (see pages/Feed.tsx) for the combined bundle.
  { key: 'memory', label: 'Memory', tabs: [
    { label: 'Map', path: '/map', match: memoryView(null) },
    { label: 'Planets', path: '/map?view=planets', match: memoryView('planets') },
    { label: 'Map 3D', path: '/map?view=map3d', match: memoryView('map3d') },
    { label: 'Graph 3D', path: '/map?view=graph3d', match: memoryView('graph3d') },
    { label: 'Canvas', path: '/canvas' },
    { label: 'Tiers', path: '/memory' },
    { label: 'Learn', path: '/learn' },
    { label: 'Dig', path: '/oracle-dig', match: (p) => under('/oracle-dig')(p) || under('/dig')(p) },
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
  // Indexer left on 2026-12-05: /indexer has no route here (blank page); the index lives at /vector/index.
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

export function tabMatches(tab: SectionTab, pathname: string, search: URLSearchParams): boolean {
  if (tab.match) return tab.match(pathname, search);
  return under(tab.path.split('?')[0])(pathname);
}

export function sectionFor(pathname: string, search: URLSearchParams = new URLSearchParams()): Section | null {
  return SECTIONS.find((s) => s.tabs.some((t) => tabMatches(t, pathname, search))) ?? null;
}
