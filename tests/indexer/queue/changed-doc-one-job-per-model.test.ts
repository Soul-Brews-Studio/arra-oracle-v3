/** A changed document queues exactly one pending job for each enabled model. */
import { afterEach, expect, test } from 'bun:test';
import { exec, makeHarness, restoreHarness, rows, runIndex, writeCollections, writeLearning } from './support/harness.ts';

afterEach(restoreHarness);

test('new text queues one pending job per enabled model, and no more', async () => {
  const h = makeHarness('changed');
  writeCollections(h, { alpha: true, beta: true, gamma: true });
  writeLearning(h, 'moving.md', '# Moving\n\nfirst version of the text');
  await runIndex(h);
  exec(h.dbPath, "UPDATE indexing_jobs SET status = 'done'");

  writeLearning(h, 'moving.md', '# Moving\n\nsecond version of the text, which differs');
  await runIndex(h);

  const pending = rows<{ model_key: string; doc_id: string }>(h.dbPath, "SELECT model_key, doc_id FROM indexing_jobs WHERE status = 'pending' ORDER BY model_key");
  expect(pending.map((job) => job.model_key)).toEqual(['alpha', 'beta', 'gamma']);
  expect(new Set(pending.map((job) => job.doc_id)).size).toBe(1);
});
