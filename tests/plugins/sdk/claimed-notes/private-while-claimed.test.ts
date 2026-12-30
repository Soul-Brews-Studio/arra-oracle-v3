// A space can become private, or a note can move into a private one, while a worker holds the job. Nothing more leaves then, and the job is not done.
import { expect, test } from 'bun:test';
import { runWithTenant } from '@/middleware/tenant.ts';
import { newHost, useNotes, workBatch } from './_kit.ts';

const kit = useNotes();
const REASON = 'the note is in a private space: no text and no vector for the shared store';

test('before the text is read: no text, nothing embedded, the job fails', async () => {
  kit.note('p1', 'cedar'); kit.job('jp', 'p1');
  const host = newHost();
  const [job] = await host.indexing!.claim('m');
  process.env.ORACLE_PRIVATE_SPACES = 'Cedar';
  await expect(host.indexing!.docText('p1')).rejects.toThrow(REASON);
  expect(job.docId).toBe('p1');
});

test('before the vector is written: nothing is written for the whole batch, then only what is not private', async () => {
  kit.note('p1', 'cedar'); kit.note('d1', 'default'); kit.job('jp', 'p1'); kit.job('jd', 'd1');
  await workBatch(newHost(), () => { process.env.ORACLE_PRIVATE_SPACES = 'cedar'; });
  expect([...kit.stored.keys()]).toEqual(['d1']);
  expect(kit.row('jp')).toMatchObject({ status: 'error', error: REASON });
  expect(kit.row('jd').status).toBe('done');
});

test('a claimed note the plugin tags with a private space fails the call; it is not left out in silence', async () => {
  kit.note('m1', 'maple'); kit.job('jm', 'm1');
  process.env.ORACLE_PRIVATE_SPACES = 'cedar';
  const host = newHost();
  await host.indexing!.claim('m');
  const store = await host.vector!.connect('m');
  await expect(store.addDocuments([{ id: 'm1', document: 'x', metadata: { tenant_id: 'cedar' }, vector: [1] }])).rejects.toThrow(REASON);
  expect(kit.stored.size).toBe(0);
});

test.each(['p1', 'p1__chunk_0', 'p1:entity:0'])('a plugin that writes %s itself, with no claim, stores nothing', async (id) => {
  kit.note('p1', 'cedar');
  process.env.ORACLE_PRIVATE_SPACES = 'cedar';
  const store = await newHost().vector!.connect('m');
  await store.addDocuments([{ id, document: 'words', metadata: {}, vector: [1] }]).catch(() => {});
  expect(kit.stored.size).toBe(0);
});

test('the space itself gets no text to embed either', async () => {
  kit.note('p1', 'cedar');
  process.env.ORACLE_PRIVATE_SPACES = 'cedar';
  await expect(runWithTenant('cedar', () => newHost().indexing!.docText('p1'))).rejects.toThrow(REASON);
});
