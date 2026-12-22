/** A remote vector service on an ephemeral port, reached through the real ProxyVectorAdapter (#3388): it holds id -> document,
 *  answers stats and a whole export, and reads nothing back by id. `stats` replaces its stats answer; `slowMs` slows its writes;
 *  `exportStatus` makes the export fail with that status, `exportSlowMs` makes it slower than `timeoutMs`; `asked` keeps each export's query. */
import { createHostVector, setHostVectorBackend } from '@/plugins/sdk/vector.ts';
import { runWithTenant } from '@/middleware/tenant.ts';
import { ProxyVectorAdapter } from '@/vector/adapters/proxy.ts';

type Doc = { id: string; document: string; metadata: Record<string, string | number> };
const SPACE_ENV = ['ORACLE_TENANT_TOKENS', 'ORACLE_TENANT_API_KEYS', 'ORACLE_PRIVATE_SPACES'] as const;

export function proxyRemote(timeoutMs = 15_000) {
  const held = new Map<string, Doc>();
  const state: { stats: unknown; slowMs: number; exports: number; exportStatus: number; exportSlowMs: number; asked: string[] } = { stats: null, slowMs: 0, exports: 0, exportStatus: 0, exportSlowMs: 0, asked: [] };
  const wait = () => (state.slowMs ? new Promise((resolve) => setTimeout(resolve, state.slowMs)) : Promise.resolve());
  const server = Bun.serve({
    port: 0, hostname: '127.0.0.1',
    async fetch(request) {
      const url = new URL(request.url);
      if (url.pathname === '/vectors/add') {
        const body = (await request.json()) as { documents: Doc[] };
        await wait();
        for (const d of body.documents) held.set(d.id, d);
        return Response.json({ ok: true });
      }
      if (url.pathname === '/vectors/stats') return Response.json(state.stats ?? { count: held.size, name: 'remote' });
      if (url.pathname === '/vectors/export') {
        state.exports++; state.asked.push(url.search);
        if (state.exportStatus) return Response.json({ error: 'no export' }, { status: state.exportStatus });
        if (state.exportSlowMs) await new Promise((resolve) => setTimeout(resolve, state.exportSlowMs));
        const rows = [...held.values()].slice(0, Number(url.searchParams.get('limit') ?? held.size));
        await wait();
        return Response.json({ ids: rows.map((d) => d.id), embeddings: rows.map(() => [0]), metadatas: rows.map((d) => d.metadata) });
      }
      return new Response('not found', { status: 404 });
    },
  });
  const saved = SPACE_ENV.map((name) => [name, process.env[name]] as const);
  for (const name of SPACE_ENV) delete process.env[name]; // a single-user server unless the test adds a space
  // two model keys, two collections, ONE endpoint: one store behind
  const stores: Record<string, ProxyVectorAdapter> = { a: new ProxyVectorAdapter('col_a', `http://127.0.0.1:${server.port}`, timeoutMs), b: new ProxyVectorAdapter('col_b', `http://127.0.0.1:${server.port}/`, timeoutMs) };
  setHostVectorBackend({
    models: () => ({ a: { collection: 'col_a', model: 'a', adapter: 'proxy' }, b: { collection: 'col_b', model: 'b', adapter: 'proxy' } }),
    store: async (model) => stores[model] as never, embedder: () => ({ embed: async (t) => t.map(() => [0]) }),
  });
  const seed = (id: string, tenant?: string) => held.set(id, { id, document: `seed ${id}`, metadata: tenant ? { tenant_id: tenant } : {} });
  const add = (tenant: string | undefined, id: string, model: 'a' | 'b' = 'a') => runWithTenant(tenant, async () =>
    (await createHostVector('memory-tiers', true).connect(model)).addDocuments([{ id, document: `${tenant ?? 'default'} text`, metadata: {} }]));
  const stop = () => {
    setHostVectorBackend(null); server.stop(true);
    for (const [name, value] of saved) { if (value === undefined) delete process.env[name]; else process.env[name] = value; }
  };
  return { held, state, seed, add, stop, stamp: (id: string) => held.get(id)?.metadata.tenant_id };
}
