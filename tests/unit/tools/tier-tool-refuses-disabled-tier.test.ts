// A switched-off memory tier takes nothing (#3432), and the error says how to switch it on.
import { afterAll, expect, test } from 'bun:test';
import { noteFiles, parse, remember, restoreEnv, rows, saveTierList } from '@tests/_support/tier-tool-kit.ts';

afterAll(restoreEnv);

test('refused with the oracle_tier_set call, nothing written', async () => {
  saveTierList((tiers) => tiers.map((t) => (t.key === 'memory' ? { ...t, enabled: false } : t)));
  const said = await remember({ text: 'x', said_by: 'ann' });
  expect(said.isError).toBe(true);
  expect(parse(said).error).toContain('switched off. Ask an admin to run oracle_tier_set {"key":"memory","enabled":true}');
  expect([rows(), noteFiles()]).toEqual([0, []]);
});
