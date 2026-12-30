// complete or fail with the token of an earlier claim changes nothing: the claim this host holds now goes on. A finished one is forgotten.
import { expect, test } from 'bun:test';
import { ClaimedNotes } from '@/plugins/sdk/claimed-notes.ts';
import { createHostIndexing } from '@/plugins/sdk/indexing.ts';
import { newHost, useNotes } from './_kit.ts';

const kit = useNotes();

test.each(['complete', 'fail'] as const)('a late %s', async (end) => {
  kit.note('c1', 'cedar'); kit.job('jc', 'c1');
  const host = newHost(), indexing = host.indexing!;
  const [old] = await indexing.claim('m', 1, 1);
  await Bun.sleep(5);
  const [now] = await indexing.claim('m', 1, 1);
  expect(now.claimedAt).not.toBe(old.claimedAt);
  expect(await (end === 'complete' ? indexing.complete('jc', old.claimedAt) : indexing.fail('jc', 'x', old.claimedAt))).toBe(false);
  expect(await indexing.docText('c1')).toBe('words of c1');
  await (await host.vector!.connect('m')).addDocuments([{ id: 'c1', document: 'x', metadata: {}, vector: [1] }]);
  expect(kit.stored.get('c1')?.metadata.tenant_id).toBe('cedar');
});

test.each(['complete', 'fail'] as const)('after %s nothing of the job is kept, so a server that runs for months does not grow', async (end) => {
  const claims = new ClaimedNotes(), indexing = createHostIndexing('worker', true, claims);
  for (const [id, note] of [['j1', 'c1'], ['j2', 'c2']]) { kit.note(note, 'cedar'); kit.job(id, note); }
  const jobs = await indexing.claim('m', 2);
  expect(claims.size).toBe(2);
  await (end === 'complete' ? indexing.complete('j1', jobs[0].claimedAt) : indexing.fail('j1', 'x', jobs[0].claimedAt));
  expect(claims.size).toBe(1);
  await (end === 'complete' ? indexing.complete('j2') : indexing.fail('j2', 'x')); // no token: whatever is held
  expect(claims.size).toBe(0);
});
