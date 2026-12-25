// A note of a private space has no vector job, whatever run or tool would queue one, and a job that got there anyway gives
// no text. A lookup that fails is not a "no": nobody can say whose the note is, so nothing is queued.
import { expect, test } from 'bun:test';
import { enqueueIndexJob } from '@/indexer/jobs.ts';
import { jobDocText } from '@/indexer/jobs-queue.ts';
import { claimJobs } from '@/indexer/jobs-claim.ts';
import { startVectorQueue } from '@/indexer/vector-queue.ts';
import { chunk } from '@tests/indexer/queue/support/harness.ts';
import { jobCount, MODELS, usePrivateKit } from './_private-kit.ts';

const kit = usePrivateKit('never');
const text = (id: string, content: string) => kit.sqlite.prepare("INSERT INTO oracle_fts (id, content, concepts) VALUES (?, ?, '')").run(id, content);
const rawJob = (docId: string) => kit.sqlite.prepare("INSERT INTO indexing_jobs (id, doc_id, model_key, collection, status, attempts, created_at) VALUES (?, ?, 'a', 'ca', 'pending', 0, 1)").run(`job-${docId}`, docId);

test('a default run that holds a private row\'s id queues the other chunks only', () => {
  const stats = startVectorQueue(kit.db, () => MODELS).enqueue([chunk('pub1', 'one'), chunk('priv1', 'two')], new Set(['pub1', 'priv1']));
  expect(stats).toEqual({ queued: 2, skipped: 2, failed: 0 });
  expect(jobCount(kit.sqlite, "doc_id = 'priv1'")).toBe(0);
});

test('a job whose note is, or became, a private space\'s gives no text; neither does text with no row', () => {
  text('pub1', 'open words'); text('priv1', 'private words'); text('later', 'words before the row');
  expect(jobDocText(kit.sqlite, 'pub1')).toBe('open words');
  expect(jobDocText(kit.sqlite, 'priv1')).toBeNull();
  expect(jobDocText(kit.sqlite, 'later')).toBeNull();
  kit.sqlite.exec("UPDATE oracle_documents SET tenant_id = 'relic' WHERE id = 'pub1'");
  expect(jobDocText(kit.sqlite, 'pub1')).toBeNull();
});

test('a lookup that fails queues nothing and hands out nothing', () => {
  rawJob('pub1');
  kit.sqlite.exec('PRAGMA foreign_keys = OFF');
  kit.sqlite.exec('ALTER TABLE oracle_documents RENAME COLUMN tenant_id TO tenant_gone');
  expect(enqueueIndexJob(kit.sqlite, { docId: 'pub1', models: MODELS })).toEqual([]);
  expect(startVectorQueue(kit.db, () => MODELS).enqueue([chunk('pub1', 'one')], new Set(['pub1'])).queued).toBe(0);
  expect(() => claimJobs(kit.sqlite, 'a', 5)).toThrow('tenant_id'); // the worker is told, and the job stays as it was
  expect(kit.sqlite.query('SELECT status, attempts FROM indexing_jobs').all()).toEqual([{ status: 'pending', attempts: 0 }]);
  expect(jobDocText(kit.sqlite, 'pub1')).toBeNull();
});

test('a database without the documents table has nothing to look up', async () => {
  const { notEmbeddable } = await import('@/indexer/private-docs.ts');
  const none = { prepare: () => { throw new Error('no such table: oracle_documents'); } } as never;
  expect(notEmbeddable(none, ['x']).size).toBe(0);
  const locked = { prepare: () => { throw new Error('database is locked'); } } as never;
  expect([...notEmbeddable(locked, ['x'])]).toEqual(['x']);
});
