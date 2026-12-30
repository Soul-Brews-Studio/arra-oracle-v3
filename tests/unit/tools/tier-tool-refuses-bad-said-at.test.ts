// An invalid said_at is refused, a day that does not exist included (#3432): nothing is written.
import { afterAll, expect, test } from 'bun:test';
import { noteFiles, parse, remember, restoreEnv, rows } from '@tests/_support/tier-tool-kit.ts';

afterAll(restoreEnv);

test('not a date: refused, no file, no row', async () => {
  for (const said_at of ['yesterday', '2026-13-01', '2026-02-30']) {
    const said = await remember({ text: 'x', said_by: 'ann', said_at });
    expect([said_at, said.isError, parse(said).error]).toEqual([said_at, true, expect.stringContaining('said_at is not a date')]);
  }
  expect([rows(), noteFiles()]).toEqual([0, []]);
});
