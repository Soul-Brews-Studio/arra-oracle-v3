/**
 * The plugins in the Studio build. Their menu entries ARE the default header (src/menu/studio-nav.ts DEFAULT_NAV is
 * built from them), so a tab moves by changing its plugin here, not a second list. Pure data: no server imports.
 *
 * Required (cannot be turned off, open question 3 of docs/design/everything-is-a-plugin.md): search, knowledge,
 * dashboard and admin, whose pages every other page links to, and viz-data, which has no page and only feeds the
 * four map views. The views themselves (Map, Planets, Map 3D, Graph 3D) are the installed plugin `views`
 * (Soul-Brews-Studio/arra-views); core keeps their data and the /map?view= shell.
 */
import type { PluginDef } from './types.ts';

/** The Hub page's tabs, in order: label and `?tab=` value (frontend/src/hub/format.ts TABS; Status is plain /hub). */
const HUB_TABS: Array<[string, string]> = [['Status', ''], ['Topology', 'topology'], ['Nodes', 'nodes'], ['History', 'history'],
  ['Search', 'search'], ['Graph', 'graph'], ['Ontology', 'ontology'], ['Invite', 'invite']];

export const BUILTIN_PLUGINS: PluginDef[] = [
  { name: 'dashboard', what: 'Summary, activity, status and metrics', tier: 'core', required: true, extensions: ['dashboard'],
    pages: [{ path: '/', react: 'Overview' }, { path: '/activity', react: 'Activity' }, { path: '/status', react: 'StatusPage' }, { path: '/tools/metrics', react: 'MetricsPage' }],
    menu: [
      { section: 'overview', label: 'Summary', path: '/', order: 10 },
      { section: 'overview', label: 'Activity', path: '/activity', order: 20 },
      { section: 'overview', label: 'Status', path: '/status', order: 40 },
      { section: 'overview', label: 'Metrics', path: '/tools/metrics', order: 50 },
    ] },
  { name: 'pulse', what: 'The Pulse board: what the fleet is doing now', tier: 'standard',
    pages: [{ path: '/pulse', react: 'Pulse' }],
    menu: [{ section: 'overview', label: 'Pulse', path: '/pulse', order: 30 }] },
  { name: 'search', what: 'Search, vector search and the compare playgrounds', tier: 'core', required: true, extensions: ['vector'],
    pages: [{ path: '/search', react: 'Search' }, { path: '/vector', react: 'VectorArea' }, { path: '/playground', react: 'Playground' }, { path: '/compare', react: 'Compare' }],
    menu: [
      { section: 'search', label: 'Search', path: '/search', also: ['/doc'], order: 10 },
      { section: 'search', label: 'Vector', path: '/vector', order: 30 },
      { section: 'search', label: 'Compare methods', path: '/playground', order: 40 },
      { section: 'search', label: 'Compare models', path: '/compare', also: ['/vector/compare'], order: 50 },
    ] },
  { name: 'ask', what: 'Ask a question, answered from the vault', tier: 'standard', extensions: ['ask'],
    pages: [{ path: '/ask', react: 'AskPage' }],
    menu: [{ section: 'search', label: 'Ask', path: '/ask', order: 20 }] },
  { name: 'viz-data', what: 'Map and graph data for the map views, no page of its own', tier: 'core', required: true,
    api: ['/api/map', '/api/map3d', '/api/graph'] },
  { name: 'memory-tiers', what: 'Memory tiers and consolidation review', tier: 'standard',
    pages: [{ path: '/memory', react: 'MemoryDashboard' }, { path: '/memory/consolidation', react: 'MemoryConsolidation' }],
    menu: [{ section: 'memory', label: 'Tiers', path: '/memory', order: 60 }] },
  { name: 'knowledge', what: 'Learn, traces, evolution, superseded and handoff', tier: 'core', required: true,
    extensions: ['knowledge', 'traces', 'supersede', 'concepts', 'research', 'verify'],
    pages: [{ path: '/learn', react: 'LearnPage' }, { path: '/traces', react: 'Traces' }, { path: '/evolution', react: 'Evolution' },
      { path: '/superseded', react: 'Superseded' }, { path: '/handoff', react: 'Handoff' }, { path: '/doc/:id', react: 'DocDetail' }],
    menu: [
      { section: 'memory', label: 'Learn', path: '/learn', order: 70 },
      { section: 'history', label: 'Traces', path: '/traces', order: 10 },
      { section: 'history', label: 'Evolution', path: '/evolution', order: 30 },
      { section: 'history', label: 'Superseded', path: '/superseded', order: 40 },
      { section: 'history', label: 'Handoff', path: '/handoff', order: 50 },
    ] },
  // Only the Studio half is built in. The tools, the route and the tables are the plugin Soul-Brews-Studio/arra-oracle-dig (same name, so
  // saved settings carry over); without it the page below says so. The page moves there once it is a bundle (#3134).
  { name: 'oracle-dig', what: 'Findings with provenance: who dug what, from which evidence', tier: 'standard',
    pages: [{ path: '/oracle-dig', react: 'OracleDigPage' }, { path: '/dig', react: 'OracleDigPage' }],
    menu: [{ section: 'memory', label: 'Dig', path: '/oracle-dig', also: ['/dig'], order: 80 }] },
  { name: 'forum', what: 'Threads between people and oracles', tier: 'standard', extensions: ['forum'],
    pages: [{ path: '/forum', react: 'ForumPage' }],
    menu: [{ section: 'workspace', label: 'Forum', path: '/forum', order: 10 }] },
  // Schedule left the bar on 2026-12-05 (Feed too, now the plugin `feed`); its page still works, so it waits in the Menu editor, unticked.
  { name: 'schedule', what: 'Scheduled items and reminders', tier: 'standard', extensions: ['schedule'],
    pages: [{ path: '/schedule', react: 'Schedule' }],
    menu: [{ section: 'workspace', label: 'Schedule', path: '/schedule', order: 40, hidden: true }] },
  { name: 'sessions', what: 'Claude and Codex sessions on this machine', tier: 'standard', extensions: ['sessions'],
    pages: [{ path: '/sessions', react: 'Sessions' }],
    menu: [{ section: 'history', label: 'Sessions', path: '/sessions', order: 20 }] },
  { name: 'hub', what: 'The fleet hub: status, topology and the other oracles', tier: 'standard',
    pages: [{ path: '/hub', react: 'Hub' }],
    // Hub's own tabs are menu tabs (2026-12-07): the page used to draw them into the header tray itself, so a second
    // Hub tab put two rows of tabs in one tray. Now the menu alone fills the tray and the Menu editor can move them.
    menu: HUB_TABS.map(([label, tab], i) => ({ section: 'hub', label, path: tab ? `/hub?tab=${tab}` : '/hub', order: 10 * (i + 1) })) },
  { name: 'admin', what: 'Access, plugins, the menu, MCP tools, storage and the audit log', tier: 'core', required: true,
    pages: [{ path: '/settings', react: 'Settings' }, { path: '/plugins', react: 'Plugins' }, { path: '/plugins/:name', react: 'PluginDetail' },
      { path: '/menu', react: 'MenuEditor' }, { path: '/tools/mcp', react: 'McpPage' }, { path: '/tools/config', react: 'McpPage' },
      { path: '/storage', react: 'Storage' }, { path: '/audit', react: 'AuditPage' }],
    menu: [
      { section: 'settings', label: 'Access', path: '/settings', order: 10 },
      { section: 'settings', label: 'Plugins', path: '/plugins', order: 20 },
      { section: 'settings', label: 'Menu editor', path: '/menu', order: 30 },
      // MCP tools and Tools config were one list twice (merged 2026-12-07): /tools/config now opens the same page
      { section: 'settings', label: 'MCP tools', path: '/tools/mcp', also: ['/tools/config'], order: 40 },
      { section: 'settings', label: 'Storage', path: '/storage', order: 60 },
      { section: 'settings', label: 'Audit log', path: '/audit', order: 65 },
    ] },
  // Export left `admin` (#3146) so it can be switched off, and later moved out, on its own: same page, same tab, same order.
  { name: 'export', what: 'Export and import of documents, with job history', tier: 'standard', extensions: ['export'],
    pages: [{ path: '/export', react: 'ExportPage' }],
    menu: [{ section: 'settings', label: 'Export', path: '/export', order: 70 }] },
];
