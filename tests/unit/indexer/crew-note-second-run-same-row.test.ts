// The ψ/crew collector and a crew member's own file, ψ/crew/<member>/CLAUDE.md: the row's source_file is the path under
// ψ/crew and its project is the member. A second run after the file changed updates that same row.
import { expect, test } from 'bun:test';
import { repoRoot, rowCount, rowsOf, textOf, write } from '@tests/_support/note-writers-kit.ts';

const { runOracleReindex } = await import('@/indexer/runner.ts');
const FILE = 'ψ/crew/omar/CLAUDE.md';
write(FILE, '# Omar\n\nOmar keeps the gear ledger for the crew.\n');

test('the first run stores the note as a row with its own path', async () => {
  expect((await runOracleReindex({ repoRoot, backup: false })).ok).toBe(true);
  const rows = rowsOf(FILE);
  expect(rows).toHaveLength(1);
  expect(rows[0]).toMatchObject({ type: 'learning', source_file: FILE, created_by: 'indexer', tenant_id: 'default', project: 'crew/omar' });
  expect(rows[0].id).toStartWith('learning_vault_extra_');
  expect(textOf(rows[0].id)).toContain('gear ledger');
});

test('a second run after the file changed updates the same row, in the same space', async () => {
  const [before] = rowsOf(FILE);
  const total = rowCount();
  write(FILE, '# Omar\n\nOmar keeps the lease calendar for the crew.\n');
  expect((await runOracleReindex({ repoRoot, backup: false })).ok).toBe(true);
  const rows = rowsOf(FILE);
  expect(rows.map((r) => r.id)).toEqual([before.id]);
  expect(rowCount()).toBe(total);
  expect(rows[0]).toMatchObject({ source_file: FILE, created_by: 'indexer', tenant_id: before.tenant_id, superseded_by: null });
  expect(textOf(before.id)).toContain('lease calendar');
  expect(textOf(before.id)).not.toContain('gear ledger');
});
