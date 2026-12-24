/** Arrow up brings the last line back, to be asked again or changed. */
import { expect, test } from 'bun:test';
import { ownArra } from '@tests/_support/own-arra-kit.ts';

test('the last line comes back and is asked once more', async () => {
  const here = ownArra('prompt-arrow');
  await here.arra(['remember', 'The well is dry.']);
  const { code, shown } = await here.atTerminal([], [['> ', 'how is the well\r'], ['> ', '\x1b[A'], ['how is the well', '\r'], ['> ', '\r']]);
  expect(shown.match(/\nThe well is dry\./g)).toHaveLength(2);
  expect(code).toBe(0);
}, 30_000);
