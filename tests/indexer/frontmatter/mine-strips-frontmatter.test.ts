/** #3026: `arra mine` indexes the body, and turns frontmatter tags into concepts. */
import { afterEach, expect, test } from 'bun:test';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { createDatabase } from '../../../src/db/index.ts';
import { mineFolder } from '../../../src/indexer/mine.ts';

const dirs: string[] = [];
afterEach(() => { for (const d of dirs.splice(0)) fs.rmSync(d, { recursive: true, force: true }); });

test('mined FTS content has no frontmatter; its tags are concepts', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'arra-mine-fm-'));
  dirs.push(root);
  const notes = path.join(root, 'notes');
  fs.mkdirSync(notes);
  fs.writeFileSync(path.join(notes, 'deploy.md'), '---\ntitle: "Deploy"\ntags: [zebracorn]\n---\n\n# Rollback runbook\nsteps');
  const dbPath = path.join(root, 'oracle.db');

  await mineFolder({ dir: notes, dbPath });

  const { sqlite, storage } = createDatabase(dbPath);
  const row = sqlite.prepare('SELECT d.concepts, f.content FROM oracle_documents d JOIN oracle_fts f ON f.id = d.id').get() as { concepts: string; content: string };
  const tagHits = sqlite.prepare("SELECT count(*) AS n FROM oracle_fts WHERE oracle_fts MATCH 'tags'").get() as { n: number };
  storage.close();
  expect(row.content.startsWith('# Rollback runbook')).toBe(true);
  expect(tagHits.n).toBe(0);
  expect(JSON.parse(row.concepts)).toContain('zebracorn');
});
