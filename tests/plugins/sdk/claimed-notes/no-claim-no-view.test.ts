// A claim opens one note to the host that made it, where it made it, for as long as it holds. Everybody else sees their own space.
import { expect, test } from 'bun:test';
import { runWithTenant } from '@/middleware/tenant.ts';
import { newHost, useNotes } from './_kit.ts';

const kit = useNotes();
const vectorOf = async (host: ReturnType<typeof newHost>, id: string) => (await host.vector!.connect('m')).addDocuments([{ id, document: 'x', metadata: {}, vector: [1] }]);

test('a host with no claim gets null for another space\'s note and may not write its vector', async () => {
  kit.note('c1', 'cedar');
  expect(await newHost().indexing!.docText('c1')).toBeNull();
  await expect(vectorOf(newHost(), 'c1')).rejects.toThrow('belong to another space');
});

test('a claim is not lent: not to a second host, not to a request in a space that uses the host kept from init', async () => {
  kit.note('c1', 'cedar'); kit.job('jc', 'c1');
  const host = newHost();
  await host.indexing!.claim('m');
  expect(await host.indexing!.docText('c1')).toBe('words of c1');
  expect(await newHost([]).indexing!.docText('c1')).toBeNull();
  expect(await runWithTenant('maple', () => host.indexing!.docText('c1'))).toBeNull(); // not "it is there, but not for you"
  await expect(runWithTenant('maple', () => vectorOf(host, 'c1'))).rejects.toThrow('belong to another space');
  expect(kit.stored.size).toBe(0);
});

test.each(['complete', 'fail', 'taken over'])('after %s the note is out of reach again', async (end) => {
  kit.note('c1', 'cedar'); kit.job('jc', 'c1');
  const host = newHost(), [job] = await host.indexing!.claim('m');
  if (end === 'complete') await host.indexing!.complete(job.id, job.claimedAt);
  else if (end === 'fail') await host.indexing!.fail(job.id, 'x', job.claimedAt);
  else kit.run('UPDATE indexing_jobs SET claimed_at = claimed_at + 1');
  expect(await host.indexing!.docText('c1').catch(() => 'refused')).toBe(end === 'taken over' ? 'refused' : null as never);
  await expect(vectorOf(host, 'c1')).rejects.toThrow('belong to another space');
});
