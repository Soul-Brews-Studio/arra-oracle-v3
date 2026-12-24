// `arra init --from`: the new database has one space, so only the old default space's notes go in, and a row its first index
// run made of another space's file in the shared folder is taken out.
import { Database } from 'bun:sqlite';
import { expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { dbMod, repoRoot, root, row, seed } from '@tests/_support/note-writers-kit.ts';
import { learnBefore, learnIn, longText, SPACES } from '@tests/_support/space-notes-kit.ts';
import { tempDir } from '@tests/_support/temp-dir.ts';

const { initArra } = await import('@/arra/init.ts');
const { copyRowsFrom } = await import('@/arra/init-from.ts');

test('no note of a named or a private space, from its row or from its file', async () => {
  for (const space of SPACES) await learnBefore(space, longText(`hush${space}`));
  const open = await learnIn('default', 'an open quay');
  const copyOf = row(await learnBefore('relic', 'the hushrelic buoy'))!.source_file;
  seed({ id: 'old-copy_0', sourceFile: copyOf, createdBy: 'indexer', content: 'the hushrelic buoy' });
  // a row an index run made for a space: nothing but its space says whose it is
  seed({ id: 'relic:run_0', sourceFile: 'ψ/memory/learnings/2026-12-01_run.md', createdBy: 'indexer', content: 'the hushrun words' });
  dbMod.sqlite.query("UPDATE oracle_documents SET tenant_id = 'relic' WHERE id = 'relic:run_0'").run();
  // rows that name this folder in full, as the old shared database has them
  dbMod.sqlite.query("UPDATE oracle_documents SET source_file = ? || '/' || source_file WHERE id IN (?, 'old-copy_0')").run(repoRoot, open);
  dbMod.sqlite.query("UPDATE oracle_documents SET project = 'github.com/acme/app'").run();
  Bun.spawnSync(['git', 'init', '-q'], { cwd: repoRoot });
  Bun.spawnSync(['git', 'remote', 'add', 'origin', 'https://github.com/acme/app.git'], { cwd: repoRoot });
  const files = fs.readdirSync(path.join(repoRoot, 'ψ/memory/learnings')).sort();

  initArra({ dir: repoRoot, from: path.join(root, 'data') });
  const fresh = new Database(path.join(repoRoot, '.arra/oracle.db'), { readonly: true });
  const texts = JSON.stringify(fresh.query('SELECT content FROM oracle_fts').all());
  expect(texts).toContain('an open quay');
  expect(texts).not.toMatch(/hush/);
  expect(fresh.query("SELECT COUNT(*) AS n FROM oracle_documents WHERE id = 'old-copy_0' OR tenant_id <> 'default'").get()).toEqual({ n: 0 });
  expect(fresh.query('SELECT COUNT(*) AS n FROM oracle_documents WHERE id = ?').get(open)).toEqual({ n: 1 });
  fresh.close();
  expect(fs.readdirSync(path.join(repoRoot, 'ψ/memory/learnings')).sort()).toEqual(files); // rows only: no file is touched
}, 60_000);

test('a database from before spaces is copied as before', () => {
  const dir = tempDir('arra-init-old-');
  const old = new Database(path.join(dir, 'oracle.db'));
  old.exec(`CREATE TABLE oracle_documents (id TEXT PRIMARY KEY, type TEXT, source_file TEXT, concepts TEXT, created_at INT, updated_at INT, indexed_at INT,
    superseded_by TEXT, superseded_at INT, superseded_reason TEXT, origin TEXT, project TEXT, created_by TEXT);
    CREATE VIRTUAL TABLE oracle_fts USING fts5(id UNINDEXED, content, concepts);
    INSERT INTO oracle_documents (id, type, source_file, concepts, created_at, updated_at, indexed_at) VALUES ('ancient', 'learning', '${repoRoot}/ψ/a.md', '[]', 1, 1, 1)`);
  old.close();
  expect(copyRowsFrom(dir, path.join(repoRoot, '.arra'), repoRoot)).toBe(1);
});
