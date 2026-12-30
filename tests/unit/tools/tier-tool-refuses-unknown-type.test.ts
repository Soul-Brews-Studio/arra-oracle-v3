// An unknown content type is refused as oracle_learn refuses it (#3432): nothing is written.
import { afterAll, expect, test } from 'bun:test';
import { noteFiles, parse, remember, restoreEnv, rows } from '@tests/_support/tier-tool-kit.ts';

afterAll(restoreEnv);

test('refused with the known types', async () => {
  const said = await remember({ text: 'x', said_by: 'ann', type: 'rumour' });
  expect([said.isError, parse(said).error]).toEqual([true, expect.stringContaining('unknown type "rumour"; known types:')]);
  expect([rows(), noteFiles()]).toEqual([0, []]);
});
