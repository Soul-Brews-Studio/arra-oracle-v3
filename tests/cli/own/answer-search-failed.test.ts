/** A search that failed is said as that, and never as "I found no note": that would be a sentence about the notes. */
import { expect, test } from 'bun:test';
import { ownArra } from '@tests/_support/own-arra-kit.ts';

const here = ownArra('failed');

test('what cannot be searched for', async () => {
  here.put('notes/2026-03-22.md', 'The ladder stands behind the shed.\n');
  await here.arra(['notes']);
  const { out, err, code } = await here.arra(['<b>']); // the search takes marks of a page out, and then nothing is left
  expect(out + err).toContain('I could not search:');
  expect(out + err).not.toContain('I found no note');
  expect(code).toBe(1);
});
