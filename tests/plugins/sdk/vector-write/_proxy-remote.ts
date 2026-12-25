/** A store with no by-id read, held in memory (#3388): it keeps id -> document, answers stats and a whole export. `stats`
 *  replaces its stats answer; `slowMs` slows its writes; `exportStatus` makes the export fail, `exportSlowMs` makes it slower
 *  than `timeoutMs`; `asked` keeps each export's row limit. Named for the remote store it stood in for. */
import { createHostVector, setHostVectorBackend } from '@/plugins/sdk/vector.ts';
import { runWithTenant } from '@/middleware/tenant.ts';

type Doc = { id: string; document: string; metadata: Record<string, string | number> };
const SPACE_ENV = ['ORACLE_TENANT_TOKENS', 'ORACLE_TENANT_API_KEYS', 'ORACLE_PRIVATE_SPACES'] as const;

export function proxyRemote(timeoutMs = 15_000) {
  const held = new Map<string, Doc>();
  const state: { stats: unknown; slowMs: number; exports: number; exportStatus: number; exportSlowMs: number; asked: number[] } = { stats: null, slowMs: 0, exports: 0, exportStatus: 0, exportSlowMs: 0, asked: [] };
  const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
  const wait = () => (state.slowMs ? sleep(state.slowMs) : Promise.resolve());
  const stats = async () => (state.stats ?? { count: held.size }) as { count: number };
  const store = {
    addDocuments: async (documents: Doc[]) => {
      const sent = JSON.parse(JSON.stringify(documents)) as Doc[]; // as a store that serialises: a document's own toJSON would show
      await wait();
      for (const d of sent) held.set(d.id, d);
    },
    getStats: stats, getStatsStrict: stats,
    getAllMetadata: async (limit = held.size) => {
      state.exports++; state.asked.push(limit);
      if (state.exportStatus) throw new Error(`export failed: ${state.exportStatus}`);
      if (state.exportSlowMs > timeoutMs) { await sleep(timeoutMs); throw new Error('export timed out'); }
      const rows = [...held.values()].slice(0, limit);
      await wait();
      return { ids: rows.map((d) => d.id), metadatas: rows.map((d) => ({ ...d.metadata })) };
    },
  };
  const saved = SPACE_ENV.map((name) => [name, process.env[name]] as const);
  for (const name of SPACE_ENV) delete process.env[name]; // a single-user server unless the test adds a space
  setHostVectorBackend({ // two model keys, two collections, one store behind
    models: () => ({ a: { collection: 'col_a', model: 'a' }, b: { collection: 'col_b', model: 'b' } }),
    store: async () => store as never, embedder: () => ({ embed: async (t) => t.map(() => [0]) }),
  });
  const seed = (id: string, tenant?: string) => held.set(id, { id, document: `seed ${id}`, metadata: tenant ? { tenant_id: tenant } : {} });
  const add = (tenant: string | undefined, id: string, model: 'a' | 'b' = 'a', text = `${tenant ?? 'default'} text`) => runWithTenant(tenant, async () =>
    (await createHostVector('memory-tiers', true).connect(model)).addDocuments([{ id, document: text, metadata: {} }]));
  const stop = () => {
    setHostVectorBackend(null);
    for (const [name, value] of saved) { if (value === undefined) delete process.env[name]; else process.env[name] = value; }
  };
  return { held, state, seed, add, stop, stamp: (id: string) => held.get(id)?.metadata.tenant_id };
}
