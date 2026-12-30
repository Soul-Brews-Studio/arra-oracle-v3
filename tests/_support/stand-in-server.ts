/**
 * A stand-in for the arra server a machine already has: it writes down every request, one line each, and answers what the commands can print. The programs a
 * test starts reach it instead of the live port when the kit is given it (own-arra-kit.ts, `liveServer`): `x-asked-at` then says which address they asked.
 */
const NOTE = { id: 'learning_1', type: 'learning', content: 'The spare key is with Auntie Muai.', source_file: 'ψ/memory/learnings/1.md', score: 0.9 };
const HEALTHY = Object.fromEntries(['database', 'fts', 'vector', 'embedder', 'plugins'].map((name) => [name, { status: 'healthy', detail: 'ok' }]));
const EMBEDDER = { provider: 'none', model: 'none' }, DOCS = { total: 1, bySource: { self: 1 } };
const PLACES = { name: 'the older one', dataDir: '/srv/arra', dbPath: '/srv/arra/oracle.db' };
const SAYS: Record<string, unknown> = {
  '/api/v1/ping': { ok: true },
  '/api/health': { status: 'ok', server: 'arra-oracle-v3', version: '26.1.1', port: 47778, healthStatus: 'healthy', subsystems: HEALTHY },
  '/api/search': { results: [NOTE], total: 1, offset: 0, limit: 10 },
  '/api/list': { results: [NOTE], documents: [NOTE], total: 1 },
  '/api/stats': { total: 1, by_type: { learning: 1 }, by_tenant: {} },
  '/api/learn': { success: true, id: 'learning_2', file: 'ψ/memory/learnings/2.md' },
  '/api/arra/status': { ...PLACES, embedder: EMBEDDER, docs: DOCS, vaults: [], hubs: [], snapshots: [] },
  '/api/arra/search': { groups: [], total: 0, notes: [] },
  '/api/v1/vector/config': { source: 'defaults', config: { collections: {} } },
};
/** What every request of Bun carries, and nobody chose. */
const USUAL = new Set(['host', 'user-agent', 'accept', 'accept-encoding', 'connection', 'content-length', 'x-asked-at']);

export interface StandIn {
  url: string;
  /** `GET localhost:47778/api/list?limit=5`, then `[header: value]` and the body, where there are any. `named/...`: its own address. Asking empties it. */
  asked(): string[];
  stop(): void;
}

export function standInServer(): StandIn {
  let log: string[] = [];
  const server = Bun.serve({
    port: 0, hostname: '127.0.0.1',
    async fetch(request) {
      const { pathname, search } = new URL(request.url), at = request.headers.get('x-asked-at') ?? 'named', body = await request.text();
      const headers = [...request.headers].filter(([name]) => !USUAL.has(name)).map(([name, value]) => `${name}: ${value}`).sort().join('; ');
      log.push([`${request.method} ${at}${pathname}${search}`, headers && `[${headers}]`, body].filter(Boolean).join(' '));
      return Response.json(SAYS[pathname] ?? { ok: true, results: [], items: [], total: 0 });
    },
  });
  return {
    url: `http://127.0.0.1:${server.port}`,
    asked: () => { const all = log; log = []; return all; },
    stop: () => { server.stop(true); },
  };
}
