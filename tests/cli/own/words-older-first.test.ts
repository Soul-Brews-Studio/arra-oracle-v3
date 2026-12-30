/** A line whose first word is an older command runs that command, as it always did; an option nobody knows is refused, as it always was. */
import { beforeAll, expect, test } from 'bun:test';
import { ownArra } from '@tests/_support/own-arra-kit.ts';

const here = ownArra('older-first');
beforeAll(async () => {
  here.put('notes/2026-03-05.md', 'The list of guests is on the fridge.\n');
  await here.arra(['notes']);
});

test('arra list of guests lists; in quotes it is a question', async () => {
  expect((await here.arra(['list', 'of', 'guests'])).out).toContain('1 documents (showing 1, type: all):');
  expect((await here.arra(['list of guests'])).out).toStartWith('The list of guests is on the fridge.\n   ~/notes');
});

test('arra --foo is refused', async () => {
  const { code, out, err } = await here.arra(['--foo']);
  expect([code, out]).toEqual([1, 'loaded 25 plugins (25 bundled)\n']);
  expect(err.replace(/\x1b\[\d+m/g, '')).toBe("✗ unknown command: --foo\n  run 'arra-cli --help' to see available commands\n");
});
