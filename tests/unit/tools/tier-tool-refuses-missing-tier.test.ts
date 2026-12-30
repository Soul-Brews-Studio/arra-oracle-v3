// A saved tier list without memory keeps its list (#3432): refused with the fix, never saved as learning.
import { afterAll, expect, test } from 'bun:test';
import { dbMod, noteFiles, parse, remember, restoreEnv, rows, saveTierList } from '@tests/_support/tier-tool-kit.ts';
import { handleTierSet } from '@/tools/tiers.ts';

afterAll(restoreEnv);
const saved = () => dbMod.getSetting('memory.tiers');
const note = { text: 'the bilby sleeps by day', said_by: 'ann' };

test('nothing written, the list unchanged, and the call in the error makes the tool work', async () => {
  saveTierList((tiers) => tiers.filter((t) => t.key !== 'memory'));
  const before = saved();
  const said = await remember(note);
  expect(said.isError).toBe(true);
  const { error } = parse(said);
  expect(error).toContain('the tier "memory" is missing from this server');
  expect([rows(), noteFiles(), saved()]).toEqual([0, [], before]);

  const set = await handleTierSet(JSON.parse(error.match(/oracle_tier_set (\{.*\}), then/)![1]));
  expect(set.isError).toBeUndefined();
  expect(parse(await remember(note))).toMatchObject({ success: true, tier: 'memory' });
});
