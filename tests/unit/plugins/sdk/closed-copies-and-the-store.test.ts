// The copy an older index run made of a private note lies in the default space and is closed (src/indexer/closed-notes.ts). No vector is made of it, and
// one that a store holds is no answer. Asked of a store that counts what it is given and answers every question with all it could have.
import { afterAll, beforeAll, beforeEach, expect, test } from 'bun:test';
import { runWithTenant } from '@tests/_support/space-notes-kit.ts';
import { clear, dbMod, fileOf, longText, oldNote, repoRoot, seed } from '@tests/_support/move-notes-kit.ts';
import { closedAmong, refreshClosed } from '@/indexer/closed-notes.ts';
import { isPrivateDoc } from '@/indexer/jobs.ts';
import { jobDocText } from '@/indexer/jobs-queue.ts';
import { startVectorQueue } from '@/indexer/vector-queue.ts';
import { createHostVector, setHostVectorBackend } from '@/plugins/sdk/vector.ts';
import { countFtsMatches } from '@/search/fts-count.ts';

const { sqlite, db } = dbMod, NOTE = 'learning_2026-12-01_quill', COPY = `${NOTE}_0`, OPEN = 'learning_2026-12-03_harbor', PARTS = [`${COPY}__chunk_1`, `${COPY}:entity:2`];
const HELD = [COPY, ...PARTS, OPEN, `${OPEN}__chunk_1`], given: string[] = [];
beforeAll(() => setHostVectorBackend({
  models: () => ({ m: { collection: 'c', model: 'm' } }) as never,
  store: async () => ({
    query: async () => ({ ids: HELD, documents: HELD.map((id) => `words of ${id}`), metadatas: HELD.map(() => ({ type: 'learning' })), distances: HELD.map(() => 0.1) }),
    addDocuments: async (docs: Array<{ id: string }>) => { given.push(...docs.map(({ id }) => id)); },
  }) as never,
  embedder: (() => { throw new Error('unused'); }) as never,
}));
afterAll(() => setHostVectorBackend(null));
beforeEach(() => {
  clear(); given.length = 0; sqlite.exec('DELETE FROM indexing_jobs');
  oldNote(NOTE, longText('quillmark'));
  seed({ id: COPY, sourceFile: fileOf(NOTE), createdBy: 'indexer', content: 'The quillmark lantern lesson' });
  seed({ id: OPEN, sourceFile: fileOf(OPEN), createdBy: 'oracle_learn', content: 'an open harbor', file: true });
  refreshClosed(sqlite, repoRoot);
  expect([...closedAmong(sqlite, [COPY, OPEN])]).toEqual([COPY]);
});

for (const who of [undefined, 'default']) test(`${who ?? 'nobody'}: the store is given no vector of the copy, and what it holds of one is no answer`, async () => {
  await runWithTenant(who, async () => {
    const store = await createHostVector('x', true).connect('m');
    await store.addDocuments(HELD.map((id) => ({ id, document: 't', metadata: {} })));
    expect(given).toEqual([OPEN, `${OPEN}__chunk_1`]);
    expect((await store.query('quillmark', 10)).ids).toEqual([OPEN, `${OPEN}__chunk_1`]);
  });
});

test('an index run queues no job for it, and a job from before gets no text', async () => {
  const queue = startVectorQueue(db as never, () => ({ m: { collection: 'c', model: 'm' } }) as never);
  await runWithTenant('default', async () => { queue.enqueue([COPY, OPEN].map((id) => ({ id })) as never, new Set([COPY, OPEN])); });
  expect(sqlite.query('SELECT doc_id AS id FROM indexing_jobs ORDER BY doc_id').all()).toEqual([{ id: OPEN }]);
  expect([isPrivateDoc(sqlite, COPY), isPrivateDoc(sqlite, OPEN), jobDocText(sqlite, COPY), jobDocText(sqlite, OPEN)]).toEqual([true, false, null, 'an open harbor']);
});

test('the number of hits of a keyword search does not count it', () => {
  expect(countFtsMatches(sqlite, 'lantern', "d.tenant_id = 'default'", [])).toEqual({ total: 0, capped: false });
  expect(countFtsMatches(sqlite, 'harbor', "d.tenant_id = 'default'", [])).toEqual({ total: 1, capped: false });
});
