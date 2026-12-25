/** The ways out of the prompt, each with nothing lost and nothing left behind in the terminal. */
import { beforeAll, expect, test } from 'bun:test';
import { ownArra } from '@tests/_support/own-arra-kit.ts';

const here = ownArra('prompt-leave');
beforeAll(async () => { await here.arra(['remember', 'The well is dry.']); });

test.each([['an empty line', '\r'], ['Ctrl-D', '\x04'], ['Ctrl-C with nothing typed', '\x03'], ['the word exit', 'exit\r']])('%s', async (_name, keys) => {
  const { code, shown } = await here.atTerminal([], [['> ', keys]]);
  expect(code).toBe(0);
  expect(shown).toEndWith('\n'); // the shell's own prompt begins on a line of its own
});

test('an Enter too many while it works does not leave', async () => {
  const { shown } = await here.atTerminal([], [
    ['> ', 'how is the well\r\r'], ['how is the well', '\r'], ['you told me', ''], ['> ', 'how is the well\r'], ['you told me', ''], ['> ', '\r'],
  ]);
  expect(shown.match(/\nThe well is dry\./g)).toHaveLength(2);
});

test('Ctrl-C with something typed takes only that away', async () => {
  const { code, shown } = await here.atTerminal([], [
    ['> ', 'forget th'], ['forget th', '\x03'], ['> ', 'how is the well\r'], ['you told me', ''], ['> ', '\r'],
  ]);
  expect(shown).toContain('\nThe well is dry.\r\n   you told me');
  expect(code).toBe(0);
});
