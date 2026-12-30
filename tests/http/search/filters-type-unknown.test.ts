/** An unknown type is refused with the known ones; it used to match nothing, silently. */
import { expect, test } from 'bun:test';
import { search } from './_filters-fixture.ts';

test('type=nonesuch answers 400 and lists what is known, owner-defined types included', async () => {
  const r = await search('type=nonesuch');
  expect(r.status).toBe(400);
  expect(r.body.error).toContain('Unknown type: nonesuch');
  for (const known of ['learning', 'retro', 'principle', 'finding', 'discord-day']) expect(r.body.error).toContain(known);
});

test('one unknown among known types still refuses the whole request', async () => {
  expect((await search('type=finding,nonesuch')).status).toBe(400);
});
