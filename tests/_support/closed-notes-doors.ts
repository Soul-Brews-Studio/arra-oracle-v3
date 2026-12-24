// Every GET route that can show a note, a file name or a number of them: tests/http/whole-server/closed-notes-over-http-and-mcp.test.ts
// asks each one about notes that are closed. tests/build/every-route-is-swept.test.ts fails when a new GET route is neither here nor in
// SHOWS_NONE with its reason.
/** The same doors with a parameter that another reader answers. */
const WITH = ['/api/list?limit=100&space=self', '/api/list?limit=100&space=self&group=false', '/api/list?limit=100&group=false', '/api/list?limit=100&asOf=4102444800000', '/api/list?limit=100&space=self&asOf=4102444800000',
  '/api/search?q=WORD&mode=fts&space=self', '/api/search?q=WORD&mode=fts&tag=lantern', '/api/search?q=WORD&mode=fts&asOf=4102444800000', '/api/search?q=WORD&mode=fts&sort=newest', '/api/search?q=WORD&mode=fts&tier=all',
  '/api/tiers/learning/docs?q=WORD', '/api/tiers/learning/docs?sort=title', '/api/tiers/learning/docs?q=WORD&sort=relevance'];
export const LISTS = [...WITH, '/api/search?q=WORD&mode=fts', '/api/search?q=WORD&mode=hybrid', '/api/search?q=WORD&mode=vector', '/api/search?q=WORD&mode=fts&tier=learning', '/api/search?q=WORD&mode=fts&type=learning', '/api/arra/search?q=WORD',
  '/api/list?limit=100', '/api/learn?limit=100', '/api/reflect', '/api/stats', '/api/concepts', '/api/graph', '/api/arra/graph', '/api/arra/ontology', '/api/arra/topology', '/api/arra/spaces', '/api/arra/status', '/api/arra/history', '/api/map', '/api/map3d',
  '/api/vector/documents', '/api/vector/entities/search?q=WORD', '/api/vector/search?q=WORD', '/api/vector/fanout?q=WORD', '/api/vector/export?format=json', '/api/vector/stats', '/api/supersede', '/api/verify', '/api/logs', '/api/audit', '/api/health', '/api/health/deep', '/api/metrics',
  '/api/dashboard', '/api/dashboard/activity', '/api/dashboard/growth', '/api/dashboard/summary', '/api/context?q=WORD', '/api/inbox', '/api/traces', '/api/tiers', '/api/tiers/learning/docs', '/api/tiers/usage', '/api/tiers/counts', '/api/tenants', '/api/tenants/default',
  '/api/oracles', '/api/oracles/profiles', '/api/oracles/thor', '/api/capture', '/api/send', '/api/session/stats', '/api/menu/search?q=WORD', '/api/indexer/progress'];
export const BY_ID = ['/api/doc/ID', '/api/learn/ID', '/api/read?id=ID', '/api/arra/read?id=ID', '/api/similar?id=ID', '/api/documents/ID/provenance', '/api/supersede/chain/ID', '/api/compare?q=zircon&id=ID'];
export const BY_FILE = ['/api/file?path=FILE', '/api/read?file=FILE', '/api/supersede/chain/FILE', '/api/context?file=FILE'];
export const OF_TRACE = ['/api/traces/ID', '/api/traces/ID/chain', '/api/traces/ID/doc-ids', '/api/traces/ID/linked-chain'];

/** GET routes with no note in the answer. */
export const SHOWS_NONE: Record<string, string[]> = {
  'settings and state of the server, its plugins, menus and models': ['/api/auth/passkey/setup-code', '/api/auth/passkeys', '/api/auth/status', '/api/connect/me', '/api/connect/members', '/api/content-types', '/api/content-types/:key', '/api/indexer/config',
    '/api/mcp/tools', '/api/menu', '/api/menu/custom', '/api/menu/items', '/api/menu/layout', '/api/menu/nav', '/api/menu/source', '/api/menu/source/official', '/api/menu/tree', '/api/ping', '/api/plugins', '/api/plugins/:name', '/api/plugins/:name/i18n/:locale',
    '/api/plugins/:name/ui/:file', '/api/plugins/available', '/api/plugins/catalog', '/api/plugins/indexes', '/api/plugins/sdk', '/api/settings/', '/api/settings/system', '/api/settings/tools', '/api/vector/config', '/api/vector/embedders', '/api/vector/export/formats',
    '/api/vector/export/progress', '/api/vector/fanout/cache', '/api/vector/health', '/api/vector/index/models', '/api/vector/index/status', '/api/vector/models', '/api/vector/providers', '/api/vector/status', '/instructions'],
  'the page of the API, its script and styles': ['/api/docs', '/api/docs/:file'],
  'other servers, or snapshots a server with private notes refuses to make': ['/api/arra/discover', '/api/arra/hub/nodes', '/api/arra/hubs', '/api/arra/snapshots', '/api/arra/history/:sha', '/api/arra/history/:sha/note', '/api/federation/peers'],
  'an admin act over vault folders on disk, no row': ['/api/indexer/vaults', '/api/indexer/vaults/ingest/:id'],
  'transcripts of this machine: the owner or an admin only': ['/api/sessions'],
  'one oracle by its name, from the list that is asked': ['/api/oracles/profiles/:slug'],
};
