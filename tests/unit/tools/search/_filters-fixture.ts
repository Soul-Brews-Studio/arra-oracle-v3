/** oracle_search over the filter corpus (tests/_support/search-filters-seed.ts) in a temp database; the vector store is a fake that honours `k` and `where`. */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createDatabase } from '@/db/index.ts';
import { handleSearch } from '@/tools/search.ts';
import type { ToolContext } from '@/tools/types.ts';
import { SEED, ids, seedDocuments, writeOwnerTypes, type SeedDoc } from '@tests/_support/search-filters-seed.ts';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mcp-filters-'));
process.env.ORACLE_DATA_DIR = dir;
writeOwnerTypes(dir);
const conn = createDatabase(path.join(dir, 'oracle.db'));

/** Notes ranked ahead of the seeded ones in the vector store, to prove a filtered search asks wider. */
export function addNoise(count: number): SeedDoc[] {
  const noise = Array.from({ length: count }, (_, i) => ({ id: `noise-${i}`, type: 'learning', project: 'github.com/noise/n', concepts: [] as string[] }));
  seedDocuments(conn.sqlite, noise);
  return noise;
}

seedDocuments(conn.sqlite);
let ranking: SeedDoc[] = SEED;
export const asked: number[] = [];

export function rank(docs: SeedDoc[]): void { ranking = docs; }

const store = {
  name: 'fake-vector',
  query: async (_q: string, k: number, where?: { type?: string }) => {
    asked.push(k);
    const hit = ranking.filter((d) => !where?.type || d.type === where.type).slice(0, k);
    return {
      ids: hit.map((d) => d.id), documents: hit.map((d) => `text of ${d.id}`),
      distances: hit.map((_, i) => 0.1 + i * 0.001), metadatas: hit.map((d) => ({ type: d.type, source_file: `ψ/${d.id}.md` })),
    };
  },
  queryById: async () => ({ ids: [], documents: [], distances: [], metadatas: [] }),
};

export const ctx = { db: conn.db, sqlite: conn.sqlite, repoRoot: dir, vectorStore: store as any, vectorStatus: 'connected', version: 'test' } as ToolContext;

export async function search(input: Record<string, unknown>) {
  process.env.ORACLE_VECTOR_ENABLED = '1';
  const res = await handleSearch(ctx, { query: 'quokka', limit: 50, mode: 'fts', ...input } as any);
  const body = JSON.parse(res.content[0].text);
  return { ids: ids(body.results), body };
}
