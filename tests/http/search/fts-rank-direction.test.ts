/** The strongest keyword match must get the highest score (HTTP scores were inverted: PR #3029's root cause). */
import { expect, test } from 'bun:test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rank-dir-'));
process.env.ORACLE_DATA_DIR = dir;
process.env.ORACLE_DB_PATH = path.join(dir, 'oracle.db');

test('tenant search: best match first AND scored highest', async () => {
  const { sqlite } = await import('../../../src/db/index.ts');
  const { runWithTenant } = await import('../../../src/middleware/tenant.ts');
  const { handleTenantSearch } = await import('../../../src/routes/search/tenant-search.ts');
  const put = (id: string, text: string) => {
    sqlite.prepare(`INSERT INTO oracle_documents (id, type, source_file, concepts, created_at, updated_at, indexed_at, tenant_id)
      VALUES (?, 'learning', ?, '[]', 1, 1, 1, 'rank')`).run(id, `${id}.md`);
    sqlite.prepare('INSERT INTO oracle_fts (id, content, concepts) VALUES (?, ?, ?)').run(id, text, '');
  };
  put('rank:strong', 'zebrafish zebrafish zebrafish zebrafish notes about zebrafish');
  put('rank:weak', 'a long note about many other things and one zebrafish mention among lots of words here and there');
  const res = await runWithTenant('rank', () => handleTenantSearch('zebrafish', 'all', 10, 0));
  const [first, second] = res!.results as Array<{ id: string; score: number }>;
  expect(first.id).toBe('rank:strong');
  expect(first.score).toBeGreaterThan(second.score);
});
