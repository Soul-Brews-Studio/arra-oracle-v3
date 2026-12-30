// mine (src/indexer/mine.ts): a folder of notes is stored as rows whose source_file is `mine/<folder>/<path>` and whose
// writer is `mine`. A second run after a file changed updates that same row; a run with nothing changed stores nothing.
import { expect, test } from 'bun:test';
import path from 'node:path';
import { repoRoot, rowCount, rowsOf, textOf, write } from '@tests/_support/note-writers-kit.ts';

const { mineFolder, stableMineDocId } = await import('@/indexer/mine.ts');
const dir = path.join(repoRoot, 'field-notes');
const FILE = 'mine/field-notes/bench/gears.md';
const file = write('field-notes/bench/gears.md', '# Gears\n\nThe bench holds four gears.\n');
const mine = () => mineFolder({ dir, dbPath: process.env.ORACLE_DB_PATH });

test('the first run stores the note as a row', async () => {
  expect(await mine()).toMatchObject({ scanned: 1, stored: 1, project: 'field-notes' });
  const rows = rowsOf(FILE);
  expect(rows).toHaveLength(1);
  expect(rows[0]).toMatchObject({ id: stableMineDocId(dir, file), type: 'learning', source_file: FILE, project: 'field-notes', created_by: 'mine', tenant_id: 'default' });
  expect(textOf(rows[0].id)).toContain('four gears');
});

test('a second run after the file changed updates the same row, in the same space', async () => {
  const [before] = rowsOf(FILE);
  const total = rowCount();
  write('field-notes/bench/gears.md', '# Gears\n\nThe bench holds five wheels now.\n');
  expect(await mine()).toMatchObject({ scanned: 1, stored: 1 });
  const rows = rowsOf(FILE);
  expect(rows.map((r) => r.id)).toEqual([before.id]);
  expect(rowCount()).toBe(total);
  expect(rows[0]).toMatchObject({ source_file: FILE, created_by: 'mine', tenant_id: before.tenant_id, project: 'field-notes' });
  expect(textOf(before.id)).toContain('five wheels');
  expect(textOf(before.id)).not.toContain('four gears');
});

test('a run with nothing changed stores nothing', async () => {
  expect(await mine()).toMatchObject({ scanned: 1, stored: 0, skipped: 1 });
});
