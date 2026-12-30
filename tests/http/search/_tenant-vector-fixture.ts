/**
 * A named space (`library`) beside another (`other`) in ONE vector store keyed by doc id, the way the indexer worker fills it.
 * The fake store ranks 60 `other` notes (closest first) before the library's own, honours `k`, and can be told to fail.
 * Config and the mocked factory come from setupMultiFixture (a real vector-server.json in a temp data dir).
 */
import { mock } from 'bun:test';
import * as realFactory from '@/vector/factory.ts';
import { setupMultiFixture } from './_multi-fixture.ts';

export const control = { fail: false, asked: [] as number[], where: [] as unknown[] };
setupMultiFixture();
const { sqlite } = await import('@/db/index.ts');
for (const id of ['library', 'other']) sqlite.prepare("INSERT OR IGNORE INTO tenants (id, name, status, created_at, updated_at) VALUES (?, ?, 'active', 1, 1)").run(id, id);

const docs: Array<{ id: string; tenant: string; text: string; distance: number }> = [
  ...Array.from({ length: 60 }, (_, i) => ({ id: `other-${i}`, tenant: 'other', text: `rival ${i}`, distance: 0.01 + i * 0.001 })),
  { id: 'lib-meaning', tenant: 'library', text: 'a quiet passage about the sea at dusk', distance: 0.3 },
  { id: 'lib-keyword', tenant: 'library', text: 'wombat burrow notes', distance: 0.5 },
];
for (const d of docs) {
  sqlite.prepare(`INSERT INTO oracle_documents (id, tenant_id, type, source_file, concepts, created_at, updated_at, indexed_at)
    VALUES (?, ?, 'book', ?, '[]', 1, 1, 1)`).run(d.id, d.tenant, `plugin/library/${d.id}`);
  sqlite.prepare('INSERT INTO oracle_fts (id, content, concepts) VALUES (?, ?, ?)').run(d.id, d.text, '');
}
// An `other` note that DOES match the query by keyword: the FTS leg must not leak it either.
sqlite.prepare("INSERT INTO oracle_documents (id, tenant_id, type, source_file, concepts, created_at, updated_at, indexed_at) VALUES ('other-wombat', 'other', 'book', 'plugin/other/w', '[]', 1, 1, 1)").run();
sqlite.prepare("INSERT INTO oracle_fts (id, content, concepts) VALUES ('other-wombat', 'wombat of the other space', '')").run();

const ranked = [...docs].sort((a, b) => a.distance - b.distance);
const store = {
  query: async (_q: string, k: number, where?: unknown) => {
    if (control.fail) throw new Error('embedder is down');
    control.asked.push(k);
    control.where.push(where);
    const hit = ranked.slice(0, k);
    return {
      ids: hit.map((h) => h.id), distances: hit.map((h) => h.distance),
      documents: hit.map((h) => h.text), metadatas: hit.map(() => ({})), // as host.documents.put writes them: no type, no source_file
    };
  },
  getStats: async () => ({ count: ranked.length }),
};
mock.module('@/vector/factory.ts', () => ({ ...realFactory, ensureVectorStoreConnected: async () => store }));

export async function search(tenant: string, params: string) {
  const { default: routes } = await import('@/routes/search/routes.gen.ts');
  const { runWithTenant } = await import('@/middleware/tenant.ts');
  const res = await runWithTenant(tenant, () => routes.handle(new Request(`http://local/api/search?${params}`)));
  return { status: res.status, body: await res.json() as { results: Array<{ id: string; source: string }>; mode: string; vectorAvailable: boolean; warning?: string; warnings?: string[] } };
}
