/**
 * Made-up notes in a temp data dir, searched on the three keyword surfaces of #3436: GET /api/search with no space (http),
 * the oracle_search tool (mcp) and GET /api/search inside a named space (space). Notes go in as the real write path does.
 */
import path from 'node:path';
import { tempDir } from '@tests/_support/temp-dir.ts';

const dir = tempDir('thai-search-');
process.env.ORACLE_DATA_DIR = dir;
process.env.ORACLE_DB_PATH = path.join(dir, 'oracle.db');
const { db, sqlite } = await import('@/db/index.ts');
const { ftsContent } = await import('@/search/fts-write.ts');
const { runWithTenant } = await import('@/middleware/tenant.ts');
const { default: routes } = await import('@/routes/search/routes.gen.ts');
const { handleSearch: oracleSearch } = await import('@/tools/search.ts');

export { runWithTenant, sqlite };
export const SPACE = 'home';
export type Hit = { id: string; score: number };
export type Page = { hits: Hit[]; ids: string[]; total: number };
type Ask = (query: string, options?: { limit?: number; offset?: number; type?: string; asOf?: string }) => Promise<Page>;

export function put(id: string, text: string, tenant = 'default', columns: { type?: string; validTime?: number } = {}): void {
  sqlite.prepare(`INSERT INTO oracle_documents (id, type, source_file, concepts, created_at, updated_at, indexed_at, tenant_id, valid_time)
    VALUES (?, ?, ?, '[]', 1, 1, 1, ?, ?)`).run(id, columns.type ?? 'learning', `${id}.md`, tenant, columns.validTime ?? 1);
  sqlite.prepare('INSERT INTO oracle_fts (id, content, concepts) VALUES (?, ?, ?)').run(id, ftsContent(sqlite, id, text), '');
}

/** The same notes in the default space (`x`) and in the named one (`home:x`). */
export function putBoth(notes: Record<string, string>): void {
  for (const [id, text] of Object.entries(notes)) { put(id, text); put(`${SPACE}:${id}`, text, SPACE); }
}

const page = (results: Hit[], total: number): Page => {
  const hits = results.map(({ id, score }) => ({ id: id.replace(`${SPACE}:`, ''), score }));
  return { hits, ids: hits.map((hit) => hit.id), total };
};

const http: Ask = async (query, options = {}) => {
  const params = new URLSearchParams({ q: query, mode: 'fts' });
  for (const [key, value] of Object.entries(options)) params.set(key, String(value));
  const body = await (await routes.handle(new Request(`http://local/api/search?${params}`))).json() as { results: Hit[]; total: number };
  return page(body.results, body.total);
};
const mcp: Ask = async (query, options = {}) => {
  const answer = await oracleSearch({ db, sqlite, repoRoot: dir, vectorStore: {}, vectorStatus: 'connected', version: 'test' } as never,
    { query, mode: 'fts', limit: 10, ...options } as never);
  const body = JSON.parse(answer.content[0].text) as { results: Hit[]; metadata: { total: number } };
  return page(body.results, body.metadata.total);
};
const space: Ask = (query, options) => runWithTenant(SPACE, () => http(query, options));

export const SURFACES: ReadonlyArray<readonly [name: string, ask: Ask]> = [['http', http], ['mcp', mcp], ['space', space]];
