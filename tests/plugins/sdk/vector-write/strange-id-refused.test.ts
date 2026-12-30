// An id with thousands of chunk or entity parts held the server for seconds. Such an id is refused for a write, one stored before can still be deleted, and where whose it is is asked, it counts as private.
import { expect, test } from 'bun:test';
import { MAX_ID_LENGTH, MAX_ID_PARTS, noteIdsOf } from '@/indexer/private-docs.ts';
import { newHost, ownersList, useNotes } from '../claimed-notes/_kit.ts';

const kit = useNotes();
const parts = (n: number, part = ':entity:x') => `open${part.repeat(n)}`;
const STRANGE: Array<[string, string]> = [
  ['4,000 entity parts', parts(4000)], ['4,000 markers that share a colon', `open${':entity'.repeat(4000)}:`], ['4,000 chunk parts', parts(4000, '__chunk_1')],
  ['one part too many', parts(MAX_ID_PARTS + 1)], ['one character too long', 'x'.repeat(MAX_ID_LENGTH + 1)],
];

test.each(STRANGE)('%s: refused for a write, and one that is stored already can be deleted, at once', async (_what, id) => {
  const store = await newHost().vector!.connect('m'), started = performance.now();
  await expect(store.addDocuments([{ id, document: 'x', metadata: {}, vector: [1] }])).rejects.toThrow('an id takes at most');
  const stamped = (space: string) => kit.stored.set(id, { id, document: 'x', metadata: { tenant_id: space } });
  stamped('maple');
  await expect(store.deleteDocuments([id])).rejects.toThrow('another space');
  stamped('default');
  await store.deleteDocuments([id]);
  expect(noteIdsOf(id)).toEqual([id]);
  expect(performance.now() - started).toBeLessThan(500);
  expect(kit.stored.size).toBe(0);
});

test.each(STRANGE)('%s, as a job while a space is private: ended as private, not handed out, not listed', async (_what, id) => {
  kit.note('open', 'default'); kit.note('p1', 'birch'); kit.job('j1', id);
  process.env.ORACLE_PRIVATE_SPACES = 'birch';
  const host = newHost(), indexing = host.indexing!;
  expect((await ownersList(host)).map((row) => row.doc_id)).toEqual(['(private)']);
  expect(await indexing.claim('m', 5)).toEqual([]);
  expect(kit.row('j1').error).toBe('private space: keyword search only, no vector');
});

test('at the limits an id is still an id', async () => {
  for (const id of [parts(MAX_ID_PARTS), 'x'.repeat(MAX_ID_LENGTH)]) await (await newHost().vector!.connect('m')).addDocuments([{ id, document: 'x', metadata: {}, vector: [1] }]);
  expect(kit.stored.size).toBe(2);
});
