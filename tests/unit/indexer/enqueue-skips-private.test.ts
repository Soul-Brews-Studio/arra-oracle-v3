// #3383: enqueueIndexJob queues nothing for a document that lives in a private space; a default-space document still queues.
import { expect, test } from 'bun:test';
import { enqueueIndexJob } from '@/indexer/jobs.ts';
import { jobCount, MODELS, usePrivateKit } from './_private-kit.ts';

const kit = usePrivateKit('enq');

test('a private document and its entity id queue no job; a default document queues one per model', () => {
  expect(enqueueIndexJob(kit.sqlite, { docId: 'priv1', models: MODELS })).toEqual([]);
  expect(enqueueIndexJob(kit.db, { docId: 'priv1:entity:0', models: MODELS })).toEqual([]);
  expect(jobCount(kit.sqlite)).toBe(0);
  expect(enqueueIndexJob(kit.sqlite, { docId: 'pub1', models: MODELS }).length).toBe(2);
  expect(jobCount(kit.sqlite)).toBe(2);
});

test('with no private space nothing is looked up: the same document queues', () => {
  delete process.env.ORACLE_PRIVATE_SPACES;
  expect(enqueueIndexJob(kit.sqlite, { docId: 'priv1', models: MODELS }).length).toBe(2);
});
