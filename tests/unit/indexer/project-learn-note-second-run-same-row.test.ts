// The indexer and a note under <host>/<owner>/<repo>/ψ/learn/ (a project folder of the vault): the row's source_file
// is that whole path, written by the indexer's own upsert. A second run after the file changed updates that same row.
import { expect, test } from 'bun:test';
import { repoRoot, rowCount, rowsOf, textOf, write } from '@tests/_support/note-writers-kit.ts';

const { runOracleReindex } = await import('@/indexer/runner.ts');
const FILE = 'github.com/acme/widgets/ψ/learn/acme/gears/2026-12-01_overview.md';
write(FILE, '# Gears overview\n\nThe gear train has four stages.\n');

test('the first run indexes the note with its project path', async () => {
  expect((await runOracleReindex({ repoRoot, backup: false })).ok).toBe(true);
  const rows = rowsOf(FILE);
  expect(rows).toHaveLength(1);
  expect(rows[0]).toMatchObject({ type: 'learning', source_file: FILE, created_by: 'indexer', tenant_id: 'default' });
  expect(rows[0].id).toStartWith('learning_psi_learn_');
  expect(textOf(rows[0].id)).toContain('four stages');
});

test('a second run after the file changed updates the same row', async () => {
  const [before] = rowsOf(FILE);
  const total = rowCount();
  write(FILE, '# Gears overview\n\nThe gear train has five stages since the rebuild.\n');
  expect((await runOracleReindex({ repoRoot, backup: false })).ok).toBe(true);
  const rows = rowsOf(FILE);
  expect(rows.map((r) => r.id)).toEqual([before.id]);
  expect(rowCount()).toBe(total);
  expect(rows[0]).toMatchObject({ source_file: FILE, created_by: 'indexer', tenant_id: before.tenant_id, superseded_by: null });
  expect(textOf(before.id)).toContain('five stages');
  expect(textOf(before.id)).not.toContain('four stages');
});
