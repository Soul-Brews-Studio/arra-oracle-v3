// #3383 backstop: a job already in the queue for a private document is cancelled at claim time and never handed to a worker.
import { expect, test } from 'bun:test';
import { claimJobs, PRIVATE_NOTE_JOB } from '@/indexer/jobs-claim.ts';
import { jobCount, usePrivateKit } from './_private-kit.ts';

const kit = usePrivateKit('claim');

test('claimJobs returns the public job, ends the private ones (entity id too) and does not retry them', () => {
  const ins = kit.sqlite.prepare("INSERT INTO indexing_jobs (id, doc_id, model_key, collection, status, attempts, created_at) VALUES (?, ?, 'a', 'ca', 'pending', 0, ?)");
  ins.run('j1', 'priv1', 1); ins.run('j2', 'pub1', 2); ins.run('j3', 'priv1:entity:0', 3);
  const got = claimJobs(kit.sqlite, 'a', 10);
  expect(got.map((j) => j.docId)).toEqual(['pub1']);
  const rows = kit.sqlite.query("SELECT id, status, error FROM indexing_jobs WHERE doc_id LIKE 'priv1%' ORDER BY id").all();
  expect(rows).toEqual([{ id: 'j1', status: 'error', error: PRIVATE_NOTE_JOB }, { id: 'j3', status: 'error', error: PRIVATE_NOTE_JOB }]);
  expect(jobCount(kit.sqlite, "status = 'pending'")).toBe(0);
  expect(claimJobs(kit.sqlite, 'a', 10, Date.now() + 3 * 60 * 60_000).map((j) => j.docId)).toEqual(['pub1']); // pub1's lease expired; the cancelled ones stay cancelled
});
