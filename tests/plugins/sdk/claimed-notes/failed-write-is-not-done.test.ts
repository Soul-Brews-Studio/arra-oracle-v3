// A store with no transaction (LanceDB, a service) whose write fails while the note is unchanged: the job must not end as done with no vector.
import { expect, test } from 'bun:test';
import { setHostVectorBackend } from '@/plugins/sdk/vector.ts';
import { unitEmbedder } from '../vector-write/_real-store.ts';
import { newHost, useNotes, workBatch } from './_kit.ts';

const kit = useNotes();

test('the write fails: the call throws the store\'s error and the job is not done', async () => {
  const none = { ids: [], metadatas: [] };
  const store = { query: async () => none, getMetadataByIds: async () => none, deleteDocuments: async () => {}, addDocuments: async () => { throw new Error('disk full'); } };
  setHostVectorBackend({ models: () => ({ m: { collection: 'c', model: 'm' } }), store: async () => store as never, embedder: () => unitEmbedder });
  kit.note('c1', 'cedar'); kit.job('j1', 'c1');
  await workBatch(newHost());
  expect(kit.row('j1').status).not.toBe('done');
  expect(kit.row('j1').error).toContain('disk full');
});
