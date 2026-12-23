/**
 * One store for both doors (#3521): made-up notes in SQLite and its keyword index, and a fake vector store that answers every
 * question with the list a test sets in `near` (id, distance; nearest first). `http` asks GET /api/search and `mcp` the
 * oracle_search tool, in process, in the default space or in a named one.
 */
import { mock } from 'bun:test';
import * as realFactory from '@/vector/factory.ts';
import { setupMultiFixture } from '../_multi-fixture.ts';

setupMultiFixture();
export const { db, sqlite } = await import('@/db/index.ts');
export const store = { near: [] as Array<[id: string, distance: number]>, asked: 0 };
const texts = new Map<string, string>();
const fake = {
  query: async (_question: string, k: number) => {
    store.asked++;
    const hit = store.near.slice(0, k);
    return { ids: hit.map(([id]) => id), distances: hit.map(([, d]) => d), documents: hit.map(([id]) => texts.get(id) ?? ''), metadatas: hit.map(() => ({})) };
  },
  getStats: async () => ({ count: store.near.length }),
};
mock.module('@/vector/factory.ts', () => ({ ...realFactory, ensureVectorStoreConnected: async () => fake }));

export function space(id: string): void {
  sqlite.prepare("INSERT OR IGNORE INTO tenants (id, name, status, created_at, updated_at) VALUES (?, ?, 'active', 1, 1)").run(id, id);
}

/** A note of the default space, or of `tenant`. */
export function note(id: string, text: string, tenant = 'default'): void {
  texts.set(id, text);
  sqlite.prepare(`INSERT INTO oracle_documents (id, tenant_id, type, source_file, concepts, created_at, updated_at, indexed_at)
    VALUES (?, ?, 'learning', ?, '[]', 1, 1, 1)`).run(id, tenant, `notes/${id}.md`);
  sqlite.prepare('INSERT INTO oracle_fts (id, content, concepts) VALUES (?, ?, ?)').run(id, text, '');
}

/** The distance a store gives a note of this similarity (src/vector/scoring.ts). */
export const far = (similarity: number) => 2 * (1 - similarity);

export type Hit = { id: string; score: number; source: string; confidence?: { level: string } };
const inSpace = async <T>(tenant: string | undefined, run: () => Promise<T>): Promise<T> =>
  tenant ? (await import('@/middleware/tenant.ts')).runWithTenant(tenant, run) : run();

export async function http(question: string, tenant?: string, more = ''): Promise<Hit[]> {
  const { default: routes } = await import('@/routes/search/routes.gen.ts');
  const res = await inSpace(tenant, () => routes.handle(new Request(`http://local/api/search?q=${encodeURIComponent(question)}${more.includes('limit=') ? '' : '&limit=10'}${more}`)));
  return ((await res.json()) as { results: Hit[] }).results;
}

export async function mcp(question: string, tenant?: string, more: Record<string, unknown> = {}): Promise<Hit[]> {
  const { handleSearch } = await import('@/tools/search.ts');
  const ctx = { db, sqlite, repoRoot: process.cwd(), vectorStatus: 'connected', version: 'test', vectorStore: fake } as never;
  const response = await inSpace(tenant, () => handleSearch(ctx, { query: question, limit: 10, ...more } as never));
  return (JSON.parse(response.content[0].text!) as { results: Hit[] }).results;
}

export const ids = (hits: Hit[]) => hits.map((hit) => hit.id);
