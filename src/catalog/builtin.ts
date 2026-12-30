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

export const BUILTIN_PLUGINS: PluginDef[] = [
  { name: 'dashboard', what: 'Summary, activity, status and metrics', tier: 'core', required: true, extensions: ['dashboard'],
    pages: [{ path: '/', react: 'Home' }, { path: '/system/summary', react: 'Overview' }, { path: '/activity', react: 'Activity' }, { path: '/status', react: 'StatusPage' }, { path: '/tools/metrics', react: 'MetricsPage' }],
    menu: [
      // Activity is the home (2026-12-21): search box, totals, then Activity at '/'; /activity still opens it. The old
      // Summary page is the first tab of System, with Status, Metrics, Storage and the Audit log.
      { section: 'overview', label: 'Activity', path: '/', also: ['/activity'], order: 10 },
      { section: 'system', label: 'Summary', path: '/system/summary', order: 10 },
      { section: 'system', label: 'Status', path: '/status', order: 40 },
      { section: 'system', label: 'Metrics', path: '/tools/metrics', order: 50 },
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
  { name: 'viz-data', what: 'Map and graph data for the map views, no page of its own', tier: 'core', required: true,
    api: ['/api/map', '/api/map3d', '/api/graph'] },
  // The server half of Memory: the learn, traces, supersede, concepts, research and verify routes and the MCP tools stay here
  // (required, so they never go away). Its three Studio pages are plugins of their own below (#3353): tiers, traces and
  // knowledge-feed. `/doc/:id` is the note page that Search and every other list link to, so it stays with the server half.
  { name: 'knowledge', what: 'Memory server half: learn, supersede, traces and research routes and tools', tier: 'core', required: true,
    extensions: ['knowledge', 'traces', 'supersede', 'concepts', 'research', 'verify'],
    pages: [{ path: '/doc/:id', react: 'DocDetail' }] },
  // The tier tabs ARE the Memory page (2026-12-08): one tab here, the tiers draw their own row in the tray. History
  // dissolved: Superseded and Evolution are the Superseded tab (/memory?tier=superseded), Handoff is the Handoff tier and
  // /learn is the New note panel. The old URLs redirect (frontend/src/App.tsx).
  // `legacy: 'knowledge'`: a switch saved for `knowledge` before the split still applies until this plugin has its own.
  { name: 'tiers', what: 'Memory tiers page: learnings, superseded notes and handoffs by tier', tier: 'standard', depends: ['knowledge'], legacy: 'knowledge',
    pages: [{ path: '/memory', react: 'MemoryTiers' }],
    menu: [{ section: 'memory', label: 'Tiers', path: '/memory', order: 70 }] },
  { name: 'traces', what: 'Traces page: discovery traces and their chains', tier: 'standard', depends: ['knowledge'], legacy: 'knowledge',
    pages: [{ path: '/traces', react: 'Traces' }],
    menu: [{ section: 'search', label: 'Traces', path: '/traces', order: 60 }] },
  // Named knowledge-feed, not feed: `feed` is the installed plugin Soul-Brews-Studio/arra-feed (src/catalog/moved.ts), and a
  // built-in of that name would merge with it. Feed (2026-12-21): the Knowledge Feed, newest notes first; also one of the few pages of Studio's Oracle mode.
  { name: 'knowledge-feed', what: 'Knowledge Feed page: newest notes first', tier: 'standard', depends: ['knowledge'], legacy: 'knowledge',
    pages: [{ path: '/feed', react: 'Feed' }],
    menu: [{ section: 'memory', label: 'Feed', path: '/feed', order: 65 }] },
  // The vault scanner (#3353, phase 4): every ψ vault on this machine, what each wrote itself against what the index took from
  // clones, and an Ingest of the picked ones. The server half is GET/POST /api/indexer/vaults*; it stays in core, only the page switches.
  { name: 'vault-scanner', what: 'ψ Vaults: review every vault, then ingest its own notes into a space', tier: 'standard', depends: ['knowledge'],
    pages: [{ path: '/vaults', react: 'Vaults' }],
    menu: [{ section: 'memory', label: 'ψ Vaults', path: '/vaults', order: 80 }] },
  // Only the Studio half is built in. The tools, the route and the tables are the plugin Soul-Brews-Studio/arra-oracle-dig (same name, so
  // saved settings carry over); without it the page below says so. The page moves there once it is a bundle (#3134).
  { name: 'oracle-dig', what: 'Findings with provenance: who dug what, from which evidence', tier: 'standard',
    pages: [{ path: '/oracle-dig', react: 'OracleDigPage' }, { path: '/dig', react: 'OracleDigPage' }],
    menu: [{ section: 'memory', label: 'Dig', path: '/oracle-dig', also: ['/dig'], order: 80 }] },
  { name: 'admin', what: 'Access, plugins, the menu, MCP tools, storage, the audit log and federation', tier: 'core', required: true,
    pages: [{ path: '/settings', react: 'Settings' }, { path: '/connect', react: 'Connect' }, { path: '/plugins', react: 'Plugins' }, { path: '/plugins/:name', react: 'PluginDetail' },
      { path: '/menu', react: 'MenuEditor' }, { path: '/settings/tiers', react: 'TierEditor' },
      { path: '/settings/content-types', react: 'ContentTypes' }, { path: '/settings/content-types/:key', react: 'ContentTypeEditor' }, { path: '/tools/mcp', react: 'McpPage' }, { path: '/tools/config', react: 'McpPage' },
      { path: '/storage', react: 'Storage' }, { path: '/audit', react: 'AuditPage' }, { path: '/federation', react: 'FederationPage' }],
    menu: [
      { section: 'settings', label: 'Access', path: '/settings', order: 10 },
      // Connect (2026-12-21): "Connect my AI", one MCP token per person; also a group of its own in Studio's Oracle mode.
      { section: 'settings', label: 'Connect', path: '/connect', order: 15 },
      // Federation (#3170 step 4): per paired oracle, the tiers shared with it (note counts) and its last /mcp calls.
      { section: 'settings', label: 'Federation', path: '/federation', order: 17 },
      { section: 'settings', label: 'Plugins', path: '/plugins', order: 20 },
      { section: 'settings', label: 'Menu editor', path: '/menu', order: 30 },
      { section: 'settings', label: 'Memory tiers', path: '/settings/tiers', order: 35 },
      { section: 'settings', label: 'Content types', path: '/settings/content-types', order: 37 },
      // MCP tools and Tools config were one list twice (merged 2026-12-07): /tools/config now opens the same page
      { section: 'settings', label: 'MCP tools', path: '/tools/mcp', also: ['/tools/config'], order: 40 },
      { section: 'system', label: 'Storage', path: '/storage', order: 60 },
      { section: 'system', label: 'Audit log', path: '/audit', order: 65 },
    ] },
];
