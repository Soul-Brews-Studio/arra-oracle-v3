// #3383: a reindex run inside a private space writes the documents and the full-text rows but queues no vector job. It reads the space's
// own folder: a new file in the shared one is left to the default space.
import { afterEach, beforeEach, expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { runWithTenant } from '@/middleware/tenant.ts';
import { makeHarness, restoreHarness, rows, runIndex, writeCollections, writeLearning, type Harness } from '@tests/indexer/queue/support/harness.ts';

const saved = process.env.ORACLE_PRIVATE_SPACES;
let h: Harness;
beforeEach(() => {
  process.env.ORACLE_PRIVATE_SPACES = 'relic';
  h = makeHarness('reindex-private');
  writeCollections(h, { a: true });
  writeLearning(h, 'shared.md', '# Shared\n\nwallaby track open words');
  const own = path.join(h.repoRoot, 'ψ/tenants/relic/memory/learnings');
  fs.mkdirSync(own, { recursive: true });
  fs.writeFileSync(path.join(own, 'secret.md'), '# Secret\n\nwombat burrow private words');
});
afterEach(() => {
  restoreHarness();
  if (saved === undefined) delete process.env.ORACLE_PRIVATE_SPACES; else process.env.ORACLE_PRIVATE_SPACES = saved;
});

test('relic run: documents and FTS rows exist, indexing_jobs is empty', async () => {
  await runWithTenant('relic', () => runIndex(h));
  expect(rows<{ file: string }>(h.dbPath, "SELECT DISTINCT tenant_id || ' ' || source_file AS file FROM oracle_documents").map(({ file }) => file)).toEqual(['relic ψ/tenants/relic/memory/learnings/secret.md']);
  expect(rows<{ n: number }>(h.dbPath, "SELECT COUNT(*) AS n FROM oracle_fts WHERE oracle_fts MATCH 'wombat'")[0].n).toBeGreaterThan(0);
  expect(rows<{ n: number }>(h.dbPath, 'SELECT COUNT(*) AS n FROM indexing_jobs')[0].n).toBe(0);
});

test('default run, same files: jobs are queued, for the shared one alone', async () => {
  await runIndex(h);
  expect(rows<{ file: string }>(h.dbPath, "SELECT DISTINCT tenant_id || ' ' || source_file AS file FROM oracle_documents").map(({ file }) => file)).toEqual(['default ψ/memory/learnings/shared.md']);
  expect(rows<{ n: number }>(h.dbPath, 'SELECT COUNT(*) AS n FROM indexing_jobs')[0].n).toBeGreaterThan(0);
});
