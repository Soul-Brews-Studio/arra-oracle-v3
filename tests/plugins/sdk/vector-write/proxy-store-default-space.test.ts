/** #3388: the proxy store reads nothing back by id. A default-space plugin still adds and updates its vectors there, proven by
 *  the store's whole export, on a single-user server and once a named space exists (where another space's id is refused). */
import { afterAll, beforeAll, expect, test } from 'bun:test';
import { openSdkTestDb } from '../_db.ts';
import { seedSpaces } from '../_stamped-store.ts';
import { createHostVector, setHostVectorBackend } from '@/plugins/sdk/vector.ts';
import { runWithTenant } from '@/middleware/tenant.ts';
import { ProxyVectorAdapter } from '@/vector/adapters/proxy.ts';

type Doc = { id: string; document: string; metadata: Record<string, string | number> };
const held = new Map<string, Doc>();
let exports = 0;
const server = Bun.serve({
  port: 0, hostname: '127.0.0.1',
  async fetch(request) {
    const { pathname } = new URL(request.url);
    if (pathname === '/vectors/add') { for (const d of ((await request.json()) as { documents: Doc[] }).documents) held.set(d.id, d); return Response.json({ ok: true }); }
    if (pathname === '/vectors/stats') return Response.json({ count: held.size, name: 'remote' });
    if (pathname === '/vectors/export') { exports++; const rows = [...held.values()]; return Response.json({ ids: rows.map((d) => d.id), embeddings: rows.map(() => [0]), metadatas: rows.map((d) => d.metadata) }); }
    return new Response('not found', { status: 404 });
  },
});
const saved = { tokens: process.env.ORACLE_TENANT_TOKENS, keys: process.env.ORACLE_TENANT_API_KEYS, priv: process.env.ORACLE_PRIVATE_SPACES };
let env: Awaited<ReturnType<typeof openSdkTestDb>>;
beforeAll(async () => {
  delete process.env.ORACLE_TENANT_TOKENS; delete process.env.ORACLE_TENANT_API_KEYS; delete process.env.ORACLE_PRIVATE_SPACES;
  env = await openSdkTestDb();
  const store = new ProxyVectorAdapter('remote', `http://127.0.0.1:${server.port}`);
  setHostVectorBackend({ models: () => ({ m: { collection: 'remote', model: 'm', adapter: 'proxy' } }), store: async () => store as never, embedder: () => ({ embed: async (t) => t.map(() => [0]) }) });
});
afterAll(() => {
  setHostVectorBackend(null); env.close(); server.stop(true);
  for (const [name, value] of [['ORACLE_TENANT_TOKENS', saved.tokens], ['ORACLE_TENANT_API_KEYS', saved.keys], ['ORACLE_PRIVATE_SPACES', saved.priv]] as const) {
    if (value === undefined) delete process.env[name]; else process.env[name] = value;
  }
});
const add = (tenant: string | undefined, id: string, text: string) => runWithTenant(tenant, async () =>
  (await createHostVector('memory-tiers', true).connect()).addDocuments([{ id, document: text, metadata: {} }]));

test('single-user server: add and update; the store is still read whole first, so a stamp that names another space would refuse', async () => {
  await add(undefined, 'memory:a', 'one');
  await add(undefined, 'memory:a', 'two');
  expect(held.get('memory:a')).toMatchObject({ document: 'two', metadata: { tenant_id: 'default' } });
  expect(exports).toBe(2);
});

test('once a named space exists: its own ids still, proven by the export; another space\'s id is refused', async () => {
  seedSpaces(env.dbMod);
  held.set('memory:c1', { id: 'memory:c1', document: 'cedar text', metadata: { tenant_id: 'cedar' } });
  await add(undefined, 'memory:a', 'three');
  await add('default', 'memory:b', 'new');
  await expect(add(undefined, 'memory:c1', 'mine now')).rejects.toThrow(/another space/);
  await expect(add('maple', 'memory:a', 'mine now')).rejects.toThrow(/another space/);
  expect([held.get('memory:a')?.document, held.get('memory:b')?.document, held.get('memory:c1')?.document]).toEqual(['three', 'new', 'cedar text']);
  expect(exports).toBeGreaterThan(0);
});
