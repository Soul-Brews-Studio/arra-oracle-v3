// No said_by, no note (#3432): nothing is guessed or filled.
import { afterAll, expect, test } from 'bun:test';
import { noteFiles, parse, remember, restoreEnv, rows } from '@tests/_support/tier-tool-kit.ts';

afterAll(restoreEnv);

test('missing, empty and whitespace said_by are refused, naming the field and what to pass', async () => {
  for (const said_by of [undefined, '', '   ']) {
    const said = await remember({ text: 'the lyrebird copies sounds', said_by });
    expect(said.isError).toBe(true);
    expect(parse(said).error).toContain('"said_by": the person whose words or decision this is, or your own name');
  }
  expect([rows(), noteFiles()]).toEqual([0, []]);
});
