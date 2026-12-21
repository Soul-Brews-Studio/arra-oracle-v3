// #3383: a reindex run inside a private space writes the documents and the full-text rows but queues no vector job.
import { afterEach, beforeEach, expect, test } from 'bun:test';
import { runWithTenant } from '@/middleware/tenant.ts';
import { makeHarness, restoreHarness, rows, runIndex, writeCollections, writeLearning, type Harness } from '@tests/indexer/queue/support/harness.ts';

const saved = process.env.ORACLE_PRIVATE_SPACES;
let h: Harness;
beforeEach(() => {
  process.env.ORACLE_PRIVATE_SPACES = 'relic';
  h = makeHarness('reindex-private');
  writeCollections(h, { a: true });
  writeLearning(h, 'secret.md', '# Secret\n\nwombat burrow private words');
});
afterEach(() => {
  restoreHarness();
  if (saved === undefined) delete process.env.ORACLE_PRIVATE_SPACES; else process.env.ORACLE_PRIVATE_SPACES = saved;
});

test('relic run: documents and FTS rows exist, indexing_jobs is empty', async () => {
  await runWithTenant('relic', () => runIndex(h));
  expect(rows<{ n: number }>(h.dbPath, "SELECT COUNT(*) AS n FROM oracle_documents WHERE tenant_id = 'relic'")[0].n).toBeGreaterThan(0);
  expect(rows<{ n: number }>(h.dbPath, "SELECT COUNT(*) AS n FROM oracle_fts WHERE oracle_fts MATCH 'wombat'")[0].n).toBeGreaterThan(0);
  expect(rows<{ n: number }>(h.dbPath, 'SELECT COUNT(*) AS n FROM indexing_jobs')[0].n).toBe(0);
});

test('default run, same files: jobs are queued', async () => {
  await runIndex(h);
  expect(rows<{ n: number }>(h.dbPath, 'SELECT COUNT(*) AS n FROM indexing_jobs')[0].n).toBeGreaterThan(0);
});
