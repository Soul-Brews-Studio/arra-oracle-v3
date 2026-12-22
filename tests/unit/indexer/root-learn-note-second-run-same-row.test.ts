// The ψ/learn collector and a note under the root's own ψ/learn/<owner>/<repo>/: the row's source_file is the path under
// ψ/learn. A second run after the file changed updates that same row.
import { expect, test } from 'bun:test';
import { repoRoot, rowCount, rowsOf, textOf, write } from '@tests/_support/note-writers-kit.ts';

const { runOracleReindex } = await import('@/indexer/runner.ts');
const FILE = 'ψ/learn/acme/gears/2026-12-01_overview.md';
write(FILE, '# Gears overview\n\nThe gear train has four stages.\n');

test('the first run stores the note as a row with its own path', async () => {
  expect((await runOracleReindex({ repoRoot, backup: false })).ok).toBe(true);
  const rows = rowsOf(FILE);
  expect(rows).toHaveLength(1);
  expect(rows[0]).toMatchObject({ type: 'learning', source_file: FILE, created_by: 'indexer', tenant_id: 'default', project: 'github.com/acme/gears' });
  expect(rows[0].id).toStartWith('learning_psi_learn_');
  expect(textOf(rows[0].id)).toContain('four stages');
});

test('a second run after the file changed updates the same row, in the same space', async () => {
  const [before] = rowsOf(FILE);
  const total = rowCount();
  write(FILE, '# Gears overview\n\nThe gear train has five steps since the rebuild.\n');
  expect((await runOracleReindex({ repoRoot, backup: false })).ok).toBe(true);
  const rows = rowsOf(FILE);
  expect(rows.map((r) => r.id)).toEqual([before.id]);
  expect(rowCount()).toBe(total);
  expect(rows[0]).toMatchObject({ source_file: FILE, created_by: 'indexer', tenant_id: before.tenant_id, superseded_by: null });
  expect(textOf(before.id)).toContain('five steps');
  expect(textOf(before.id)).not.toContain('four stages');
});
