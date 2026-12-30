// A worker with no space claimed a named space's job, read "gone" and completed it: the note had no vector and nothing said so (#3376).
import { expect, test } from 'bun:test';
import { newHost, useNotes, workBatch } from './_kit.ts';

const kit = useNotes();

test('one batch over several spaces: every note is embedded, and its vector is stamped with its own space', async () => {
  kit.note('d1', 'default'); kit.note('c1', 'cedar'); kit.note('m1', 'maple'); kit.note('m2', 'Maple'); // a row an older build stored in capitals
  for (const id of ['d1', 'c1', 'm1', 'm2']) kit.job(`j-${id}`, id);
  expect(await workBatch(newHost())).toEqual(['words of d1', 'words of c1', 'words of m1', 'words of m2']);
  expect(Object.fromEntries([...kit.stored].map(([id, doc]) => [id, doc.metadata.tenant_id]))).toEqual({ d1: 'default', c1: 'cedar', m1: 'maple', m2: 'maple' });
  for (const id of ['d1', 'c1', 'm1', 'm2']) expect(kit.row(`j-${id}`).status).toBe('done');
});

test('a chunk of a claimed note goes to the same space', async () => {
  kit.note('c1', 'cedar'); kit.job('jc', 'c1');
  const host = newHost();
  await host.indexing!.claim('m');
  await (await host.vector!.connect('m')).addDocuments([{ id: 'c1__chunk_0', document: 'part', metadata: {}, vector: [1] }]);
  expect(kit.stored.get('c1__chunk_0')?.metadata.tenant_id).toBe('cedar');
});

test('a note that is gone still completes its job', async () => {
  kit.job('jg', 'ghost');
  expect(await workBatch(newHost())).toEqual([]);
  expect(kit.row('jg').status).toBe('done');
});
