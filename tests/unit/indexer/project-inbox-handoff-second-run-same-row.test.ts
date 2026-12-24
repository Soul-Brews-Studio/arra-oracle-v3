// The ψ/inbox collector and a handoff in a project folder of the vault, <host>/<owner>/<repo>/ψ/inbox/handoff/ (where
// oracle_handoff writes in vault mode): the row's source_file is that whole path. A second run after the file changed
// updates that same row.
import { expect, test } from 'bun:test';
import { repoRoot, rowCount, rowsOf, textOf, write } from '@tests/_support/note-writers-kit.ts';

const { runOracleReindex } = await import('@/indexer/runner.ts');
const FILE = 'github.com/acme/widgets/ψ/inbox/handoff/2026-12-01_09-30_gear-swap.md';
write(FILE, '# Gear swap handoff\n\nThe third gear is still on the bench.\n');

test('the first run stores the note as a row with its own path', async () => {
  expect((await runOracleReindex({ repoRoot, backup: false })).ok).toBe(true);
  const rows = rowsOf(FILE);
  expect(rows).toHaveLength(1);
  expect(rows[0]).toMatchObject({ type: 'learning', source_file: FILE, created_by: 'indexer', tenant_id: 'default', project: 'github.com/acme/widgets' });
  expect(rows[0].id).toStartWith('learning_psi_inbox_');
  expect(textOf(rows[0].id)).toContain('still on the bench');
});

test('a second run after the file changed updates the same row, in the same space', async () => {
  const [before] = rowsOf(FILE);
  const total = rowCount();
  write(FILE, '# Gear swap handoff\n\nThe third gear went back in at noon.\n');
  expect((await runOracleReindex({ repoRoot, backup: false })).ok).toBe(true);
  const rows = rowsOf(FILE);
  expect(rows.map((r) => r.id)).toEqual([before.id]);
  expect(rowCount()).toBe(total);
  expect(rows[0]).toMatchObject({ source_file: FILE, created_by: 'indexer', tenant_id: before.tenant_id, superseded_by: null });
  expect(textOf(before.id)).toContain('went back in at noon');
  expect(textOf(before.id)).not.toContain('still on the bench');
});
