// Empty text writes nothing (#3432).
import { afterAll, expect, test } from 'bun:test';
import { noteFiles, parse, remember, restoreEnv, rows } from '@tests/_support/tier-tool-kit.ts';

afterAll(restoreEnv);

test('missing, empty, whitespace and non-string text are refused', async () => {
  for (const text of [undefined, '', '  \n ', 7]) {
    const said = await remember({ text, said_by: 'ann' });
    expect([said.isError, parse(said).error]).toEqual([true, expect.stringContaining('needs "text"')]);
  }
  expect([rows(), noteFiles()]).toEqual([0, []]);
});
