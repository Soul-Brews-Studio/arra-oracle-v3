/**
 * #3436: the typed Thai words, in their order, still rank first. bm25 alone does not do it: the short note that only
 * holds the words outscores the long note that holds the phrase. Checked on HTTP, MCP, tenant and all-spaces search.
 */
import { expect, test } from 'bun:test';
import path from 'node:path';
import { tempDir } from '@tests/_support/temp-dir.ts';

const dir = tempDir('thai-phrase-');
process.env.ORACLE_DATA_DIR = dir;
process.env.ORACLE_DB_PATH = path.join(dir, 'oracle.db');

const QUERY = 'ล้างแอร์ห้องนอน';
const EXACT = `จดไว้ว่าล้างแอร์ห้องนอนเมื่อวันเสาร์ ${'แล้วก็ซื้อของเข้าบ้านอีกหลายอย่างตามรายการ '.repeat(10)}`;
const SCATTERED = 'นอน ห้อง แอร์ ล้าง';

test('the note holding the exact Thai phrase is first and scored highest', async () => {
  const { sqlite } = await import('@/db/index.ts');
  const { ftsContent } = await import('@/search/fts-write.ts');
  const { runWithTenant } = await import('@/middleware/tenant.ts');
  const { handleSearch } = await import('@/server/handlers.ts');
  const { searchFts, mapFtsResults } = await import('@/tools/search/fts.ts');
  const { sanitizeFtsQuery } = await import('@/tools/search/helpers.ts');
  const { handleTenantSearch } = await import('@/routes/search/tenant-search.ts');
  const { handleAllSpacesSearch } = await import('@/routes/search/all-spaces.ts');
  const put = (id: string, tenant: string, text: string) => {
    sqlite.prepare(`INSERT INTO oracle_documents (id, type, source_file, concepts, created_at, updated_at, indexed_at, tenant_id)
      VALUES (?, 'learning', ?, '[]', 1, 1, 1, ?)`).run(id, `${id}.md`, tenant);
    sqlite.prepare('INSERT INTO oracle_fts (id, content, concepts) VALUES (?, ?, ?)').run(id, ftsContent(sqlite, id, text), '');
  };
  for (const tenant of ['default', 'home']) {
    put(`${tenant}-scattered`, tenant, SCATTERED);
    put(`${tenant}-exact`, tenant, EXACT);
    for (let i = 0; i < 10; i++) put(`${tenant}-other${i}`, tenant, `บันทึกเรื่องสวนครัวลำดับ ${i}`);
  }

  type Hit = { id: string; score?: number };
  const http = (await handleSearch(QUERY, 'all', 10, 0, 'fts')).results as Hit[];
  const mcp = mapFtsResults(searchFts({ sqlite } as never, sanitizeFtsQuery(QUERY), 'all', 10, null));
  const tenant = runWithTenant('home', () => handleTenantSearch(QUERY, 'all', 10, 0))!.results as Hit[];
  const all = handleAllSpacesSearch(QUERY, 'fts').results as Hit[];
  for (const hits of [http, mcp, tenant]) {
    expect(hits.map((h) => h.id.split('-')[1])).toEqual(['exact', 'scattered']);
    expect(hits[0].score!).toBeGreaterThan(hits[1].score!);
  }
  expect(all.map((h) => h.id.split('-')[1])).toEqual(['exact', 'exact', 'scattered', 'scattered']);
});
