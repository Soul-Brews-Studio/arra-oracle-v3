/**
 * Made-up notes asked in hybrid mode on the three merges of #3436: GET /api/search with no space (http), the oracle_search
 * tool (mcp) and GET /api/search in a named space (space). The meaning leg is a fake store that answers `control.hits`.
 */
import { mock } from 'bun:test';
import * as realFactory from '@/vector/factory.ts';
import { setupMultiFixture } from './_multi-fixture.ts';

/** Meaning hits of the next question: note id and similarity, best first. */
export const control = { hits: [] as Array<[id: string, similarity: number]> };
export const SPACE = 'home';
const { dir } = setupMultiFixture();
const store = {
  query: async () => {
    const hits = control.hits.flatMap(([id, similarity]) => [id, `${SPACE}:${id}`].map((key) => ({ key, distance: (1 - similarity) * 2 })));
    return {
      ids: hits.map((hit) => hit.key), distances: hits.map((hit) => hit.distance),
      documents: hits.map((hit) => `text of ${hit.key}`), metadatas: hits.map((hit) => ({ type: 'learning', source_file: `${hit.key}.md` })),
    };
  },
  getStats: async () => ({ count: 100 }),
};
mock.module('@/vector/factory.ts', () => ({ ...realFactory, ensureVectorStoreConnected: async () => store }));

const { db, sqlite } = await import('@/db/index.ts');
const { ftsContent } = await import('@/search/fts-write.ts');
const { runWithTenant } = await import('@/middleware/tenant.ts');
const { default: routes } = await import('@/routes/search/routes.gen.ts');
const { handleSearch: oracleSearch } = await import('@/tools/search.ts');
sqlite.prepare("INSERT OR IGNORE INTO tenants (id, name, status, created_at, updated_at) VALUES (?, ?, 'active', 1, 1)").run(SPACE, SPACE);

/** Each note in the default space (`x`) and in the named one (`home:x`). */
export function putBoth(notes: Record<string, string>): void {
  for (const [name, text] of Object.entries(notes)) for (const [id, tenant] of [[name, 'default'], [`${SPACE}:${name}`, SPACE]]) {
    sqlite.prepare(`INSERT INTO oracle_documents (id, type, source_file, concepts, created_at, updated_at, indexed_at, tenant_id)
      VALUES (?, 'learning', ?, '[]', 1, 1, 1, ?)`).run(id, `${id}.md`, tenant);
    sqlite.prepare('INSERT INTO oracle_fts (id, content, concepts) VALUES (?, ?, ?)').run(id, ftsContent(sqlite, id, text), '');
  }
}

export type Hit = { id: string; score: number; source: string };
type Ask = (query: string, mode?: string) => Promise<Hit[]>;
const short = (hits: Hit[]): Hit[] => hits.map((hit) => ({ ...hit, id: hit.id.replace(`${SPACE}:`, '') }));

const http: Ask = async (query, mode = 'hybrid') => {
  const res = await routes.handle(new Request(`http://local/api/search?${new URLSearchParams({ q: query, mode })}`));
  return short((await res.json() as { results: Hit[] }).results);
};
const mcp: Ask = async (query, mode = 'hybrid') => {
  const ctx = { db, sqlite, repoRoot: dir, vectorStore: store, vectorStatus: 'connected', version: 'test', entityLinkSearch: () => [] };
  const answer = await oracleSearch(ctx as never, { query, mode, limit: 10 } as never);
  return short((JSON.parse(answer.content[0].text) as { results: Hit[] }).results);
};
export const SURFACES: ReadonlyArray<readonly [name: string, ask: Ask]> = [
  ['http', http], ['mcp', mcp], ['space', (query, mode) => runWithTenant(SPACE, () => http(query, mode))],
];
