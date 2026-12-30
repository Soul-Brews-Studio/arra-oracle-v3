// A claim made inside a request that names a space (or reads all spaces) opens nothing there: it is the server's own work that serves every space.
import { expect, test } from 'bun:test';
import { runWithTenant } from '@/middleware/tenant.ts';
import { inAllSpaces } from '@tests/_support/in-all-spaces.ts';
import { newHost, useNotes, workBatch } from './_kit.ts';

const kit = useNotes();
const WAYS: Array<[string, <T>(run: () => Promise<T>) => Promise<T>]> = [
  ['maple', (run) => runWithTenant('maple', run)], ['default, named', (run) => runWithTenant('default', run)], ['all spaces', inAllSpaces],
];

test.each(WAYS)('in %s: no text and no vector of another space\'s note, and its job fails; it is not completed', async (_where, inside) => {
  kit.note('m1', 'maple'); kit.note('c1', 'cedar'); kit.job('jc', 'c1');
  expect(await inside(() => workBatch(newHost()))).toEqual([]);
  expect(kit.row('jc')).toMatchObject({ status: 'error', error: 'the note is in another space, and this host holds no claim on its job' });
  expect(kit.stored.size).toBe(0);
});

test.each(WAYS)('a claim of the worker is not used in %s', async (_where, inside) => {
  kit.note('m1', 'maple'); kit.note('c1', 'cedar'); kit.job('jc', 'c1');
  const host = newHost();
  await host.indexing!.claim('m');
  expect(await inside(() => host.indexing!.docText('c1'))).toBeNull();
  expect(await inside(() => newHost().indexing!.docText('c1'))).toBeNull();
  expect(await host.indexing!.docText('c1')).toBe('words of c1');
});

test('nor the other way round: claimed in a request, used by work with no space', async () => {
  kit.note('m1', 'maple'); kit.note('c1', 'cedar'); kit.job('jc', 'c1');
  const host = newHost();
  await runWithTenant('maple', () => host.indexing!.claim('m'));
  await expect(host.indexing!.docText('c1')).rejects.toThrow('holds no claim');
});
