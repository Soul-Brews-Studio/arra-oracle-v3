// The indexer and a note under ψ/outbox/: the row's source_file is the path under ψ/outbox, written by the indexer's
// own upsert. A second run after the file changed updates that same row: one row, the new text.
import { expect, test } from 'bun:test';
import { repoRoot, rowCount, rowsOf, textOf, write } from '@tests/_support/note-writers-kit.ts';

const { runOracleReindex } = await import('@/indexer/runner.ts');
const FILE = 'ψ/outbox/2026-12-01_report.md';
write(FILE, '# Report\n\nThe queue drained before the embedder came back.\n');

test('the first run indexes the note with its path under ψ/outbox', async () => {
  expect((await runOracleReindex({ repoRoot, backup: false })).ok).toBe(true);
  const rows = rowsOf(FILE);
  expect(rows).toHaveLength(1);
  expect(rows[0]).toMatchObject({ type: 'learning', source_file: FILE, created_by: 'indexer', tenant_id: 'default' });
  expect(textOf(rows[0].id)).toContain('queue drained');
});

test('a second run after the file changed updates the same row', async () => {
  const [before] = rowsOf(FILE);
  const total = rowCount();
  write(FILE, '# Report\n\nThe queue drained and the lease was renewed at noon.\n');
  expect((await runOracleReindex({ repoRoot, backup: false })).ok).toBe(true);
  const rows = rowsOf(FILE);
  expect(rows.map((r) => r.id)).toEqual([before.id]);
  expect(rowCount()).toBe(total);
  expect(rows[0]).toMatchObject({ source_file: FILE, created_by: 'indexer', tenant_id: before.tenant_id, superseded_by: null });
  expect(textOf(before.id)).toContain('lease was renewed');
  expect(textOf(before.id)).not.toContain('embedder came back');
});
