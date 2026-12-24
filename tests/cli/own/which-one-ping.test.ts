/** One look, when the own arra is made: does another one answer on this machine? Before that and after it no word of the own arra asks a server anything. */
import { expect, test } from 'bun:test';
import path from 'node:path';
import { ownArra } from '@tests/_support/own-arra-kit.ts';

test('every word after the first asks nobody', async () => {
  const here = ownArra('one-ping');
  here.put('notes/2026-03-05.md', 'The spare key is with Auntie Muai.\n');
  await here.arra([]);
  await here.arra(['help']);
  await here.arra(['where is the spare key']);
  expect(here.refused()).toEqual([]); // there is no own arra yet, and nothing to look for

  await here.arra(['notes']);
  expect(here.refused()).toEqual(['/api/v1/ping']);

  const words = [[], ['where is the spare key'], ['remember', 'The well is dry.'], ['forget', 'that'], ['pack', 'notes'], ['again'], ['again', '--back'],
    ['notes'], ['forget', 'notes'], ['help'], ['serch'], ['no/such/folder/']];
  for (const line of words) await here.arra(line);
  expect(here.refused()).toEqual(['/api/v1/ping']);
}, 60_000);

test('a machine whose other arra can be seen is not asked at all', async () => {
  const here = ownArra('no-ping');
  here.put('.arra-oracle-v2/oracle.db', 'the index of somebody else\n');
  const { out } = await here.arra(['remember', 'The well is dry.']);
  expect(out).toContain('(This machine has another arra, in ~/.arra-oracle-v2. It stays as it is, and so do the older commands.)');
  expect(here.refused()).toEqual([]);
  expect(await Bun.file(path.join(here.home, '.arra-oracle-v2/oracle.db')).text()).toBe('the index of somebody else\n');
});
