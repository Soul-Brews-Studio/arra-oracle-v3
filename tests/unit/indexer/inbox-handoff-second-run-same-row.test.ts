// The ψ/inbox collector and a handoff written by POST /api/handoff: the file under ψ/inbox/handoff becomes a row at the
// next reindex, with the path the route answered as its source_file. A second run after the file changed updates that
// same row.
import { expect, test } from 'bun:test';
import { read, repoRoot, routesOf, rowCount, rowsOf, textOf, write } from '@tests/_support/note-writers-kit.ts';

const { runOracleReindex } = await import('@/indexer/runner.ts');
const { default: knowledgeRoutes } = await import('@/routes/knowledge/routes.gen.ts');
const call = routesOf(knowledgeRoutes);
let FILE = '';

test('a handoff over HTTP is a file, and a row after the next reindex', async () => {
  const res = await call('POST', '/api/handoff', { content: '# Handoff\n\nThe queue is drained and the lease is free.', slug: 'queue-drained' });
  expect(res.status, JSON.stringify(res.body)).toBe(201);
  FILE = res.body.file;
  expect(FILE).toMatch(/^ψ\/inbox\/handoff\/.*_queue-drained\.md$/);
  expect(read(FILE)).toContain('The queue is drained');
  expect(rowCount()).toBe(0);
  expect((await runOracleReindex({ repoRoot, backup: false })).ok).toBe(true);
  const rows = rowsOf(FILE);
  expect(rows).toHaveLength(1);
  expect(rows[0]).toMatchObject({ type: 'learning', source_file: FILE, created_by: 'indexer', tenant_id: 'default' });
  expect(rows[0].id).toStartWith('learning_psi_inbox_');
  expect(textOf(rows[0].id)).toContain('the lease is free');
});

test('a second run after the file changed updates the same row, in the same space', async () => {
  const [before] = rowsOf(FILE);
  const total = rowCount();
  write(FILE, '# Handoff\n\nThe queue is drained and the lease was taken again.');
  expect((await runOracleReindex({ repoRoot, backup: false })).ok).toBe(true);
  const rows = rowsOf(FILE);
  expect(rows.map((r) => r.id)).toEqual([before.id]);
  expect(rowCount()).toBe(total);
  expect(rows[0]).toMatchObject({ source_file: FILE, created_by: 'indexer', tenant_id: before.tenant_id, superseded_by: null });
  expect(textOf(before.id)).toContain('taken again');
  expect(textOf(before.id)).not.toContain('the lease is free');
});
