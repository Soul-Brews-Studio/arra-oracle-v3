// #3383: when the private backstop drops jobs and the claim comes back short, claim again so public jobs are not delayed a poll.
import { expect, test } from 'bun:test';
import { claimJobs } from '@/indexer/jobs-claim.ts';
import { usePrivateKit } from './_private-kit.ts';

const kit = usePrivateKit('claim-refill');

test('two private jobs ahead of a public one: claiming 2 still returns the public job', () => {
  const ins = kit.sqlite.prepare("INSERT INTO indexing_jobs (id, doc_id, model_key, collection, status, attempts, created_at) VALUES (?, ?, 'a', 'ca', 'pending', 0, ?)");
  ins.run('j1', 'priv1', 1); ins.run('j2', 'priv1:entity:0', 2); ins.run('j3', 'pub1', 3);
  expect(claimJobs(kit.sqlite, 'a', 2).map((j) => j.docId)).toEqual(['pub1']);
});
