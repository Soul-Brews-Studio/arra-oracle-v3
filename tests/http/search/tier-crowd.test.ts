/** GET /api/search?tier=...: a named tier filters inside the FTS query, so a big tier cannot crowd a small one out (#3170). */
import { expect, test } from 'bun:test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tier-crowd-'));
process.env.ORACLE_DATA_DIR = dir;
process.env.ORACLE_DB_PATH = path.join(dir, 'oracle.db');

test('300 learning rows do not hide the one principle row', async () => {
  const { sqlite } = await import('@/db/index.ts');
  const { handleSearch } = await import('@/server/handlers.ts');
  const put = (id: string, tier: string) => {
    sqlite.prepare(`INSERT INTO oracle_documents (id, type, source_file, concepts, created_at, updated_at, indexed_at, tier)
      VALUES (?, 'learning', ?, '[]', 1, 1, 1, ?)`).run(id, `${id}.md`, tier);
    sqlite.prepare('INSERT INTO oracle_fts (id, content, concepts) VALUES (?, ?, ?)').run(id, `quokka ${id} quokka quokka`, '');
  };
  for (let i = 0; i < 300; i++) put(`crowd-${i}`, 'learning');
  put('the-principle', 'principle');

  const named = await handleSearch('quokka', 'all', 10, 0, 'fts', undefined, undefined, undefined, ['principle']);
  expect(named.results.map((r) => r.id)).toEqual(['the-principle']);
  expect(named.total).toBe(1);

  const all = await handleSearch('quokka', 'all', 10, 0, 'fts');
  expect(all.total).toBe(301);
});
